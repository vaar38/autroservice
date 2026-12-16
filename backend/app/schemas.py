from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]
Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2, allow_inf_nan=False)]
Quantity = Annotated[int, Field(gt=0, le=1000000, strict=True)]
RoleCode = Literal["customer", "advisor", "mechanic", "admin"]
Password = Annotated[str, StringConstraints(strip_whitespace=False, min_length=8, max_length=128)]
OrderStatus = Literal[
    "requested",
    "rejected",
    "new",
    "diagnosing",
    "awaiting_approval",
    "approved",
    "in_progress",
    "ready",
    "completed",
    "cancelled",
]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Output(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Register(Input):
    email: EmailStr = Field(max_length=255)
    password: Password
    full_name: Name
    phone: str | None = Field(default=None, max_length=32)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value):
        return value.lower()


class Login(Input):
    email: EmailStr
    password: Annotated[
        str, StringConstraints(strip_whitespace=False, min_length=1, max_length=128)
    ]


class UserOut(Output):
    id: int
    email: str
    full_name: str
    phone: str | None
    role: RoleCode
    is_active: bool
    created_at: datetime
    updated_at: datetime


class TokenOut(Output):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class StaffCreate(Register):
    role: Literal["advisor", "mechanic", "admin"]


class StaffUpdate(Input):
    updated_at: AwareDatetime
    full_name: Name
    phone: str | None = Field(default=None, max_length=32)
    role: RoleCode
    is_active: bool


class VehicleData(Input):
    brand: str = Field(min_length=1, max_length=100)
    model: str = Field(min_length=1, max_length=100)
    vin: str | None = Field(default=None, max_length=17)
    registration_number: str = Field(min_length=1, max_length=16)
    release_year: int = Field(ge=1886, le=2100)
    mileage: int = Field(ge=0, le=10000000)

    @field_validator("vin")
    @classmethod
    def validate_vin(cls, value):
        if not value:
            return None
        value = value.upper()
        if len(value) != 17 or any(c not in "0123456789ABCDEFGHJKLMNPRSTUVWXYZ" for c in value):
            raise ValueError("VIN: ровно 17 латинских букв и цифр, без I, O и Q")
        return value

    @field_validator("release_year")
    @classmethod
    def validate_year(cls, value):
        if value > date.today().year + 1:
            raise ValueError("Год выпуска не может быть позже следующего года")
        return value


class VehicleUpdate(VehicleData):
    updated_at: AwareDatetime


class VehicleOut(Output):
    id: int
    owner_id: int
    brand: str
    model: str
    vin: str | None
    registration_number: str
    release_year: int
    mileage: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class Timestamp(Input):
    updated_at: AwareDatetime


class ServiceData(Input):
    name: Name
    category: str = Field(min_length=1, max_length=100)
    description: Note | None = None
    base_price: Money
    duration_minutes: int = Field(gt=0, le=100000)
    is_active: bool = True


class ServiceUpdate(ServiceData):
    updated_at: AwareDatetime


class ServiceOut(Output):
    id: int
    name: str
    category: str
    description: str | None
    base_price: Decimal
    duration_minutes: int
    is_active: bool
    updated_at: datetime


class PartData(Input):
    sku: str = Field(min_length=1, max_length=64)
    name: Name
    manufacturer: str | None = Field(default=None, max_length=100)
    unit_price: Money
    minimum_stock: int = Field(default=0, ge=0, le=1000000)
    is_active: bool = True


class PartUpdate(PartData):
    updated_at: AwareDatetime


class PartOut(Output):
    id: int
    sku: str
    name: str
    manufacturer: str | None
    unit_price: Decimal
    minimum_stock: int
    stock_quantity: int
    reserved_quantity: int
    available_quantity: int
    is_active: bool
    updated_at: datetime


class StockChange(Input):
    updated_at: AwareDatetime
    quantity_delta: int = Field(ge=-1000000, le=1000000, strict=True)
    reason: Literal["receipt", "adjustment"]
    comment: Note

    @model_validator(mode="after")
    def check_delta(self):
        if not self.quantity_delta or (self.reason == "receipt" and self.quantity_delta < 0):
            raise ValueError("Приход положителен; движение не может быть нулевым")
        return self


class MovementOut(Output):
    id: int
    part_id: int
    work_order_id: int | None
    actor_id: int
    quantity_delta: int
    reason: str
    comment: str | None
    created_at: datetime


class OrderCreate(Input):
    vehicle_id: int = Field(gt=0)
    complaint: Note
    preferred_date: date | None = None

    @field_validator("preferred_date")
    @classmethod
    def not_in_past(cls, value):
        if value is not None and value < date.today():
            raise ValueError("Желаемая дата не может быть в прошлом")
        return value


class OrderVersion(Input):
    expected_version: int = Field(gt=0)


class Reason(OrderVersion):
    reason: Note


class AcceptOrder(OrderVersion):
    mileage_at_intake: int = Field(ge=0, le=10000000)


class AssignMechanic(OrderVersion):
    mechanic_id: int = Field(gt=0)


class Diagnosis(OrderVersion):
    diagnosis: Note


class ServiceLine(Input):
    service_id: int = Field(gt=0)
    quantity: Quantity = 1
    unit_price: Money | None = None


class PartLine(Input):
    part_id: int = Field(gt=0)
    quantity: Quantity = 1
    unit_price: Money | None = None


class EstimateWrite(OrderVersion):
    services: list[ServiceLine] = Field(default_factory=list, max_length=100)
    parts: list[PartLine] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def unique_lines(self):
        if len({s.service_id for s in self.services}) != len(self.services):
            raise ValueError("Услуга повторяется в смете")
        if len({p.part_id for p in self.parts}) != len(self.parts):
            raise ValueError("Запчасть повторяется в смете")
        return self


class EstimateDecision(OrderVersion):
    revision: int = Field(gt=0)


class EstimateReject(EstimateDecision):
    reason: Note


class TaskUpdate(OrderVersion):
    task_status: Literal["in_progress", "completed"]
    result_note: Note | None = None

    @model_validator(mode="after")
    def completion_note(self):
        if self.task_status == "completed" and not self.result_note:
            raise ValueError("Для завершения работы укажите результат")
        return self


class PaymentCreate(OrderVersion):
    amount: Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
    method: Literal["cash", "card"]


class ServiceLineOut(Output):
    id: int
    service_id: int
    name_snapshot: str
    quantity: int
    unit_price: Decimal
    task_status: str
    result_note: str | None
    started_at: datetime | None
    completed_at: datetime | None


class PartLineOut(Output):
    id: int
    part_id: int
    name_snapshot: str
    quantity: int
    unit_price: Decimal
    stock_status: str


class EstimateOut(Output):
    id: int
    work_order_id: int
    revision: int
    status: str
    total_amount: Decimal
    created_by_id: int
    decision_reason: str | None
    created_at: datetime
    sent_at: datetime | None
    decided_at: datetime | None
    services: list[ServiceLineOut]
    parts: list[PartLineOut]


class HistoryOut(Output):
    id: int
    actor_id: int
    previous_status: str | None
    new_status: str
    reason: str | None
    created_at: datetime


class PaymentOut(Output):
    id: int
    recorded_by_id: int
    amount: Decimal
    method: str
    paid_at: datetime


class OrderSummary(Output):
    customer_name: str | None = None
    vehicle_label: str | None = None
    registration_number: str | None = None
    id: int
    customer_id: int
    vehicle_id: int
    advisor_id: int | None
    mechanic_id: int | None
    complaint: str
    preferred_date: date | None
    mileage_at_intake: int | None
    diagnosis: str | None
    status: OrderStatus
    version: int
    created_at: datetime
    repair_started_at: datetime | None
    completed_at: datetime | None


class OrderOut(OrderSummary):
    customer: UserOut
    vehicle: VehicleOut
    advisor: UserOut | None
    mechanic: UserOut | None
    has_photo: bool
    estimates: list[EstimateOut]
    history: list[HistoryOut]
    payment: PaymentOut | None
