"""A repeatable, fictional workshop dataset for a local project demonstration."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

from app import models as m
from app.seed import DEMO_PASSWORD, demo, ensure_user

CUSTOMERS = [
    ("anna@example.com", "Анна Кузнецова", "+7 900 101-10-01"),
    ("sergey@example.com", "Сергей Морозов", "+7 900 101-10-02"),
    ("elena@example.com", "Елена Васильева", "+7 900 101-10-03"),
    ("andrey@example.com", "Андрей Соколов", "+7 900 101-10-04"),
    ("olga@example.com", "Ольга Новикова", "+7 900 101-10-05"),
    ("pavel@example.com", "Павел Фёдоров", "+7 900 101-10-06"),
    ("daria@example.com", "Дарья Попова", "+7 900 101-10-07"),
    ("mikhail@example.com", "Михаил Лебедев", "+7 900 101-10-08"),
]
VEHICLES = [
    ("customer@example.com", "Kia", "Rio", "А123ВС77", 2018, 85000),
    ("customer@example.com", "Toyota", "Corolla", "М412КТ77", 2013, 146000),
    ("anna@example.com", "Hyundai", "Solaris", "Е215РМ77", 2019, 73000),
    ("sergey@example.com", "Skoda", "Octavia", "К321АВ77", 2017, 112000),
    ("elena@example.com", "Volkswagen", "Polo", "О456СЕ77", 2020, 62000),
    ("andrey@example.com", "Renault", "Duster", "Н567КМ77", 2016, 132000),
    ("olga@example.com", "Lada", "Vesta", "Т678ОК77", 2021, 54000),
    ("pavel@example.com", "Ford", "Focus", "С789РТ77", 2014, 168000),
    ("daria@example.com", "Nissan", "Qashqai", "У891МН77", 2018, 97000),
    ("mikhail@example.com", "Kia", "Ceed", "Х912АЕ77", 2020, 68000),
    ("sergey@example.com", "Toyota", "Camry", "В142КР77", 2015, 151000),
    ("andrey@example.com", "Hyundai", "Creta", "А253МТ77", 2022, 41000),
]

# Catalog names/SKUs identify positions without depending on database IDs.
PRESETS = {
    "oil": (
        [("Замена моторного масла", 1)],
        [("OIL-5W40-4L", 1), ("FILTER-OIL-01", 1)],
        "Масло выработало ресурс. Рекомендована замена масла и масляного фильтра.",
    ),
    "filters": (
        [("Замена воздушного фильтра", 1), ("Замена салонного фильтра", 1)],
        [("FILTER-AIR-01", 1), ("FILTER-CAB-01", 1)],
        "Воздушный и салонный фильтры загрязнены. Необходима замена.",
    ),
    "brakes": (
        [("Замена передних тормозных колодок", 1)],
        [("PAD-FRONT-01", 1)],
        "Передние колодки изношены. Рекомендована замена комплекта.",
    ),
    "discs": (
        [("Замена тормозных дисков", 1)],
        [("DISC-FRONT-01", 2)],
        "Обнаружено биение передних тормозных дисков. Требуется замена пары.",
    ),
    "suspension": (
        [("Диагностика ходовой", 1), ("Замена амортизатора", 1)],
        [("SHOCK-FRONT-01", 1)],
        "Обнаружена течь переднего амортизатора.",
    ),
    "plugs": (
        [("Компьютерная диагностика", 1), ("Замена свечей зажигания", 1)],
        [("PLUG-01", 4)],
        "Пропуски зажигания. Рекомендована замена комплекта свечей.",
    ),
    "inspection": (
        [("Диагностика ходовой", 1)],
        [],
        "Проверены шарниры, крепления и элементы подвески. Требуется контроль после пробега.",
    ),
}

# vehicle index, current state, age in days, work preset, original complaint
JOBS = [
    (0, "completed", 24, "oil", "Плановая замена масла после пробега 75 тысяч километров"),
    (2, "completed", 21, "filters", "Снизился поток воздуха из дефлекторов"),
    (3, "completed", 18, "brakes", "Скрип тормозов при замедлении"),
    (4, "completed", 15, "oil", "Плановое техническое обслуживание перед поездкой"),
    (5, "completed", 12, "suspension", "Стук в передней подвеске на неровностях"),
    (6, "completed", 9, "plugs", "Двигатель работает неровно на холостом ходу"),
    (7, "completed", 6, "discs", "Вибрация руля при торможении"),
    (1, "completed", 3, "filters", "Замена фильтров перед зимним сезоном"),
    (8, "cancelled", 5, None, "Проверить аккумулятор после затруднённого запуска"),
    (9, "rejected", 4, None, "Требуется восстановить лакокрасочное покрытие двери"),
    (2, "requested", 0, None, "Загорелся индикатор неисправности двигателя"),
    (3, "requested", 0, None, "Проверить подвеску перед дальней поездкой"),
    (4, "requested", 1, None, "Требуется плановое обслуживание по пробегу"),
    (5, "new", 0, None, "Появился гул при движении на скорости"),
    (6, "new", 1, None, "Плохо прогревается салон автомобиля"),
    (7, "diagnosing", 1, None, "Неустойчивая работа двигателя на прогреве"),
    (8, "diagnosing", 1, None, "Посторонний звук при повороте руля"),
    (9, "diagnosing", 2, "inspection", "Проверить состояние подвески после поездки"),
    (0, "awaiting_approval", 1, "brakes", "При торможении слышен скрип передних колодок"),
    (10, "awaiting_approval", 2, "suspension", "После диагностики согласовать замену амортизатора"),
    (1, "approved", 1, "oil", "Согласовать плановую замену масла и фильтра"),
    (11, "approved", 1, "filters", "Заменить фильтры после обслуживания кондиционера"),
    (2, "in_progress", 1, "plugs", "Диагностика и замена свечей при пропусках зажигания"),
    (3, "ready", 2, "discs", "Устранить биение тормозных дисков перед выдачей"),
]

STEPS = [
    "requested",
    "new",
    "diagnosing",
    "awaiting_approval",
    "approved",
    "in_progress",
    "ready",
    "completed",
]


def populate_showcase(db):
    # Serialize repeat/concurrent imports without an extra marker table.
    db.query(m.Role).filter_by(code="admin").with_for_update().one()
    demo(db)
    now = datetime.now(timezone.utc)
    for email, name, phone in CUSTOMERS:
        user = ensure_user(db, email, name, "customer", DEMO_PASSWORD)
        if not user.phone or user.phone == "+7 900 000-00-00":
            user.phone = phone
    staff = [
        ("mechanic2@example.com", "Артём Белов", "mechanic"),
        ("mechanic3@example.com", "Виктор Карпов", "mechanic"),
        ("advisor2@example.com", "Екатерина Миронова", "advisor"),
    ]
    for email, name, role in staff:
        ensure_user(db, email, name, role, DEMO_PASSWORD)
    db.flush()
    users = {u.email: u for u in db.query(m.User)}
    services = {s.name: s for s in db.query(m.Service)}
    parts = {p.sku: p for p in db.query(m.Part).order_by(m.Part.id).with_for_update()}
    admin = users["admin@example.com"]
    advisors = [users["advisor@example.com"], users["advisor2@example.com"]]
    mechanics = [
        users["mechanic@example.com"],
        users["mechanic2@example.com"],
        users["mechanic3@example.com"],
    ]
    vehicles = []
    for email, brand, model, plate, year, mileage in VEHICLES:
        vehicle = (
            db.query(m.Vehicle)
            .filter_by(
                owner_id=users[email].id,
                registration_number=plate,
            )
            .one_or_none()
        )
        if vehicle is None:
            vehicle = m.Vehicle(
                owner_id=users[email].id,
                brand=brand,
                model=model,
                registration_number=plate,
                release_year=year,
                mileage=mileage,
            )
            db.add(vehicle)
            db.flush()
        vehicles.append(vehicle)
    # This receipt is imported once. Later reruns never restore spent stock.
    receipt_skus = {sku for _, items, _ in PRESETS.values() for sku, _ in items}
    for sku in sorted(receipt_skus):
        part = parts[sku]
        receipt = (
            db.query(m.StockMovement.id)
            .filter_by(
                part_id=part.id,
                reason="receipt",
                comment="Поставка по накладной АС-1001",
            )
            .first()
        )
        if not receipt:
            part.stock_quantity += 20
            db.add(
                m.StockMovement(
                    part_id=part.id,
                    actor_id=admin.id,
                    quantity_delta=20,
                    reason="receipt",
                    comment="Поставка по накладной АС-1001",
                    created_at=now - timedelta(days=30),
                )
            )
    created = 0
    for index, (vehicle_index, status, age, preset, complaint) in enumerate(JOBS):
        vehicle = vehicles[vehicle_index]
        if db.query(m.WorkOrder.id).filter_by(vehicle_id=vehicle.id, complaint=complaint).first():
            continue
        advisor, mechanic = advisors[index % 2], mechanics[index % 3]
        if status == "in_progress":
            mechanic = mechanics[0]
        created_at = now - timedelta(days=age + 2, hours=index % 4)
        order = m.WorkOrder(
            customer_id=vehicle.owner_id,
            vehicle_id=vehicle.id,
            advisor_id=advisor.id if status not in {"requested", "cancelled", "rejected"} else None,
            mechanic_id=(
                mechanic.id if status not in {"requested", "new", "cancelled", "rejected"} else None
            ),
            complaint=complaint,
            preferred_date=(
                (now + timedelta(days=1 + index % 3)).date()
                if status == "requested"
                else created_at.date()
            ),
            mileage_at_intake=(
                max(0, vehicle.mileage - age * 30)
                if status not in {"requested", "cancelled", "rejected"}
                else None
            ),
            status=status,
            version=1,
            created_at=created_at,
        )
        db.add(order)
        db.flush()
        steps = (
            ["requested", status]
            if status in {"cancelled", "rejected"}
            else STEPS[: STEPS.index(status) + 1]
        )
        if status == "requested":
            steps = ["requested"]
        if index == 18:
            steps = [
                "requested",
                "new",
                "diagnosing",
                "awaiting_approval",
                "diagnosing",
                "awaiting_approval",
            ]
        order.version = len(steps)
        times = {}
        for i, step in enumerate(steps):
            moment = created_at + timedelta(hours=i * 3)
            times[step] = moment
            reason = None
            if step == "cancelled":
                reason = "Клиент перенёс обслуживание на более поздний срок"
            elif step == "rejected":
                reason = "Кузовные и малярные работы не входят в перечень услуг сервиса"
            actor = (
                users[VEHICLES[vehicle_index][0]].id
                if step in {"requested", "approved", "cancelled"}
                else advisor.id
            )
            if step in {"diagnosing", "in_progress", "ready"}:
                actor = mechanic.id
            if index == 18 and i == 4:
                actor = order.customer_id
                reason = "Клиент отклонил первую версию: оставить только замену передних колодок"
            db.add(
                m.OrderStatusHistory(
                    work_order_id=order.id,
                    actor_id=actor,
                    previous_status=steps[i - 1] if i else None,
                    new_status=step,
                    reason=reason,
                    created_at=moment,
                )
            )
        if status in {"in_progress", "ready", "completed"}:
            order.repair_started_at = times["in_progress"]
        if status == "completed":
            order.completed_at = times["completed"]
        if preset:
            work_items, part_items, diagnosis = PRESETS[preset]
            order.diagnosis = diagnosis
            if status not in {"diagnosing", "requested", "new"}:
                build_estimate(
                    db,
                    order,
                    status,
                    work_items,
                    part_items,
                    services,
                    parts,
                    advisor,
                    mechanic,
                    times,
                    index,
                )
        created += 1
    db.flush()
    return created


def build_estimate(
    db, order, status, work_items, part_items, services, parts, advisor, mechanic, times, index
):
    total = sum((services[name].base_price * qty for name, qty in work_items), Decimal("0.00"))
    total += sum((parts[sku].unit_price * qty for sku, qty in part_items), Decimal("0.00"))
    revision = 1
    if index == 18:
        revision = 2
        extra = services["Компьютерная диагностика"]
        old = m.Estimate(
            work_order_id=order.id,
            revision=1,
            status="rejected",
            created_by_id=advisor.id,
            total_amount=total + extra.base_price,
            decision_reason="Прошу оставить только замену передних колодок",
            created_at=order.created_at + timedelta(hours=7),
            sent_at=order.created_at + timedelta(hours=9),
            decided_at=order.created_at + timedelta(hours=12),
        )
        db.add(old)
        db.flush()
        for name, quantity in work_items + [(extra.name, 1)]:
            db.add(
                m.EstimateService(
                    estimate_id=old.id,
                    service_id=services[name].id,
                    name_snapshot=name,
                    quantity=quantity,
                    unit_price=services[name].base_price,
                    task_status="pending",
                )
            )
        for sku, quantity in part_items:
            db.add(
                m.EstimatePart(
                    estimate_id=old.id,
                    part_id=parts[sku].id,
                    name_snapshot=parts[sku].name,
                    quantity=quantity,
                    unit_price=parts[sku].unit_price,
                    stock_status="not_reserved",
                )
            )
    estimate = m.Estimate(
        work_order_id=order.id,
        revision=revision,
        status="sent" if status == "awaiting_approval" else "approved",
        created_by_id=advisor.id,
        total_amount=total,
        created_at=times["diagnosing"] + timedelta(hours=1),
        sent_at=times["awaiting_approval"],
        decided_at=times.get("approved"),
    )
    db.add(estimate)
    db.flush()
    for line_index, (name, quantity) in enumerate(work_items):
        done = status in {"ready", "completed"} or (status == "in_progress" and line_index == 0)
        started = status in {"in_progress", "ready", "completed"}
        start = times.get("in_progress")
        db.add(
            m.EstimateService(
                estimate_id=estimate.id,
                service_id=services[name].id,
                name_snapshot=name,
                quantity=quantity,
                unit_price=services[name].base_price,
                task_status="completed" if done else "in_progress" if started else "pending",
                result_note="Работа выполнена, результат проверен" if done else None,
                started_at=start,
                completed_at=start + timedelta(hours=1) if done else None,
            )
        )
    for sku, quantity in part_items:
        part = parts[sku]
        stock_status = "not_reserved" if status == "awaiting_approval" else "reserved"
        if status in {"in_progress", "ready", "completed"}:
            if part.stock_quantity < quantity:
                raise ValueError(f"Недостаточно деталей для демоданных: {part.name}")
            part.stock_quantity -= quantity
            stock_status = "consumed"
            db.add(
                m.StockMovement(
                    part_id=part.id,
                    work_order_id=order.id,
                    actor_id=mechanic.id,
                    quantity_delta=-quantity,
                    reason="consume",
                    comment="Начало ремонта",
                    created_at=times["in_progress"],
                )
            )
        db.add(
            m.EstimatePart(
                estimate_id=estimate.id,
                part_id=part.id,
                name_snapshot=part.name,
                quantity=quantity,
                unit_price=part.unit_price,
                stock_status=stock_status,
            )
        )
    if status == "completed":
        db.add(
            m.Payment(
                work_order_id=order.id,
                recorded_by_id=advisor.id,
                amount=total,
                method="card" if index % 2 else "cash",
                paid_at=times["completed"] - timedelta(minutes=10),
            )
        )
