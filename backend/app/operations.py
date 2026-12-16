from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException

from app import models as m
from app.presenters import order_out, reserved_quantities

CLOSED = {"completed", "cancelled", "rejected"}
BEFORE_REPAIR = {"requested", "new", "diagnosing", "awaiting_approval", "approved"}


def now():
    return datetime.now(timezone.utc)


def conflict(message="Данные изменились. Обновите страницу"):
    raise HTTPException(409, message)


def check_version(order, expected):
    if order.version != expected:
        conflict()


def check_timestamp(item, expected):
    if item.updated_at != expected:
        conflict()


def visible_orders(db, user):
    query = db.query(m.WorkOrder)
    if user.role_code == "customer":
        return query.filter(m.WorkOrder.customer_id == user.id)
    if user.role_code == "mechanic":
        return query.filter(m.WorkOrder.mechanic_id == user.id)
    return query


def get_order(db, order_id, user, lock=False):
    query = visible_orders(db, user).filter(m.WorkOrder.id == order_id)
    if lock:
        query = query.populate_existing().with_for_update()
    order = query.one_or_none()
    if order is None:
        raise HTTPException(404, "Заказ не найден")
    return order


def require_status(order, *statuses):
    if order.status not in statuses:
        conflict("Действие недоступно в текущем статусе заказа")


def transition(db, order, user, status, reason=None):
    if order.status == status:
        return
    previous = order.status
    order.status = status
    order.version += 1
    db.add(
        m.OrderStatusHistory(
            work_order_id=order.id,
            actor_id=user.id,
            previous_status=previous,
            new_status=status,
            reason=reason,
        )
    )


def finish(db, order, user):
    db.commit()
    return order_out(db, order, user)


def current_estimate(db, order, status=None):
    query = db.query(m.Estimate).filter_by(work_order_id=order.id)
    if status:
        query = query.filter_by(status=status)
    estimate = query.order_by(m.Estimate.revision.desc()).first()
    if estimate is None:
        conflict("Смета не найдена")
    return estimate


def selected_estimate(db, order, estimate_id, revision=None):
    estimate = db.query(m.Estimate).filter_by(id=estimate_id, work_order_id=order.id).one_or_none()
    if estimate is None:
        raise HTTPException(404, "Смета не найдена")
    latest = current_estimate(db, order)
    if latest.id != estimate.id or (revision is not None and estimate.revision != revision):
        conflict("Открыта устаревшая версия сметы")
    return estimate


def lock_parts(db, ids):
    return {
        p.id: p
        for p in db.query(m.Part)
        .filter(m.Part.id.in_(ids))
        .order_by(m.Part.id)
        .populate_existing()
        .with_for_update()
        .all()
    }


def reserved_rows(db, order):
    return (
        db.query(m.EstimatePart)
        .join(m.Estimate)
        .filter(
            m.Estimate.work_order_id == order.id,
            m.EstimatePart.stock_status == "reserved",
        )
        .order_by(m.EstimatePart.part_id)
        .all()
    )


def release_rows(rows):
    for row in rows:
        row.stock_status = "released"


def accept_order(db, order, user, data):
    if order.status == "new":
        if order.mileage_at_intake != data.mileage_at_intake:
            conflict("Заявка уже принята с другим пробегом")
        return
    check_version(order, data.expected_version)
    require_status(order, "requested")
    vehicle = (
        db.query(m.Vehicle)
        .filter_by(id=order.vehicle_id)
        .populate_existing()
        .with_for_update()
        .one()
    )
    if data.mileage_at_intake < vehicle.mileage:
        conflict("Пробег при приёме меньше текущего пробега автомобиля")
    vehicle.mileage = data.mileage_at_intake
    order.mileage_at_intake = data.mileage_at_intake
    order.advisor_id = user.id
    transition(db, order, user, "new")


def assign_mechanic(db, order, data):
    check_version(order, data.expected_version)
    require_status(order, "new", "diagnosing", "awaiting_approval", "approved")
    mechanic = (
        db.query(m.User)
        .filter_by(id=data.mechanic_id)
        .populate_existing()
        .with_for_update()
        .one_or_none()
    )
    if (
        mechanic is None
        or not mechanic.is_active
        or db.get(m.Role, mechanic.role_id).code != "mechanic"
    ):
        raise HTTPException(422, "Выберите активного пользователя с ролью механика")
    order.mechanic_id = mechanic.id
    order.version += 1


def start_diagnosis(db, order, user, data):
    if order.status == "diagnosing":
        return
    check_version(order, data.expected_version)
    require_status(order, "new")
    if order.mechanic_id is None:
        conflict("Сначала назначьте механика")
    transition(db, order, user, "diagnosing")


def set_diagnosis(order, data):
    check_version(order, data.expected_version)
    require_status(order, "diagnosing")
    order.diagnosis = data.diagnosis
    order.version += 1


def prepare_lines(db, data, extra_part_ids=()):
    # One lock order throughout the application: work order, services, parts by id.
    services = {
        s.id: s
        for s in db.query(m.Service)
        .filter(m.Service.id.in_([r.service_id for r in data.services]))
        .order_by(m.Service.id)
        .populate_existing()
        .with_for_update()
        .all()
    }
    parts = lock_parts(db, {r.part_id for r in data.parts} | set(extra_part_ids))
    service_rows, part_rows = [], []
    total = Decimal("0.00")
    for row in data.services:
        item = services.get(row.service_id)
        if item is None or not item.is_active:
            raise HTTPException(422, "В смете есть отсутствующая или скрытая услуга")
        price = item.base_price if row.unit_price is None else row.unit_price
        service_rows.append(
            m.EstimateService(
                service_id=item.id,
                name_snapshot=item.name,
                quantity=row.quantity,
                unit_price=price,
                task_status="pending",
            )
        )
        total += row.quantity * price
    for row in data.parts:
        item = parts.get(row.part_id)
        if item is None or not item.is_active:
            raise HTTPException(422, "В смете есть отсутствующая или скрытая запчасть")
        price = item.unit_price if row.unit_price is None else row.unit_price
        part_rows.append(
            m.EstimatePart(
                part_id=item.id,
                name_snapshot=item.name,
                quantity=row.quantity,
                unit_price=price,
                stock_status="not_reserved",
            )
        )
        total += row.quantity * price
    if total > Decimal("9999999999.99"):
        raise HTTPException(422, "Сумма сметы превышает допустимую")
    return service_rows, part_rows, total


def save_lines(db, estimate, rows):
    services, parts, total = rows
    for row in services + parts:
        row.estimate_id = estimate.id
        db.add(row)
    estimate.total_amount = total


def create_estimate(db, order, user, data):
    check_version(order, data.expected_version)
    require_status(order, "diagnosing", "awaiting_approval", "approved")
    if not order.diagnosis:
        conflict("Сначала сохраните результат диагностики")
    previous = (
        db.query(m.Estimate)
        .filter_by(work_order_id=order.id)
        .order_by(m.Estimate.revision.desc())
        .first()
    )
    if previous and previous.status == "draft":
        conflict("Сначала отредактируйте или отправьте существующий черновик")
    reserved = reserved_rows(db, order)
    rows = prepare_lines(db, data, [r.part_id for r in reserved])
    release_rows(reserved)
    if previous and previous.status in {"sent", "approved"}:
        previous.status = "superseded"
    db.flush()
    estimate = m.Estimate(
        work_order_id=order.id,
        revision=previous.revision + 1 if previous else 1,
        created_by_id=user.id,
        status="draft",
        total_amount=rows[2],
    )
    db.add(estimate)
    db.flush()
    save_lines(db, estimate, rows)
    if order.status != "diagnosing":
        transition(db, order, user, "diagnosing", "Создана новая версия сметы")
    else:
        order.version += 1


def update_estimate(db, order, estimate_id, data):
    check_version(order, data.expected_version)
    require_status(order, "diagnosing")
    estimate = selected_estimate(db, order, estimate_id)
    if estimate.status != "draft":
        conflict("Отправленную смету изменять нельзя; создайте новую версию")
    rows = prepare_lines(db, data)
    db.query(m.EstimateService).filter_by(estimate_id=estimate.id).delete()
    db.query(m.EstimatePart).filter_by(estimate_id=estimate.id).delete()
    save_lines(db, estimate, rows)
    order.version += 1


def send_estimate(db, order, estimate_id, user, data):
    check_version(order, data.expected_version)
    require_status(order, "diagnosing")
    estimate = selected_estimate(db, order, estimate_id)
    if estimate.status != "draft" or estimate.total_amount <= 0:
        conflict("Отправить можно только черновик с положительной суммой")
    if order.mechanic_id is None:
        conflict("Сначала назначьте механика")
    estimate.status = "sent"
    estimate.sent_at = now()
    transition(db, order, user, "awaiting_approval")


def approve_estimate(db, order, estimate_id, user, data):
    estimate = selected_estimate(db, order, estimate_id, data.revision)
    if order.status == "approved" and estimate.status == "approved":
        return
    check_version(order, data.expected_version)
    require_status(order, "awaiting_approval")
    if estimate.status != "sent":
        conflict("Смета не ожидает решения")
    rows = (
        db.query(m.EstimatePart)
        .filter_by(estimate_id=estimate.id)
        .order_by(m.EstimatePart.part_id)
        .all()
    )
    parts = lock_parts(db, [r.part_id for r in rows])
    reserved = reserved_quantities(db, list(parts))
    for row in rows:
        part = parts[row.part_id]
        if not part.is_active or part.stock_quantity - reserved.get(part.id, 0) < row.quantity:
            conflict(f"Недостаточно запчасти: {row.name_snapshot}")
    for row in rows:
        row.stock_status = "reserved"
    estimate.status = "approved"
    estimate.decided_at = now()
    transition(db, order, user, "approved")


def reject_estimate(db, order, estimate_id, user, data):
    check_version(order, data.expected_version)
    require_status(order, "awaiting_approval")
    estimate = selected_estimate(db, order, estimate_id, data.revision)
    if estimate.status != "sent":
        conflict("Смета не ожидает решения")
    estimate.status = "rejected"
    estimate.decision_reason = data.reason
    estimate.decided_at = now()
    transition(db, order, user, "diagnosing", data.reason)


def cancel_order(db, order, user, data):
    if order.status == "cancelled":
        return
    check_version(order, data.expected_version)
    require_status(order, *BEFORE_REPAIR)
    rows = reserved_rows(db, order)
    lock_parts(db, [r.part_id for r in rows])
    release_rows(rows)
    for estimate in db.query(m.Estimate).filter(
        m.Estimate.work_order_id == order.id,
        m.Estimate.status.in_(["draft", "sent", "approved"]),
    ):
        estimate.status = "superseded"
    transition(db, order, user, "cancelled", data.reason)


def start_repair(db, order, user, data):
    if order.status == "in_progress":
        return
    check_version(order, data.expected_version)
    require_status(order, "approved")
    estimate = current_estimate(db, order, "approved")
    rows = (
        db.query(m.EstimatePart)
        .filter_by(estimate_id=estimate.id)
        .order_by(m.EstimatePart.part_id)
        .all()
    )
    parts = lock_parts(db, [r.part_id for r in rows])
    for row in rows:
        part = parts[row.part_id]
        if row.stock_status != "reserved" or part.stock_quantity < row.quantity:
            conflict("Резерв повреждён; обратитесь к администратору")
        part.stock_quantity -= row.quantity
        row.stock_status = "consumed"
        db.add(
            m.StockMovement(
                part_id=part.id,
                work_order_id=order.id,
                actor_id=user.id,
                quantity_delta=-row.quantity,
                reason="consume",
                comment="Начало ремонта",
            )
        )
    order.repair_started_at = now()
    transition(db, order, user, "in_progress")


def update_task(db, order, task_id, data):
    check_version(order, data.expected_version)
    require_status(order, "in_progress")
    estimate = current_estimate(db, order, "approved")
    task = db.query(m.EstimateService).filter_by(id=task_id, estimate_id=estimate.id).one_or_none()
    if task is None:
        raise HTTPException(404, "Работа не найдена")
    if task.task_status == "completed":
        conflict("Работа уже завершена")
    if data.task_status == "completed" and task.task_status != "in_progress":
        conflict("Сначала начните выполнение работы")
    if data.task_status == "in_progress" and task.task_status != "pending":
        conflict("Работа уже выполняется")
    task.task_status = data.task_status
    if data.task_status == "in_progress":
        task.started_at = now()
    else:
        task.completed_at = now()
    task.result_note = data.result_note
    order.version += 1


def mark_ready(db, order, user, data):
    if order.status == "ready":
        return
    check_version(order, data.expected_version)
    require_status(order, "in_progress")
    estimate = current_estimate(db, order, "approved")
    incomplete = (
        db.query(m.EstimateService.id)
        .filter(
            m.EstimateService.estimate_id == estimate.id,
            m.EstimateService.task_status != "completed",
        )
        .first()
    )
    if incomplete:
        conflict("Есть незавершённые работы")
    transition(db, order, user, "ready")


def record_payment(db, order, user, data):
    existing = db.query(m.Payment).filter_by(work_order_id=order.id).one_or_none()
    if existing:
        if existing.amount != data.amount or existing.method != data.method:
            conflict("Оплата уже учтена с другими реквизитами")
        return
    check_version(order, data.expected_version)
    require_status(order, "ready")
    estimate = current_estimate(db, order, "approved")
    if data.amount != estimate.total_amount:
        conflict("Оплата должна равняться полной сумме согласованной сметы")
    db.add(
        m.Payment(
            work_order_id=order.id,
            recorded_by_id=user.id,
            amount=data.amount,
            method=data.method,
        )
    )
    order.version += 1


def complete_order(db, order, user, data):
    if order.status == "completed":
        return
    check_version(order, data.expected_version)
    require_status(order, "ready")
    if db.query(m.Payment.id).filter_by(work_order_id=order.id).first() is None:
        conflict("Сначала зарегистрируйте оплату")
    order.completed_at = now()
    transition(db, order, user, "completed")
