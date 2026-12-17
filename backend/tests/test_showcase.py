from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
import os
import subprocess
import sys
from threading import Barrier
from time import perf_counter

from sqlalchemy import func

from app import models as m
from app.showcase import populate_showcase


def snapshot(db):
    return {
        "orders": db.query(m.WorkOrder).count(),
        "estimates": db.query(m.Estimate).count(),
        "payments": db.query(m.Payment).count(),
        "movements": db.query(m.StockMovement).count(),
        "stock": [(p.id, p.stock_quantity) for p in db.query(m.Part).order_by(m.Part.id)],
    }


def test_showcase_import_preserves_state_and_is_repeatable(setup_db):
    with setup_db() as db:
        assert populate_showcase(db) == 24
        db.commit()
        before = snapshot(db)
        assert db.get(m.Part, 1).stock_quantity == 1
        assert db.get(m.Part, 2).stock_quantity == 0
        assert populate_showcase(db) == 0
        db.commit()
        assert snapshot(db) == before
        assert db.query(m.Payment).count() == 8
        assert db.query(func.sum(m.Payment.amount)).scalar() == Decimal("46700.00")


def test_showcase_history_stock_and_estimates_are_consistent(setup_db):
    with setup_db() as db:
        populate_showcase(db)
        db.commit()
        for order in db.query(m.WorkOrder):
            history = (
                db.query(m.OrderStatusHistory)
                .filter_by(work_order_id=order.id)
                .order_by(m.OrderStatusHistory.id)
                .all()
            )
            assert history[0].new_status == "requested"
            assert history[-1].new_status == order.status
            assert all(a.created_at <= b.created_at for a, b in zip(history, history[1:]))
            if order.status == "completed":
                payment = db.query(m.Payment).filter_by(work_order_id=order.id).one()
                estimate = (
                    db.query(m.Estimate).filter_by(work_order_id=order.id, status="approved").one()
                )
                assert payment.amount == estimate.total_amount
                assert order.repair_started_at < payment.paid_at <= order.completed_at
                assert (
                    db.query(m.EstimateService)
                    .filter(
                        m.EstimateService.estimate_id == estimate.id,
                        m.EstimateService.task_status != "completed",
                    )
                    .count()
                    == 0
                )
        ledger = dict(
            db.query(m.StockMovement.part_id, func.sum(m.StockMovement.quantity_delta))
            .group_by(m.StockMovement.part_id)
            .all()
        )
        reserved = dict(
            db.query(m.EstimatePart.part_id, func.sum(m.EstimatePart.quantity))
            .filter_by(stock_status="reserved")
            .group_by(m.EstimatePart.part_id)
            .all()
        )
        for part in db.query(m.Part):
            if part.id in ledger:
                assert part.stock_quantity == ledger[part.id]
            assert part.stock_quantity >= reserved.get(part.id, 0)
        revisions = db.query(m.Estimate).filter_by(revision=2).one()
        old = (
            db.query(m.Estimate).filter_by(work_order_id=revisions.work_order_id, revision=1).one()
        )
        assert old.status == "rejected" and revisions.status == "sent"


def test_concurrent_showcase_import_runs_once(setup_db):
    barrier = Barrier(2)

    def populate():
        with setup_db() as db:
            barrier.wait(timeout=10)
            created = populate_showcase(db)
            db.commit()
            return created

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(lambda _: populate(), range(2))) == [0, 24]
    with setup_db() as db:
        assert db.query(m.WorkOrder).count() == 24
        assert db.query(m.Payment).count() == 8


def test_database_environment_variables_encode_password_correctly():
    env = dict(os.environ)
    env.update(
        DATABASE_URL="",
        DB_HOST="db",
        DB_NAME="autoservice",
        DB_USER="u@ser",
        DB_PASSWORD="p@ss:#?%word",
        DB_PORT="5432",
    )
    code = (
        "from app.config import DATABASE_URL; from sqlalchemy.engine import make_url; "
        "u=make_url(DATABASE_URL); assert u.password=='p@ss:#?%word'; "
        "assert u.username=='u@ser'; assert u.host=='db'; assert u.database=='autoservice'"
    )
    subprocess.run([sys.executable, "-c", code], env=env, check=True, capture_output=True)


def test_reference_lists_load_within_two_seconds(client, headers, setup_db):
    with setup_db() as db:
        db.add_all(
            [
                m.WorkOrder(
                    customer_id=1,
                    vehicle_id=1,
                    complaint=f"Request {i}",
                    status="requested",
                    version=1,
                )
                for i in range(100)
            ]
        )
        db.add_all(
            [
                m.Part(
                    sku=f"LOAD-{i}",
                    name=f"Part {i}",
                    unit_price=100,
                    stock_quantity=5,
                    minimum_stock=1,
                )
                for i in range(198)
            ]
        )
        db.commit()
    samples = []
    for i in range(6):
        start = perf_counter()
        orders = client.get("/api/staff/orders?limit=100", headers=headers["advisor"])
        parts = client.get("/api/staff/parts?limit=100", headers=headers["admin"])
        next_parts = client.get("/api/staff/parts?limit=100&offset=100", headers=headers["admin"])
        elapsed = perf_counter() - start
        assert orders.status_code == parts.status_code == next_parts.status_code == 200
        assert len(orders.json()) == 100
        assert len(parts.json()) + len(next_parts.json()) == 200
        if i:
            samples.append(elapsed)
    print(f"Reference lists: max={max(samples):.3f}s, mean={sum(samples)/len(samples):.3f}s")
    assert max(samples) < 2
