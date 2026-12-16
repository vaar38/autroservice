from collections import defaultdict

from sqlalchemy import func

from app import models as m
from app import schemas as s


def column_values(item):
    return {column.name: getattr(item, column.name) for column in item.__table__.columns}


def user_out(db, user):
    return s.UserOut.model_validate(
        {
            **column_values(user),
            "role": db.get(m.Role, user.role_id).code,
        }
    )


def reserved_quantities(db, part_ids=None):
    query = db.query(m.EstimatePart.part_id, func.sum(m.EstimatePart.quantity)).filter(
        m.EstimatePart.stock_status == "reserved"
    )
    if part_ids is not None:
        query = query.filter(m.EstimatePart.part_id.in_(part_ids))
    return dict(query.group_by(m.EstimatePart.part_id).all())


def parts_out(db, parts):
    reserved = reserved_quantities(db, [p.id for p in parts])
    return [
        s.PartOut.model_validate(
            {
                **column_values(p),
                "reserved_quantity": reserved.get(p.id, 0),
                "available_quantity": p.stock_quantity - reserved.get(p.id, 0),
            }
        )
        for p in parts
    ]


def order_out(db, order, user):
    estimates = (
        db.query(m.Estimate).filter_by(work_order_id=order.id).order_by(m.Estimate.revision).all()
    )
    if user.role_code == "customer":
        estimates = [e for e in estimates if e.status != "draft"]
    ids = [e.id for e in estimates]
    services, parts = defaultdict(list), defaultdict(list)
    for row in (
        db.query(m.EstimateService)
        .filter(m.EstimateService.estimate_id.in_(ids))
        .order_by(m.EstimateService.id)
    ):
        services[row.estimate_id].append(row)
    for row in (
        db.query(m.EstimatePart)
        .filter(m.EstimatePart.estimate_id.in_(ids))
        .order_by(m.EstimatePart.id)
    ):
        parts[row.estimate_id].append(row)
    return s.OrderOut.model_validate(
        {
            **column_values(order),
            "customer_name": db.get(m.User, order.customer_id).full_name,
            "vehicle_label": (
                f"{db.get(m.Vehicle, order.vehicle_id).brand} "
                f"{db.get(m.Vehicle, order.vehicle_id).model}"
            ),
            "registration_number": db.get(m.Vehicle, order.vehicle_id).registration_number,
            "has_photo": bool(order.inspection_photo_name),
            "customer": user_out(db, db.get(m.User, order.customer_id)),
            "vehicle": db.get(m.Vehicle, order.vehicle_id),
            "advisor": user_out(db, db.get(m.User, order.advisor_id)) if order.advisor_id else None,
            "mechanic": (
                user_out(db, db.get(m.User, order.mechanic_id)) if order.mechanic_id else None
            ),
            "estimates": [
                s.EstimateOut.model_validate(
                    {
                        **column_values(e),
                        "services": services[e.id],
                        "parts": parts[e.id],
                    }
                )
                for e in estimates
            ],
            "history": db.query(m.OrderStatusHistory)
            .filter_by(work_order_id=order.id)
            .order_by(m.OrderStatusHistory.id)
            .all(),
            "payment": db.query(m.Payment).filter_by(work_order_id=order.id).one_or_none(),
        }
    )
