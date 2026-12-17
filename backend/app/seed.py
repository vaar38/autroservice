"""Local initialization: python -m app.seed --demo or --admin-email EMAIL."""

import argparse
from decimal import Decimal
from getpass import getpass
import os

from app import models as m
from app.db import SessionLocal
from app.schemas import Register
from app.security import password_hash

DEMO_PASSWORD = "DemoAuto2026!"


def ensure_user(db, email, name, role_code, password):
    role = db.query(m.Role).filter_by(code=role_code).one()
    user = db.query(m.User).filter_by(email=email).one_or_none()
    if user:
        if user.role_id != role.id:
            raise ValueError(f"Email {email} уже принадлежит другой роли")
        return user
    data = Register(email=email, full_name=name, password=password)
    user = m.User(
        email=str(data.email).lower(),
        full_name=data.full_name,
        password_hash=password_hash.hash(data.password),
        role_id=role.id,
        phone="+7 900 000-00-00",
    )
    db.add(user)
    db.flush()
    return user


def demo(db):
    accounts = [
        ("admin@example.com", "Алексей Волков", "admin"),
        ("advisor@example.com", "Мария Соколова", "advisor"),
        ("mechanic@example.com", "Дмитрий Орлов", "mechanic"),
        ("customer@example.com", "Иван Петров", "customer"),
    ]
    users = {
        role: ensure_user(db, email, name, role, DEMO_PASSWORD) for email, name, role in accounts
    }
    services = [
        ("Диагностика ходовой", "Диагностика", "1200", 40),
        ("Компьютерная диагностика", "Диагностика", "1500", 45),
        ("Замена моторного масла", "Техническое обслуживание", "1000", 40),
        ("Замена воздушного фильтра", "Техническое обслуживание", "400", 15),
        ("Замена салонного фильтра", "Техническое обслуживание", "500", 20),
        ("Замена передних тормозных колодок", "Тормозная система", "2000", 60),
        ("Замена тормозных дисков", "Тормозная система", "2800", 90),
        ("Замена амортизатора", "Подвеска", "2500", 90),
        ("Замена свечей зажигания", "Двигатель", "1200", 45),
        ("Шиномонтаж комплекта колёс", "Колёса", "2400", 60),
    ]
    for name, category, price, minutes in services:
        if not db.query(m.Service.id).filter_by(name=name).first():
            db.add(
                m.Service(
                    name=name,
                    category=category,
                    base_price=Decimal(price),
                    duration_minutes=minutes,
                    description="Работа выполняется по смете",
                )
            )
    parts = [
        ("OIL-5W40-4L", "Масло моторное 5W-40, 4 л", "Lukoil", "3200", 10, 3),
        ("FILTER-OIL-01", "Фильтр масляный", "MANN", "650", 15, 4),
        ("FILTER-AIR-01", "Фильтр воздушный", "MANN", "900", 8, 3),
        ("FILTER-CAB-01", "Фильтр салонный", "Filtron", "750", 8, 3),
        ("PAD-FRONT-01", "Колодки тормозные передние, комплект", "TRW", "4200", 6, 2),
        ("DISC-FRONT-01", "Диск тормозной передний", "Brembo", "3800", 8, 2),
        ("SHOCK-FRONT-01", "Амортизатор передний", "KYB", "6500", 4, 2),
        ("PLUG-01", "Свеча зажигания", "NGK", "600", 16, 4),
        ("BRAKE-FLUID-1L", "Жидкость тормозная DOT 4, 1 л", "Sintec", "700", 5, 2),
        ("BELT-01", "Ремень приводной", "Gates", "1800", 3, 2),
        ("WIPER-SET-01", "Щётки стеклоочистителя, комплект", "Bosch", "1600", 5, 2),
        ("LAMP-H7-01", "Лампа H7", "Osram", "450", 2, 3),
    ]
    for sku, name, manufacturer, price, quantity, minimum in parts:
        if db.query(m.Part.id).filter_by(sku=sku).first():
            continue
        part = m.Part(
            sku=sku,
            name=name,
            manufacturer=manufacturer,
            unit_price=Decimal(price),
            stock_quantity=quantity,
            minimum_stock=minimum,
        )
        db.add(part)
        db.flush()
        db.add(
            m.StockMovement(
                part_id=part.id,
                actor_id=users["admin"].id,
                quantity_delta=quantity,
                reason="receipt",
                comment="Начальное наполнение",
            )
        )
    if not db.query(m.Vehicle.id).filter_by(owner_id=users["customer"].id).first():
        db.add(
            m.Vehicle(
                owner_id=users["customer"].id,
                brand="Kia",
                model="Rio",
                registration_number="А123ВС77",
                release_year=2018,
                mileage=85000,
            )
        )


def main():
    parser = argparse.ArgumentParser(description="Начальное наполнение автосервиса")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument(
        "--demo", action="store_true", help="Локальные демонстрационные аккаунты и каталог"
    )
    group.add_argument(
        "--showcase", action="store_true", help="Демонстрационный автосервис с историей заказов"
    )
    group.add_argument("--admin-email", help="Email первого администратора")
    parser.add_argument("--name", default="Администратор")
    args = parser.parse_args()
    with SessionLocal() as db:
        if args.showcase:
            from app.showcase import populate_showcase

            created = populate_showcase(db)
            print(f"Добавлено заказ-нарядов: {created}")
        elif args.demo:
            demo(db)
        else:
            password = os.environ.get("ADMIN_PASSWORD") or getpass(
                "Пароль администратора (от 8 символов): "
            )
            ensure_user(db, args.admin_email.lower(), args.name, "admin", password)
        db.commit()
    print("Готово. Повторный запуск сохраняет существующие пароли, каталог и остатки.")
    if args.demo or args.showcase:
        print("Локальные аккаунты: admin/advisor/mechanic/customer@example.com")
        print(f"Пароль новых демоаккаунтов: {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
