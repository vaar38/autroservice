from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from threading import Barrier

from PIL import Image
import pytest
from sqlalchemy import func, text

from app import models as m


def call(client, headers, role, method, path, body=None, status=200):
    response = client.request(method, "/api" + path, headers=headers[role], json=body)
    assert response.status_code == status, response.text
    return response.json()


def change(client, headers, role, order, suffix, values=None, method="POST", status=200):
    body = {"expected_version": order["version"], **(values or {})}
    prefix = "/orders" if role in {"customer", "other"} else "/staff/orders"
    return call(client, headers, role, method, f"{prefix}/{order['id']}{suffix}", body, status)


def requested(client, headers):
    return call(
        client,
        headers,
        "customer",
        "POST",
        "/orders",
        {
            "vehicle_id": 1,
            "complaint": "Engine noise",
        },
        201,
    )


def diagnosing(client, headers):
    order = requested(client, headers)
    order = change(client, headers, "advisor", order, "/accept", {"mileage_at_intake": 10000})
    order = change(client, headers, "advisor", order, "/assign", {"mechanic_id": 3})
    order = change(client, headers, "mechanic", order, "/diagnosis/start")
    return change(
        client,
        headers,
        "mechanic",
        order,
        "/diagnosis",
        {
            "diagnosis": "Replace filter",
        },
        method="PATCH",
    )


def quoted(client, headers, parts=None):
    order = diagnosing(client, headers)
    order = change(
        client,
        headers,
        "advisor",
        order,
        "/estimates",
        {
            "services": [{"service_id": 1, "quantity": 1}],
            "parts": [{"part_id": 1, "quantity": 1}] if parts is None else parts,
        },
        status=201,
    )
    estimate = order["estimates"][-1]
    return change(client, headers, "advisor", order, f"/estimates/{estimate['id']}/send")


def approved(client, headers):
    order = quoted(client, headers)
    estimate = order["estimates"][-1]
    return change(
        client,
        headers,
        "customer",
        order,
        f"/estimates/{estimate['id']}/approve",
        {
            "revision": estimate["revision"],
        },
    )


def ready(client, headers):
    order = approved(client, headers)
    order = change(client, headers, "mechanic", order, "/repair/start")
    task = order["estimates"][-1]["services"][0]
    order = change(
        client,
        headers,
        "mechanic",
        order,
        f"/tasks/{task['id']}",
        {
            "task_status": "in_progress",
        },
        method="PATCH",
    )
    order = change(
        client,
        headers,
        "mechanic",
        order,
        f"/tasks/{task['id']}",
        {
            "task_status": "completed",
            "result_note": "Filter replaced",
        },
        method="PATCH",
    )
    return change(client, headers, "mechanic", order, "/ready")


def test_health_and_openapi(client):
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    schema = client.get("/openapi.json").json()
    assert "/api/orders/{order_id}/estimates/{estimate_id}/approve" in schema["paths"]


def test_registration_login(client):
    data = {"email": "new@example.com", "full_name": "New Customer", "password": "LongPassword1!"}
    response = client.post("/api/auth/register", json=data)
    assert response.status_code == 201
    assert response.json()["role"] == "customer"
    assert "password_hash" not in response.json()
    login = client.post(
        "/api/auth/login", json={"email": data["email"], "password": data["password"]}
    )
    assert login.status_code == 200
    assert (
        client.get(
            "/api/users/me",
            headers={
                "Authorization": "Bearer " + login.json()["access_token"],
            },
        ).json()["email"]
        == data["email"]
    )
    assert client.post("/api/auth/register", json=data).status_code == 409


@pytest.mark.parametrize(
    "email,password",
    [
        ("user1@example.com", "wrong-password"),
        ("nobody@example.com", "TestPassword123!"),
    ],
)
def test_wrong_login(client, email, password):
    assert (
        client.post("/api/auth/login", json={"email": email, "password": password}).status_code
        == 401
    )


def test_privilege_injection_and_anonymous_access(client, headers):
    assert (
        client.post(
            "/api/auth/register",
            json={
                "email": "new@example.com",
                "full_name": "New User",
                "password": "LongPassword1!",
                "role": "admin",
            },
        ).status_code
        == 422
    )
    assert client.get("/api/vehicles").status_code == 401
    call(client, headers, "customer", "GET", "/admin/users", status=403)


def test_ownership_and_mechanic_scope(client, headers):
    order = requested(client, headers)
    call(client, headers, "other", "GET", f"/orders/{order['id']}", status=404)
    call(client, headers, "mechanic", "GET", f"/staff/orders/{order['id']}", status=404)
    call(client, headers, "customer", "GET", "/vehicles/2", status=404)
    call(
        client,
        headers,
        "customer",
        "POST",
        "/orders",
        {
            "vehicle_id": 2,
            "complaint": "Noise",
        },
        status=404,
    )


@pytest.mark.parametrize("field,value", [("vin", "BAD"), ("mileage", -1), ("release_year", 2200)])
def test_vehicle_validation(client, headers, field, value):
    data = {
        "brand": "Kia",
        "model": "Rio",
        "registration_number": "A111AA",
        "release_year": 2020,
        "mileage": 100,
    }
    data[field] = value
    call(client, headers, "customer", "POST", "/vehicles", data, 422)


def test_vehicle_mileage_and_hide_guard(client, headers):
    car = call(client, headers, "customer", "GET", "/vehicles/1")
    data = {
        k: car[k]
        for k in [
            "brand",
            "model",
            "vin",
            "registration_number",
            "release_year",
            "mileage",
            "updated_at",
        ]
    }
    data["mileage"] = 9999
    call(client, headers, "customer", "PATCH", "/vehicles/1", data, 409)
    requested(client, headers)
    call(
        client, headers, "customer", "DELETE", "/vehicles/1", {"updated_at": car["updated_at"]}, 409
    )


def test_accept_is_idempotent(client, headers):
    order = requested(client, headers)
    first = change(client, headers, "advisor", order, "/accept", {"mileage_at_intake": 10000})
    again = change(client, headers, "advisor", order, "/accept", {"mileage_at_intake": 10000})
    assert first["id"] == again["id"]
    assert len(again["history"]) == 2
    assert first["version"] == again["version"]


def test_concurrent_accept(client, headers, setup_db):
    order = requested(client, headers)
    barrier = Barrier(2)

    def accept():
        barrier.wait(timeout=10)
        return change(client, headers, "advisor", order, "/accept", {"mileage_at_intake": 10000})

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: accept(), range(2)))
    assert results[0]["id"] == results[1]["id"]
    with setup_db() as db:
        assert db.query(m.WorkOrder).count() == 1
        assert db.query(m.OrderStatusHistory).count() == 2


def test_empty_estimate_and_bad_quantity(client, headers):
    order = diagnosing(client, headers)
    draft = change(client, headers, "advisor", order, "/estimates", status=201)
    estimate = draft["estimates"][-1]
    change(client, headers, "advisor", draft, f"/estimates/{estimate['id']}/send", status=409)
    change(
        client,
        headers,
        "advisor",
        draft,
        f"/estimates/{estimate['id']}",
        {
            "services": [{"service_id": 1, "quantity": -1}],
        },
        method="PUT",
        status=422,
    )


def test_snapshot_and_immutable_sent_estimate(client, headers):
    order = quoted(client, headers)
    service = call(client, headers, "customer", "GET", "/services/1")
    data = {
        k: service[k]
        for k in [
            "name",
            "category",
            "description",
            "base_price",
            "duration_minutes",
            "is_active",
            "updated_at",
        ]
    }
    data["base_price"] = "9999.00"
    call(client, headers, "admin", "PATCH", "/admin/services/1", data)
    stored = call(client, headers, "customer", "GET", f"/orders/{order['id']}")
    assert stored["estimates"][-1]["services"][0]["unit_price"] == "1000.00"
    estimate = order["estimates"][-1]
    change(
        client, headers, "advisor", order, f"/estimates/{estimate['id']}", method="PUT", status=409
    )


def test_atomic_approval_insufficient_part(client, headers, setup_db):
    order = quoted(client, headers, [{"part_id": 1, "quantity": 1}, {"part_id": 2, "quantity": 1}])
    estimate = order["estimates"][-1]
    change(
        client,
        headers,
        "customer",
        order,
        f"/estimates/{estimate['id']}/approve",
        {"revision": 1},
        status=409,
    )
    with setup_db() as db:
        assert db.query(m.EstimatePart).filter_by(stock_status="reserved").count() == 0
        assert db.get(m.WorkOrder, order["id"]).status == "awaiting_approval"


def test_concurrent_last_part(client, headers, setup_db):
    orders = [quoted(client, headers), quoted(client, headers)]
    barrier = Barrier(2)

    def approve(order):
        barrier.wait(timeout=10)
        return client.post(
            f"/api/orders/{order['id']}/estimates/{order['estimates'][-1]['id']}/approve",
            headers=headers["customer"],
            json={"expected_version": order["version"], "revision": 1},
        ).status_code

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(approve, orders))
    assert sorted(results) == [200, 409]
    with setup_db() as db:
        assert (
            db.query(func.sum(m.EstimatePart.quantity)).filter_by(stock_status="reserved").scalar()
            == 1
        )
        assert db.get(m.Part, 1).stock_quantity == 1


def test_new_revision_releases_and_old_revision_conflicts(client, headers, setup_db):
    order = approved(client, headers)
    original = order["estimates"][-1]
    order = change(
        client,
        headers,
        "advisor",
        order,
        "/estimates",
        {
            "services": [{"service_id": 1, "quantity": 1}],
        },
        status=201,
    )
    assert order["status"] == "diagnosing"
    assert order["estimates"][0]["parts"][0]["stock_status"] == "released"
    assert order["estimates"][-1]["revision"] == 2
    with setup_db() as db:
        assert db.get(m.Part, 1).stock_quantity == 1
    change(
        client,
        headers,
        "customer",
        order,
        f"/estimates/{original['id']}/approve",
        {"revision": 1},
        status=409,
    )


def test_cancel_idempotency(client, headers, setup_db):
    order = approved(client, headers)
    cancelled = change(client, headers, "customer", order, "/cancel", {"reason": "Changed plans"})
    repeated = change(client, headers, "customer", order, "/cancel", {"reason": "Changed plans"})
    assert len(cancelled["history"]) == len(repeated["history"])
    with setup_db() as db:
        assert db.get(m.Part, 1).stock_quantity == 1
        assert db.query(m.EstimatePart).filter_by(stock_status="reserved").count() == 0


def test_repair_consumes_once_and_cannot_cancel(client, headers, setup_db):
    order = approved(client, headers)
    first = change(client, headers, "mechanic", order, "/repair/start")
    repeated = change(client, headers, "mechanic", order, "/repair/start")
    assert first["version"] == repeated["version"]
    change(client, headers, "customer", first, "/cancel", {"reason": "Cancel"}, status=409)
    with setup_db() as db:
        assert db.get(m.Part, 1).stock_quantity == 0
        assert db.query(m.StockMovement).filter_by(reason="consume").count() == 1


def test_ready_requires_completed_work(client, headers):
    order = approved(client, headers)
    order = change(client, headers, "mechanic", order, "/repair/start")
    change(client, headers, "mechanic", order, "/ready", status=409)
    task = order["estimates"][-1]["services"][0]
    change(
        client,
        headers,
        "mechanic",
        order,
        f"/tasks/{task['id']}",
        {
            "task_status": "completed",
            "result_note": "Done",
        },
        method="PATCH",
        status=409,
    )


def test_stock_cannot_drop_below_reserve_and_stale_timestamp(client, headers):
    approved(client, headers)
    part = call(client, headers, "admin", "GET", "/staff/parts/1")
    call(
        client,
        headers,
        "admin",
        "POST",
        "/admin/parts/1/movements",
        {
            "updated_at": part["updated_at"],
            "quantity_delta": -1,
            "reason": "adjustment",
            "comment": "Correction",
        },
        409,
    )
    call(
        client,
        headers,
        "admin",
        "POST",
        "/admin/parts/1/movements",
        {
            "updated_at": part["updated_at"],
            "quantity_delta": 2,
            "reason": "receipt",
            "comment": "Delivery",
        },
        201,
    )
    call(
        client,
        headers,
        "admin",
        "POST",
        "/admin/parts/1/movements",
        {
            "updated_at": part["updated_at"],
            "quantity_delta": 2,
            "reason": "receipt",
            "comment": "Delivery",
        },
        409,
    )


def test_full_cycle_payment_and_report(client, headers, setup_db):
    order = ready(client, headers)
    change(client, headers, "advisor", order, "/complete", status=409)
    change(
        client,
        headers,
        "advisor",
        order,
        "/payment",
        {"amount": "1.00", "method": "cash"},
        status=409,
    )
    paid = change(
        client,
        headers,
        "advisor",
        order,
        "/payment",
        {"amount": "1500.00", "method": "cash"},
        status=201,
    )
    change(
        client,
        headers,
        "advisor",
        order,
        "/payment",
        {"amount": "1500.00", "method": "cash"},
        status=201,
    )
    completed = change(client, headers, "advisor", paid, "/complete")
    assert completed["status"] == "completed"
    report = call(client, headers, "admin", "GET", "/admin/reports")
    assert report["completed_orders"] == 1
    assert report["revenue"] == "1500.00"
    assert report["active_orders"] == 0
    with setup_db() as db:
        assert db.query(m.Payment).count() == 1
        assert db.query(m.StockMovement).filter_by(reason="consume").count() == 1


def test_reject_estimate_requires_new_revision(client, headers):
    order = quoted(client, headers)
    estimate = order["estimates"][-1]
    rejected = change(
        client,
        headers,
        "customer",
        order,
        f"/estimates/{estimate['id']}/reject",
        {
            "revision": 1,
            "reason": "Too expensive",
        },
    )
    assert rejected["status"] == "diagnosing"
    assert rejected["estimates"][-1]["decision_reason"] == "Too expensive"
    change(
        client,
        headers,
        "customer",
        rejected,
        f"/estimates/{estimate['id']}/approve",
        {"revision": 1},
        status=409,
    )


def test_photo_validation_and_private_access(client, headers):
    order = requested(client, headers)
    image = BytesIO()
    Image.new("RGB", (40, 40), "red").save(image, format="PNG")
    url = f"/api/orders/{order['id']}/photo"
    response = client.put(
        url,
        headers=headers["customer"],
        data={
            "expected_version": order["version"],
        },
        files={"file": ("../../test.png", image.getvalue(), "image/png")},
    )
    assert response.status_code == 200, response.text
    assert response.json()["has_photo"] is True
    assert client.get(url, headers=headers["customer"]).headers["content-type"] == "image/jpeg"
    assert client.get(url, headers=headers["other"]).status_code == 404
    assert (
        client.put(
            url,
            headers=headers["customer"],
            data={
                "expected_version": response.json()["version"],
            },
            files={"file": ("fake.jpg", b"<html>bad</html>", "image/jpeg")},
        ).status_code
        == 422
    )
    assert (
        client.put(
            url,
            headers=headers["customer"],
            data={
                "expected_version": response.json()["version"],
            },
            files={"file": ("huge.jpg", b"x" * (5 * 1024 * 1024 + 1), "image/jpeg")},
        ).status_code
        == 413
    )


def test_disabled_user_and_staff_guard(client, headers, setup_db):
    order = diagnosing(client, headers)
    mechanic = call(client, headers, "admin", "GET", "/admin/users?role=mechanic")[0]
    call(
        client,
        headers,
        "admin",
        "PATCH",
        f"/admin/users/{mechanic['id']}",
        {
            "updated_at": mechanic["updated_at"],
            "full_name": mechanic["full_name"],
            "role": "mechanic",
            "is_active": False,
        },
        409,
    )
    with setup_db() as db:
        db.get(m.User, 5).is_active = False
        db.commit()
    call(client, headers, "other", "GET", "/users/me", status=401)
    assert order["mechanic_id"] == 3


def test_catalog_soft_delete_and_pagination(client, headers):
    service = call(client, headers, "customer", "GET", "/services/1")
    call(
        client,
        headers,
        "admin",
        "DELETE",
        "/admin/services/1",
        {"updated_at": service["updated_at"]},
    )
    assert client.get("/api/services").json() == []
    assert client.get("/api/services/1").status_code == 404
    assert len(call(client, headers, "admin", "GET", "/admin/services")) == 1
    assert client.get("/api/services?limit=101").status_code == 422


def test_migration_schema_matches_models(setup_db):
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext

    with setup_db.kw["bind"].connect() as conn:
        assert compare_metadata(MigrationContext.configure(conn), m.Base.metadata) == []
        assert conn.execute(text("SELECT version_num FROM alembic_version")).scalar() == "0001"


def test_part_crud_receipt_and_reserve_hide_guard(client, headers):
    part = call(
        client,
        headers,
        "admin",
        "POST",
        "/admin/parts",
        {
            "sku": "NEW",
            "name": "New filter",
            "unit_price": "200.00",
            "minimum_stock": 1,
        },
        201,
    )
    part = call(
        client,
        headers,
        "admin",
        "POST",
        f"/admin/parts/{part['id']}/movements",
        {
            "updated_at": part["updated_at"],
            "quantity_delta": 5,
            "reason": "receipt",
            "comment": "New delivery",
        },
        201,
    )
    assert part["available_quantity"] == 5
    call(
        client,
        headers,
        "admin",
        "DELETE",
        f"/admin/parts/{part['id']}",
        {
            "updated_at": part["updated_at"],
        },
    )
    assert not call(client, headers, "admin", "GET", f"/staff/parts/{part['id']}")["is_active"]
    approved(client, headers)
    reserved = call(client, headers, "admin", "GET", "/staff/parts/1")
    data = {
        k: reserved[k]
        for k in ["sku", "name", "manufacturer", "unit_price", "minimum_stock", "updated_at"]
    }
    call(client, headers, "admin", "PATCH", "/admin/parts/1", {**data, "is_active": False}, 409)


def test_draft_edit_and_customer_draft_privacy(client, headers):
    order = diagnosing(client, headers)
    draft = change(client, headers, "advisor", order, "/estimates", status=201)
    customer = call(client, headers, "customer", "GET", f"/orders/{order['id']}")
    assert customer["estimates"] == []
    estimate = draft["estimates"][-1]
    edited = change(
        client,
        headers,
        "advisor",
        draft,
        f"/estimates/{estimate['id']}",
        {
            "services": [{"service_id": 1, "quantity": 2, "unit_price": "750.00"}],
        },
        method="PUT",
    )
    assert edited["estimates"][-1]["total_amount"] == "1500.00"
    assert len(edited["estimates"][-1]["services"]) == 1
    change(client, headers, "advisor", edited, f"/estimates/{estimate['id']}/send")


def test_staff_create_update_and_self_deactivation_guard(client, headers):
    staff = call(
        client,
        headers,
        "admin",
        "POST",
        "/admin/users",
        {
            "email": "newmechanic@example.com",
            "full_name": "New Mechanic",
            "password": "LongPassword1!",
            "role": "mechanic",
        },
        201,
    )
    staff = call(
        client,
        headers,
        "admin",
        "PATCH",
        f"/admin/users/{staff['id']}",
        {
            "updated_at": staff["updated_at"],
            "full_name": "Updated Mechanic",
            "role": "mechanic",
            "is_active": False,
        },
    )
    assert staff["is_active"] is False
    assert (
        client.post(
            "/api/auth/login",
            json={
                "email": staff["email"],
                "password": "LongPassword1!",
            },
        ).status_code
        == 401
    )
    admin = call(client, headers, "admin", "GET", "/users/me")
    call(
        client,
        headers,
        "admin",
        "PATCH",
        f"/admin/users/{admin['id']}",
        {
            "updated_at": admin["updated_at"],
            "full_name": admin["full_name"],
            "role": "admin",
            "is_active": False,
        },
        409,
    )


def test_concurrent_repair_start(client, headers, setup_db):
    order = approved(client, headers)
    barrier = Barrier(2)

    def start():
        barrier.wait(timeout=10)
        return change(client, headers, "mechanic", order, "/repair/start")

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _: start(), range(2)))
    assert all(o["status"] == "in_progress" for o in results)
    with setup_db() as db:
        assert db.get(m.Part, 1).stock_quantity == 0
        assert db.query(m.StockMovement).filter_by(reason="consume").count() == 1


def test_request_rejection_and_hidden_car(client, headers):
    order = requested(client, headers)
    rejected = change(client, headers, "advisor", order, "/reject", {"reason": "No equipment"})
    assert rejected["status"] == "rejected"
    car = call(client, headers, "customer", "GET", "/vehicles/1")
    call(client, headers, "customer", "DELETE", "/vehicles/1", {"updated_at": car["updated_at"]})
    call(
        client,
        headers,
        "customer",
        "POST",
        "/orders",
        {
            "vehicle_id": 1,
            "complaint": "Noise",
        },
        409,
    )


def test_parts_only_repair(client, headers):
    order = diagnosing(client, headers)
    order = change(
        client,
        headers,
        "advisor",
        order,
        "/estimates",
        {
            "parts": [{"part_id": 1, "quantity": 1}],
        },
        status=201,
    )
    estimate = order["estimates"][-1]
    order = change(client, headers, "advisor", order, f"/estimates/{estimate['id']}/send")
    order = change(
        client, headers, "customer", order, f"/estimates/{estimate['id']}/approve", {"revision": 1}
    )
    order = change(client, headers, "mechanic", order, "/repair/start")
    order = change(client, headers, "mechanic", order, "/ready")
    assert order["status"] == "ready"
    assert order["estimates"][-1]["total_amount"] == "500.00"


def test_migration_downgrade_and_upgrade(test_engine):
    from pathlib import Path
    from alembic import command
    from alembic.config import Config
    from sqlalchemy import inspect

    with test_engine.begin() as conn:
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        config.attributes["connection"] = conn
        command.downgrade(config, "base")
        assert inspect(conn).get_table_names() == ["alembic_version"]
        command.upgrade(config, "head")
        assert len(inspect(conn).get_table_names()) == 13


def test_unassigned_mechanic_cannot_change_work(client, headers, setup_db):
    order = approved(client, headers)
    order = change(client, headers, "mechanic", order, "/repair/start")
    task = order["estimates"][-1]["services"][0]
    with setup_db() as db:
        mechanic_role = db.query(m.Role).filter_by(code="mechanic").one()
        db.get(m.User, 5).role_id = mechanic_role.id
        db.commit()
    call(
        client,
        headers,
        "other",
        "PATCH",
        f"/staff/orders/{order['id']}/tasks/{task['id']}",
        {
            "expected_version": order["version"],
            "task_status": "in_progress",
        },
        404,
    )


def test_expired_and_forged_tokens(client):
    from datetime import datetime, timedelta, timezone
    import jwt
    from app.config import SECRET_KEY

    old = datetime.now(timezone.utc) - timedelta(hours=1)
    expired = jwt.encode(
        {
            "sub": "1",
            "iat": old,
            "exp": old + timedelta(minutes=1),
            "iss": "autoservice",
            "aud": "autoservice-api",
        },
        SECRET_KEY,
        algorithm="HS256",
    )
    for token in [expired, "forged.token.value"]:
        assert (
            client.get(
                "/api/users/me",
                headers={
                    "Authorization": "Bearer " + token,
                },
            ).status_code
            == 401
        )


def test_order_list_identifies_customer_and_vehicle(client, headers):
    order = requested(client, headers)
    rows = call(client, headers, "advisor", "GET", "/staff/orders")
    assert rows[0]["id"] == order["id"]
    assert rows[0]["customer_name"] == "User 1"
    assert rows[0]["vehicle_label"] == "Kia Rio"
    assert rows[0]["registration_number"] == "A123AA"
