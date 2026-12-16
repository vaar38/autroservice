from pathlib import Path
import re
from uuid import uuid4

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app import models as m
from app.config import DATABASE_URL
from app.db import get_db
from app.main import app
from app.security import create_token, password_hash


@pytest.fixture(scope="session")
def test_engine():
    import os

    url = os.environ.get("TEST_DATABASE_URL", DATABASE_URL)
    schema = "autoservice_test_" + uuid4().hex
    assert re.fullmatch(r"autoservice_test_[a-f0-9]{32}", schema)
    control = create_engine(url)
    with control.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))
    engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    try:
        with engine.begin() as conn:
            config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            config.attributes["connection"] = conn
            command.upgrade(config, "head")
        yield engine
    finally:
        engine.dispose()
        with control.begin() as conn:
            conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        control.dispose()


@pytest.fixture(scope="session")
def demo_hash():
    return password_hash.hash("TestPassword123!")


@pytest.fixture()
def setup_db(test_engine, demo_hash):
    tables = ", ".join(f'"{t}"' for t in m.Base.metadata.tables if t != "roles")
    with test_engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    factory = sessionmaker(bind=test_engine, expire_on_commit=False)
    with factory() as db:
        roles = {r.code: r.id for r in db.query(m.Role)}
        for i, role in enumerate(["customer", "advisor", "mechanic", "admin", "customer"], 1):
            db.add(
                m.User(
                    email=f"user{i}@example.com",
                    full_name=f"User {i}",
                    password_hash=demo_hash,
                    role_id=roles[role],
                )
            )
        db.flush()
        db.add_all(
            [
                m.Vehicle(
                    owner_id=1,
                    brand="Kia",
                    model="Rio",
                    registration_number="A123AA",
                    release_year=2018,
                    mileage=10000,
                ),
                m.Vehicle(
                    owner_id=5,
                    brand="Lada",
                    model="Vesta",
                    registration_number="B123BB",
                    release_year=2020,
                    mileage=20000,
                ),
                m.Service(
                    name="Oil change", category="Maintenance", base_price=1000, duration_minutes=40
                ),
                m.Part(
                    sku="P1", name="Oil filter", unit_price=500, stock_quantity=1, minimum_stock=1
                ),
                m.Part(
                    sku="P2", name="Air filter", unit_price=800, stock_quantity=0, minimum_stock=1
                ),
            ]
        )
        db.commit()
    yield factory


@pytest.fixture()
def client(setup_db, monkeypatch, tmp_path):
    from app import main
    from app.routers import photos

    def override_db():
        with setup_db() as db:
            try:
                yield db
            except Exception:
                db.rollback()
                raise

    app.dependency_overrides[get_db] = override_db
    monkeypatch.setattr(main, "SessionLocal", setup_db)
    monkeypatch.setattr(photos, "UPLOAD_DIR", tmp_path)
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


@pytest.fixture()
def headers():
    return {
        role: {"Authorization": "Bearer " + create_token(i)}
        for role, i in [
            ("customer", 1),
            ("advisor", 2),
            ("mechanic", 3),
            ("admin", 4),
            ("other", 5),
        ]
    }
