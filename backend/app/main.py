from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from app.config import CORS_ORIGINS
from app.db import SessionLocal
from app.routers import auth, catalog, orders, photos, reports, vehicles

app = FastAPI(
    title="Автосервис — API",
    version="1.0.0",
    description="Заявки, заказ-наряды, версии смет, ремонт и склад. Префикс маршрутов: /api.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

for router in (
    auth.router,
    vehicles.router,
    catalog.router,
    orders.router,
    photos.router,
    reports.router,
):
    app.include_router(router, prefix="/api")


@app.exception_handler(IntegrityError)
def integrity_error(request: Request, exc: IntegrityError):
    # Never send SQL, connection strings or internal constraint details to the browser.
    return JSONResponse(
        status_code=409,
        content={
            "detail": (
                "Данные конфликтуют с существующей записью. " "Обновите страницу и проверьте поля"
            ),
        },
    )


@app.exception_handler(OperationalError)
def database_error(request: Request, exc: OperationalError):
    return JSONResponse(
        status_code=503,
        content={
            "detail": "База данных временно недоступна. Повторите запрос",
        },
    )


@app.get("/api/health", tags=["Состояние сервиса"])
def health():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"status": "ok"}
