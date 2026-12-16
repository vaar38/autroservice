from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app import models as m
from app import schemas as s
from app.config import ACCESS_TOKEN_MINUTES
from app.db import get_db
from app.operations import CLOSED, check_timestamp, conflict
from app.presenters import user_out
from app.security import (
    admin_only,
    create_token,
    dummy_hash,
    get_current_user,
    password_hash,
)

router = APIRouter(tags=["Доступ и пользователи"])


def add_user(db, data, role):
    email = str(data.email).lower()
    if db.query(m.User.id).filter_by(email=email).first():
        conflict("Этот email уже зарегистрирован")
    role_row = db.query(m.Role).filter_by(code=role).one()
    user = m.User(
        email=email,
        password_hash=password_hash.hash(data.password),
        full_name=data.full_name,
        phone=data.phone,
        role_id=role_row.id,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_out(db, user)


@router.post("/auth/register", response_model=s.UserOut, status_code=201)
def register(data: s.Register, db: Session = Depends(get_db)):
    return add_user(db, data, "customer")


@router.post("/auth/login", response_model=s.TokenOut)
def login(data: s.Login, db: Session = Depends(get_db)):
    user = db.query(m.User).filter_by(email=str(data.email).lower()).one_or_none()
    valid = password_hash.verify(data.password, user.password_hash if user else dummy_hash)
    if not valid or user is None or not user.is_active:
        raise HTTPException(
            401, "Неверный email или пароль", headers={"WWW-Authenticate": "Bearer"}
        )
    return s.TokenOut(
        access_token=create_token(user.id),
        expires_in=ACCESS_TOKEN_MINUTES * 60,
        user=user_out(db, user),
    )


@router.get("/users/me", response_model=s.UserOut)
def me(user=Depends(get_current_user), db: Session = Depends(get_db)):
    return user_out(db, user)


@router.get("/admin/users", response_model=list[s.UserOut])
def users(
    role: s.RoleCode | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    query = db.query(m.User)
    if role:
        query = query.join(m.Role).filter(m.Role.code == role)
    return [user_out(db, u) for u in query.order_by(m.User.id).offset(offset).limit(limit)]


@router.post("/admin/users", response_model=s.UserOut, status_code=201)
def create_staff(data: s.StaffCreate, admin=Depends(admin_only), db: Session = Depends(get_db)):
    return add_user(db, data, data.role)


@router.patch("/admin/users/{user_id}", response_model=s.UserOut)
def update_user(
    user_id: int,
    data: s.StaffUpdate,
    admin=Depends(admin_only),
    db: Session = Depends(get_db),
):
    # Serialize role changes so two administrators cannot disable each other simultaneously.
    admin_role = db.query(m.Role).filter_by(code="admin").with_for_update().one()
    target = (
        db.query(m.User).filter_by(id=user_id).populate_existing().with_for_update().one_or_none()
    )
    if target is None:
        raise HTTPException(404, "Пользователь не найден")
    check_timestamp(target, data.updated_at)
    old_role = db.get(m.Role, target.role_id).code
    if target.id == admin.id and (not data.is_active or data.role != "admin"):
        conflict("Нельзя отключить или понизить свою учётную запись")
    if old_role == "admin" and (not data.is_active or data.role != "admin"):
        count = db.query(m.User).filter_by(role_id=admin_role.id, is_active=True).count()
        if count <= 1:
            conflict("Должен остаться хотя бы один активный администратор")
    if old_role != data.role or not data.is_active:
        linked = (
            db.query(m.WorkOrder.id)
            .filter(
                m.WorkOrder.status.notin_(CLOSED),
                or_(
                    m.WorkOrder.customer_id == target.id,
                    m.WorkOrder.advisor_id == target.id,
                    m.WorkOrder.mechanic_id == target.id,
                ),
            )
            .first()
        )
        if linked:
            conflict("Сначала завершите заказы или переназначьте ответственного сотрудника")
        if (
            old_role == "customer"
            and data.role != old_role
            and db.query(m.Vehicle.id).filter_by(owner_id=target.id).first()
        ):
            conflict("Владелец автомобилей должен сохранять роль клиента")
    target.role_id = db.query(m.Role).filter_by(code=data.role).one().id
    target.full_name = data.full_name
    target.phone = data.phone
    target.is_active = data.is_active
    db.commit()
    db.refresh(target)
    return user_out(db, target)
