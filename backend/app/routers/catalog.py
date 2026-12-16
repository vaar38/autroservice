from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app import models as m
from app import schemas as s
from app.db import get_db
from app.operations import check_timestamp, conflict
from app.presenters import parts_out, reserved_quantities
from app.security import admin_only, staff_only

router = APIRouter(tags=["Услуги и склад"])


def locked(db, model, item_id):
    item = db.query(model).filter_by(id=item_id).populate_existing().with_for_update().one_or_none()
    if item is None:
        raise HTTPException(404, "Запись не найдена")
    return item


@router.get("/services", response_model=list[s.ServiceOut])
def list_services(
    q: str | None = Query(None, max_length=100),
    category: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(m.Service).filter_by(is_active=True)
    if q:
        query = query.filter(m.Service.name.ilike(f"%{q}%"))
    if category:
        query = query.filter_by(category=category)
    return query.order_by(m.Service.category, m.Service.name).offset(offset).limit(limit).all()


@router.get("/services/{service_id}", response_model=s.ServiceOut)
def get_service(service_id: int, db: Session = Depends(get_db)):
    service = db.query(m.Service).filter_by(id=service_id, is_active=True).one_or_none()
    if service is None:
        raise HTTPException(404, "Услуга не найдена")
    return service


@router.get("/admin/services", response_model=list[s.ServiceOut])
def all_services(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    return db.query(m.Service).order_by(m.Service.id).offset(offset).limit(limit).all()


@router.post("/admin/services", response_model=s.ServiceOut, status_code=201)
def create_service(data: s.ServiceData, admin=Depends(admin_only), db: Session = Depends(get_db)):
    service = m.Service(**data.model_dump())
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


@router.patch("/admin/services/{service_id}", response_model=s.ServiceOut)
def edit_service(
    service_id: int,
    data: s.ServiceUpdate,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    service = locked(db, m.Service, service_id)
    check_timestamp(service, data.updated_at)
    for key, value in data.model_dump(exclude={"updated_at"}).items():
        setattr(service, key, value)
    db.commit()
    db.refresh(service)
    return service


@router.delete("/admin/services/{service_id}", response_model=s.ServiceOut)
def hide_service(
    service_id: int,
    data: s.Timestamp,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    service = locked(db, m.Service, service_id)
    check_timestamp(service, data.updated_at)
    service.is_active = False
    db.commit()
    db.refresh(service)
    return service


@router.get("/staff/parts", response_model=list[s.PartOut])
def list_parts(
    q: str | None = Query(None, max_length=100),
    include_inactive: bool = False,
    low_stock: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user=Depends(staff_only),
    db: Session = Depends(get_db),
):
    query = db.query(m.Part)
    if not include_inactive:
        query = query.filter(m.Part.is_active.is_(True))
    if q:
        query = query.filter(or_(m.Part.name.ilike(f"%{q}%"), m.Part.sku.ilike(f"%{q}%")))
    if low_stock:
        reserved = db.query(m.EstimatePart.part_id, func.sum(m.EstimatePart.quantity).label("qty"))
        reserved = (
            reserved.filter_by(stock_status="reserved").group_by(m.EstimatePart.part_id).subquery()
        )
        query = query.outerjoin(reserved, m.Part.id == reserved.c.part_id).filter(
            m.Part.stock_quantity - func.coalesce(reserved.c.qty, 0) <= m.Part.minimum_stock
        )
    return parts_out(db, query.order_by(m.Part.name, m.Part.id).offset(offset).limit(limit).all())


@router.get("/staff/parts/{part_id}", response_model=s.PartOut)
def get_part(part_id: int, user=Depends(staff_only), db: Session = Depends(get_db)):
    part = db.get(m.Part, part_id)
    if part is None:
        raise HTTPException(404, "Запчасть не найдена")
    return parts_out(db, [part])[0]


@router.post("/admin/parts", response_model=s.PartOut, status_code=201)
def create_part(data: s.PartData, admin=Depends(admin_only), db: Session = Depends(get_db)):
    part = m.Part(**data.model_dump())
    db.add(part)
    db.commit()
    db.refresh(part)
    return parts_out(db, [part])[0]


@router.patch("/admin/parts/{part_id}", response_model=s.PartOut)
def edit_part(
    part_id: int,
    data: s.PartUpdate,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    part = locked(db, m.Part, part_id)
    check_timestamp(part, data.updated_at)
    if not data.is_active and reserved_quantities(db, [part.id]).get(part.id, 0):
        conflict("Нельзя скрыть запчасть с активным резервом")
    for key, value in data.model_dump(exclude={"updated_at"}).items():
        setattr(part, key, value)
    db.commit()
    db.refresh(part)
    return parts_out(db, [part])[0]


@router.delete("/admin/parts/{part_id}", response_model=s.PartOut)
def hide_part(
    part_id: int,
    data: s.Timestamp,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    part = locked(db, m.Part, part_id)
    check_timestamp(part, data.updated_at)
    if reserved_quantities(db, [part.id]).get(part.id, 0):
        conflict("Нельзя скрыть запчасть с активным резервом")
    part.is_active = False
    db.commit()
    db.refresh(part)
    return parts_out(db, [part])[0]


@router.post("/admin/parts/{part_id}/movements", response_model=s.PartOut, status_code=201)
def stock_change(
    part_id: int,
    data: s.StockChange,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    part = locked(db, m.Part, part_id)
    check_timestamp(part, data.updated_at)
    if part.stock_quantity + data.quantity_delta < reserved_quantities(db, [part.id]).get(
        part.id, 0
    ):
        conflict("Новый физический остаток меньше активных резервов")
    if part.stock_quantity + data.quantity_delta > 2000000000:
        raise HTTPException(422, "Слишком большой остаток")
    part.stock_quantity += data.quantity_delta
    db.add(
        m.StockMovement(
            part_id=part.id,
            actor_id=admin.id,
            quantity_delta=data.quantity_delta,
            reason=data.reason,
            comment=data.comment,
        )
    )
    db.commit()
    db.refresh(part)
    return parts_out(db, [part])[0]


@router.get("/admin/stock-movements", response_model=list[s.MovementOut])
def movements(
    part_id: int | None = None,
    order_id: int | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    query = db.query(m.StockMovement)
    if part_id is not None:
        query = query.filter_by(part_id=part_id)
    if order_id is not None:
        query = query.filter_by(work_order_id=order_id)
    return query.order_by(m.StockMovement.id.desc()).offset(offset).limit(limit).all()
