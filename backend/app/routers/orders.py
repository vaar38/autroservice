from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import models as m
from app import operations as op
from app import schemas as s
from app.db import get_db
from app.presenters import column_values, order_out
from app.routers.vehicles import own_vehicle
from app.security import (
    advisor_only,
    customer_only,
    get_current_user,
    mechanic_only,
    staff_only,
)

router = APIRouter(tags=["Заявки и заказ-наряды"])


@router.get("/orders", response_model=list[s.OrderSummary])
@router.get(
    "/staff/orders", response_model=list[s.OrderSummary], dependencies=[Depends(staff_only)]
)
def list_orders(
    status: s.OrderStatus | None = None,
    mechanic_id: int | None = None,
    q: str | None = Query(None, max_length=100),
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = (
        op.visible_orders(db, user)
        .join(
            m.Vehicle,
            m.WorkOrder.vehicle_id == m.Vehicle.id,
        )
        .join(m.User, m.WorkOrder.customer_id == m.User.id)
    )
    if status:
        query = query.filter(m.WorkOrder.status == status)
    if mechanic_id is not None:
        query = query.filter(m.WorkOrder.mechanic_id == mechanic_id)
    if q:
        query = query.filter(
            or_(
                m.WorkOrder.complaint.ilike(f"%{q}%"),
                m.Vehicle.registration_number.ilike(f"%{q}%"),
                m.Vehicle.brand.ilike(f"%{q}%"),
            )
        )
    rows = (
        query.with_entities(m.WorkOrder, m.Vehicle, m.User)
        .order_by(m.WorkOrder.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return [
        s.OrderSummary.model_validate(
            {
                **column_values(order),
                "customer_name": customer.full_name,
                "vehicle_label": f"{vehicle.brand} {vehicle.model}",
                "registration_number": vehicle.registration_number,
            }
        )
        for order, vehicle, customer in rows
    ]


@router.post("/orders", response_model=s.OrderOut, status_code=201)
def create_order(data: s.OrderCreate, user=Depends(customer_only), db: Session = Depends(get_db)):
    vehicle = own_vehicle(db, data.vehicle_id, user, lock=True)
    if not vehicle.is_active:
        op.conflict("Автомобиль скрыт")
    owner = db.query(m.User).filter_by(id=user.id).populate_existing().with_for_update().one()
    if not owner.is_active or db.get(m.Role, owner.role_id).code != "customer":
        op.conflict("Учётная запись клиента недоступна")
    order = m.WorkOrder(customer_id=user.id, **data.model_dump(), status="requested", version=1)
    db.add(order)
    db.flush()
    db.add(
        m.OrderStatusHistory(
            work_order_id=order.id,
            actor_id=user.id,
            previous_status=None,
            new_status="requested",
        )
    )
    return op.finish(db, order, user)


@router.get("/orders/{order_id}", response_model=s.OrderOut)
@router.get(
    "/staff/orders/{order_id}", response_model=s.OrderOut, dependencies=[Depends(staff_only)]
)
def read_order(order_id: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    return order_out(db, op.get_order(db, order_id, user), user)


@router.post("/orders/{order_id}/cancel", response_model=s.OrderOut)
def cancel_order(
    order_id: int,
    data: s.Reason,
    user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.role_code == "mechanic":
        raise HTTPException(403, "Отмена доступна клиенту и приёмщику")
    order = op.get_order(db, order_id, user, lock=True)
    op.cancel_order(db, order, user, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/accept", response_model=s.OrderOut)
def accept_order(
    order_id: int,
    data: s.AcceptOrder,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.accept_order(db, order, user, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/reject", response_model=s.OrderOut)
def reject_order(
    order_id: int,
    data: s.Reason,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.check_version(order, data.expected_version)
    op.require_status(order, "requested")
    op.transition(db, order, user, "rejected", data.reason)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/assign", response_model=s.OrderOut)
def assign_mechanic(
    order_id: int,
    data: s.AssignMechanic,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.assign_mechanic(db, order, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/diagnosis/start", response_model=s.OrderOut)
def start_diagnosis(
    order_id: int,
    data: s.OrderVersion,
    user=Depends(mechanic_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.start_diagnosis(db, order, user, data)
    return op.finish(db, order, user)


@router.patch("/staff/orders/{order_id}/diagnosis", response_model=s.OrderOut)
def set_diagnosis(
    order_id: int,
    data: s.Diagnosis,
    user=Depends(mechanic_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.set_diagnosis(order, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/estimates", response_model=s.OrderOut, status_code=201)
def create_estimate(
    order_id: int,
    data: s.EstimateWrite,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.create_estimate(db, order, user, data)
    return op.finish(db, order, user)


@router.put("/staff/orders/{order_id}/estimates/{estimate_id}", response_model=s.OrderOut)
def update_estimate(
    order_id: int,
    estimate_id: int,
    data: s.EstimateWrite,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.update_estimate(db, order, estimate_id, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/estimates/{estimate_id}/send", response_model=s.OrderOut)
def send_estimate(
    order_id: int,
    estimate_id: int,
    data: s.OrderVersion,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.send_estimate(db, order, estimate_id, user, data)
    return op.finish(db, order, user)


@router.post("/orders/{order_id}/estimates/{estimate_id}/approve", response_model=s.OrderOut)
def approve_estimate(
    order_id: int,
    estimate_id: int,
    data: s.EstimateDecision,
    user=Depends(customer_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.approve_estimate(db, order, estimate_id, user, data)
    return op.finish(db, order, user)


@router.post("/orders/{order_id}/estimates/{estimate_id}/reject", response_model=s.OrderOut)
def reject_estimate(
    order_id: int,
    estimate_id: int,
    data: s.EstimateReject,
    user=Depends(customer_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.reject_estimate(db, order, estimate_id, user, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/repair/start", response_model=s.OrderOut)
def start_repair(
    order_id: int,
    data: s.OrderVersion,
    user=Depends(mechanic_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.start_repair(db, order, user, data)
    return op.finish(db, order, user)


@router.patch("/staff/orders/{order_id}/tasks/{task_id}", response_model=s.OrderOut)
def update_task(
    order_id: int,
    task_id: int,
    data: s.TaskUpdate,
    user=Depends(mechanic_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.update_task(db, order, task_id, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/ready", response_model=s.OrderOut)
def mark_ready(
    order_id: int,
    data: s.OrderVersion,
    user=Depends(mechanic_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.mark_ready(db, order, user, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/payment", response_model=s.OrderOut, status_code=201)
def record_payment(
    order_id: int,
    data: s.PaymentCreate,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.record_payment(db, order, user, data)
    return op.finish(db, order, user)


@router.post("/staff/orders/{order_id}/complete", response_model=s.OrderOut)
def complete_order(
    order_id: int,
    data: s.OrderVersion,
    user=Depends(advisor_only),
    db: Session = Depends(get_db),
):
    order = op.get_order(db, order_id, user, lock=True)
    op.complete_order(db, order, user, data)
    return op.finish(db, order, user)
