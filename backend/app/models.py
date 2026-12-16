from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)

from app.db import Base


class Role(Base):
    __tablename__ = "roles"
    id = Column(Integer, primary_key=True)
    code = Column(String(24), nullable=False, unique=True)
    name = Column(Text, nullable=False)
    __table_args__ = (
        CheckConstraint("code IN ('customer','advisor','mechanic','admin')", name="ck_roles_code"),
    )


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False, index=True)
    email = Column(String(255), nullable=False, unique=True)
    password_hash = Column(Text, nullable=False)
    full_name = Column(Text, nullable=False)
    phone = Column(String(32))
    is_active = Column(Boolean, nullable=False, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )


class Vehicle(Base):
    __tablename__ = "vehicles"
    id = Column(Integer, primary_key=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    brand = Column(String(100), nullable=False)
    model = Column(String(100), nullable=False)
    vin = Column(String(17), unique=True)
    registration_number = Column(String(16), nullable=False)
    release_year = Column(SmallInteger, nullable=False)
    mileage = Column(Integer, nullable=False)
    is_active = Column(Boolean, nullable=False, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )
    __table_args__ = (
        CheckConstraint("mileage >= 0", name="ck_vehicles_mileage"),
        CheckConstraint("release_year BETWEEN 1886 AND 2100", name="ck_vehicles_year"),
    )


class WorkOrder(Base):
    __tablename__ = "work_orders"
    id = Column(Integer, primary_key=True)
    customer_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False, index=True)
    advisor_id = Column(Integer, ForeignKey("users.id"), index=True)
    mechanic_id = Column(Integer, ForeignKey("users.id"), index=True)
    complaint = Column(Text, nullable=False)
    preferred_date = Column(Date)
    mileage_at_intake = Column(Integer)
    diagnosis = Column(Text)
    inspection_photo_name = Column(Text)
    status = Column(String(24), nullable=False, server_default="requested", index=True)
    version = Column(Integer, nullable=False, server_default="1")
    created_at = Column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), index=True
    )
    repair_started_at = Column(DateTime(timezone=True))
    completed_at = Column(DateTime(timezone=True))
    __table_args__ = (
        CheckConstraint(
            "status IN ('requested','rejected','new','diagnosing','awaiting_approval',"
            "'approved','in_progress','ready','completed','cancelled')",
            name="ck_orders_status",
        ),
        CheckConstraint("version > 0", name="ck_orders_version"),
        CheckConstraint("mileage_at_intake >= 0", name="ck_orders_mileage"),
        CheckConstraint(
            "status IN ('requested','rejected','cancelled') OR advisor_id IS NOT NULL",
            name="ck_orders_advisor",
        ),
        CheckConstraint(
            "status NOT IN ('diagnosing','awaiting_approval','approved','in_progress',"
            "'ready','completed') OR mechanic_id IS NOT NULL",
            name="ck_orders_mechanic",
        ),
    )


class Service(Base):
    __tablename__ = "services"
    id = Column(Integer, primary_key=True)
    name = Column(String(200), nullable=False)
    category = Column(String(100), nullable=False)
    description = Column(Text)
    base_price = Column(Numeric(12, 2), nullable=False)
    duration_minutes = Column(Integer, nullable=False)
    is_active = Column(Boolean, nullable=False, server_default=text("true"))
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )
    __table_args__ = (
        CheckConstraint("base_price >= 0", name="ck_services_price"),
        CheckConstraint("duration_minutes > 0", name="ck_services_duration"),
    )


class Part(Base):
    __tablename__ = "parts"
    id = Column(Integer, primary_key=True)
    sku = Column(String(64), nullable=False, unique=True)
    name = Column(String(200), nullable=False)
    manufacturer = Column(String(100))
    unit_price = Column(Numeric(12, 2), nullable=False)
    stock_quantity = Column(Integer, nullable=False, server_default="0")
    minimum_stock = Column(Integer, nullable=False, server_default="0")
    is_active = Column(Boolean, nullable=False, server_default=text("true"))
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.clock_timestamp(),
    )
    __table_args__ = (
        CheckConstraint("unit_price >= 0", name="ck_parts_price"),
        CheckConstraint("stock_quantity >= 0 AND minimum_stock >= 0", name="ck_parts_stock"),
    )


class Estimate(Base):
    __tablename__ = "estimates"
    id = Column(Integer, primary_key=True)
    work_order_id = Column(Integer, ForeignKey("work_orders.id"), nullable=False, index=True)
    revision = Column(Integer, nullable=False)
    status = Column(String(24), nullable=False, server_default="draft")
    created_by_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    total_amount = Column(Numeric(12, 2), nullable=False, server_default="0")
    decision_reason = Column(Text)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    sent_at = Column(DateTime(timezone=True))
    decided_at = Column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("work_order_id", "revision", name="uq_estimates_order_revision"),
        CheckConstraint("revision > 0 AND total_amount >= 0", name="ck_estimates_values"),
        CheckConstraint(
            "status IN ('draft','sent','approved','rejected','superseded')",
            name="ck_estimates_status",
        ),
        Index(
            "uq_estimates_current",
            "work_order_id",
            unique=True,
            postgresql_where=text("status IN ('sent','approved')"),
        ),
        Index(
            "uq_estimates_draft",
            "work_order_id",
            unique=True,
            postgresql_where=text("status = 'draft'"),
        ),
    )


class EstimateService(Base):
    __tablename__ = "estimate_services"
    id = Column(Integer, primary_key=True)
    estimate_id = Column(Integer, ForeignKey("estimates.id"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False, index=True)
    name_snapshot = Column(Text, nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(12, 2), nullable=False)
    task_status = Column(String(24), nullable=False, server_default="pending")
    result_note = Column(Text)
    started_at = Column(DateTime(timezone=True))
    completed_at = Column(DateTime(timezone=True))
    __table_args__ = (
        UniqueConstraint("estimate_id", "service_id", name="uq_estimate_services_item"),
        CheckConstraint("quantity > 0 AND unit_price >= 0", name="ck_estimate_services_values"),
        CheckConstraint(
            "task_status IN ('pending','in_progress','completed')",
            name="ck_estimate_services_status",
        ),
    )


class EstimatePart(Base):
    __tablename__ = "estimate_parts"
    id = Column(Integer, primary_key=True)
    estimate_id = Column(Integer, ForeignKey("estimates.id"), nullable=False, index=True)
    part_id = Column(Integer, ForeignKey("parts.id"), nullable=False, index=True)
    name_snapshot = Column(Text, nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(12, 2), nullable=False)
    stock_status = Column(String(24), nullable=False, server_default="not_reserved")
    __table_args__ = (
        UniqueConstraint("estimate_id", "part_id", name="uq_estimate_parts_item"),
        CheckConstraint("quantity > 0 AND unit_price >= 0", name="ck_estimate_parts_values"),
        CheckConstraint(
            "stock_status IN ('not_reserved','reserved','consumed','released')",
            name="ck_estimate_parts_status",
        ),
        Index(
            "ix_estimate_parts_reserved",
            "part_id",
            postgresql_where=text("stock_status = 'reserved'"),
        ),
    )


class OrderStatusHistory(Base):
    __tablename__ = "order_status_history"
    id = Column(Integer, primary_key=True)
    work_order_id = Column(Integer, ForeignKey("work_orders.id"), nullable=False, index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    previous_status = Column(String(24))
    new_status = Column(String(24), nullable=False)
    reason = Column(Text)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())


class StockMovement(Base):
    __tablename__ = "stock_movements"
    id = Column(Integer, primary_key=True)
    part_id = Column(Integer, ForeignKey("parts.id"), nullable=False, index=True)
    work_order_id = Column(Integer, ForeignKey("work_orders.id"), index=True)
    actor_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    quantity_delta = Column(Integer, nullable=False)
    reason = Column(String(24), nullable=False)
    comment = Column(Text)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    __table_args__ = (
        CheckConstraint("quantity_delta <> 0", name="ck_movements_nonzero"),
        CheckConstraint("reason IN ('receipt','adjustment','consume')", name="ck_movements_reason"),
        CheckConstraint("reason <> 'receipt' OR quantity_delta > 0", name="ck_movements_receipt"),
        CheckConstraint(
            "reason <> 'consume' OR (quantity_delta < 0 AND work_order_id IS NOT NULL)",
            name="ck_movements_consume",
        ),
        Index(
            "uq_movements_order_consume",
            "work_order_id",
            "part_id",
            unique=True,
            postgresql_where=text("reason = 'consume'"),
        ),
    )


class Payment(Base):
    __tablename__ = "payments"
    id = Column(Integer, primary_key=True)
    work_order_id = Column(Integer, ForeignKey("work_orders.id"), nullable=False, unique=True)
    recorded_by_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)
    amount = Column(Numeric(12, 2), nullable=False)
    method = Column(String(24), nullable=False)
    paid_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), index=True)
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_payments_amount"),
        CheckConstraint("method IN ('cash','card')", name="ck_payments_method"),
    )
