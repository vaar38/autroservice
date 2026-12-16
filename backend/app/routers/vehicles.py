from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app import models as m
from app import schemas as s
from app.db import get_db
from app.operations import CLOSED, check_timestamp, conflict
from app.security import customer_only

router = APIRouter(prefix="/vehicles", tags=["Автомобили клиента"])


def own_vehicle(db, vehicle_id, user, lock=False):
    query = db.query(m.Vehicle).filter_by(id=vehicle_id, owner_id=user.id)
    if lock:
        query = query.populate_existing().with_for_update()
    vehicle = query.one_or_none()
    if vehicle is None:
        raise HTTPException(404, "Автомобиль не найден")
    return vehicle


@router.get("", response_model=list[s.VehicleOut])
def list_vehicles(
    include_inactive: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user=Depends(customer_only),
    db: Session = Depends(get_db),
):
    query = db.query(m.Vehicle).filter_by(owner_id=user.id)
    if not include_inactive:
        query = query.filter_by(is_active=True)
    return query.order_by(m.Vehicle.id.desc()).offset(offset).limit(limit).all()


@router.post("", response_model=s.VehicleOut, status_code=201)
def create_vehicle(data: s.VehicleData, user=Depends(customer_only), db: Session = Depends(get_db)):
    # Synchronizes with employee/customer deactivation.
    owner = db.query(m.User).filter_by(id=user.id).populate_existing().with_for_update().one()
    if not owner.is_active or db.get(m.Role, owner.role_id).code != "customer":
        raise HTTPException(403, "Учётная запись клиента недоступна")
    vehicle = m.Vehicle(owner_id=user.id, **data.model_dump())
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get("/{vehicle_id}", response_model=s.VehicleOut)
def get_vehicle(vehicle_id: int, user=Depends(customer_only), db: Session = Depends(get_db)):
    return own_vehicle(db, vehicle_id, user)


@router.patch("/{vehicle_id}", response_model=s.VehicleOut)
def update_vehicle(
    vehicle_id: int,
    data: s.VehicleUpdate,
    user=Depends(customer_only),
    db: Session = Depends(get_db),
):
    vehicle = own_vehicle(db, vehicle_id, user, lock=True)
    check_timestamp(vehicle, data.updated_at)
    if data.mileage < vehicle.mileage:
        conflict("Пробег автомобиля не может уменьшаться")
    for key, value in data.model_dump(exclude={"updated_at"}).items():
        setattr(vehicle, key, value)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.delete("/{vehicle_id}", response_model=s.VehicleOut)
def hide_vehicle(
    vehicle_id: int,
    data: s.Timestamp,
    user=Depends(customer_only),
    db: Session = Depends(get_db),
):
    vehicle = own_vehicle(db, vehicle_id, user, lock=True)
    check_timestamp(vehicle, data.updated_at)
    if (
        db.query(m.WorkOrder.id)
        .filter(
            m.WorkOrder.vehicle_id == vehicle.id,
            m.WorkOrder.status.notin_(CLOSED),
        )
        .first()
    ):
        conflict("У автомобиля есть незавершённый заказ")
    vehicle.is_active = False
    db.commit()
    db.refresh(vehicle)
    return vehicle
