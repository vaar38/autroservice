from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import models as m
from app.db import get_db
from app.operations import CLOSED
from app.presenters import parts_out
from app.schemas import PartOut
from app.security import admin_only, advisor_only

router = APIRouter(tags=["Отчёты и сотрудники"])


class MechanicLoad(BaseModel):
    mechanic_id: int
    full_name: str
    active_orders: int


class ReportOut(BaseModel):
    date_from: date
    date_to: date
    completed_orders: int
    revenue: Decimal
    average_repair_hours: Decimal | None
    active_orders: int
    approved_open_amount: Decimal
    mechanics: list[MechanicLoad]
    low_stock: list[PartOut]


class EmployeeOut(BaseModel):
    id: int
    full_name: str
    role: str


@router.get("/staff/employees", response_model=list[EmployeeOut])
def employees(user=Depends(advisor_only), db: Session = Depends(get_db)):
    rows = (
        db.query(m.User, m.Role.code)
        .join(m.Role)
        .filter(
            m.User.is_active.is_(True),
            m.Role.code.in_(["mechanic", "advisor", "admin"]),
        )
        .order_by(m.User.full_name)
        .all()
    )
    return [EmployeeOut(id=u.id, full_name=u.full_name, role=role) for u, role in rows]


@router.get("/admin/reports", response_model=ReportOut)
def report(
    date_from: date | None = None,
    date_to: date | None = None,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    today = datetime.now(timezone.utc).date()
    date_from, date_to = date_from or today - timedelta(days=29), date_to or today
    if date_from > date_to or (date_to - date_from).days > 366 or date_to == date.max:
        raise HTTPException(422, "Период отчёта: от 1 до 367 дней, начало не позже конца")
    start = datetime.combine(date_from, time.min, timezone.utc)
    end = datetime.combine(date_to + timedelta(days=1), time.min, timezone.utc)
    completed = db.query(m.WorkOrder).filter(
        m.WorkOrder.status == "completed",
        m.WorkOrder.completed_at >= start,
        m.WorkOrder.completed_at < end,
    )
    revenue = (
        db.query(func.coalesce(func.sum(m.Payment.amount), 0))
        .join(
            m.WorkOrder,
            m.Payment.work_order_id == m.WorkOrder.id,
        )
        .filter(
            m.WorkOrder.status == "completed", m.Payment.paid_at >= start, m.Payment.paid_at < end
        )
        .scalar()
    )
    seconds = completed.with_entities(
        func.avg(
            func.extract(
                "epoch",
                m.WorkOrder.completed_at - m.WorkOrder.repair_started_at,
            )
        )
    ).scalar()
    active = db.query(m.WorkOrder).filter(m.WorkOrder.status.notin_(CLOSED))
    open_amount = (
        db.query(func.coalesce(func.sum(m.Estimate.total_amount), 0))
        .join(
            m.WorkOrder,
            m.Estimate.work_order_id == m.WorkOrder.id,
        )
        .filter(m.Estimate.status == "approved", m.WorkOrder.status.notin_(CLOSED))
        .scalar()
    )
    loads = (
        active.filter(m.WorkOrder.mechanic_id.isnot(None))
        .with_entities(
            m.WorkOrder.mechanic_id,
            func.count(m.WorkOrder.id).label("active_orders"),
        )
        .group_by(m.WorkOrder.mechanic_id)
        .subquery()
    )
    mechanics = (
        db.query(m.User, func.coalesce(loads.c.active_orders, 0))
        .join(m.Role)
        .outerjoin(
            loads,
            m.User.id == loads.c.mechanic_id,
        )
        .filter(m.Role.code == "mechanic", m.User.is_active.is_(True))
        .order_by(m.User.full_name)
        .all()
    )
    reserved = db.query(m.EstimatePart.part_id, func.sum(m.EstimatePart.quantity).label("qty"))
    reserved = (
        reserved.filter_by(stock_status="reserved").group_by(m.EstimatePart.part_id).subquery()
    )
    low = (
        db.query(m.Part)
        .outerjoin(reserved, m.Part.id == reserved.c.part_id)
        .filter(
            m.Part.is_active.is_(True),
            m.Part.stock_quantity - func.coalesce(reserved.c.qty, 0) <= m.Part.minimum_stock,
        )
        .order_by(m.Part.name)
        .all()
    )
    return ReportOut(
        date_from=date_from,
        date_to=date_to,
        completed_orders=completed.count(),
        revenue=revenue,
        average_repair_hours=(
            (Decimal(seconds) / 3600).quantize(Decimal("0.01")) if seconds is not None else None
        ),
        active_orders=active.count(),
        approved_open_amount=open_amount,
        mechanics=[
            MechanicLoad(mechanic_id=u.id, full_name=u.full_name, active_orders=n)
            for u, n in mechanics
        ],
        low_stock=parts_out(db, low),
    )
