import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import URL

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

DATABASE_URL = os.environ.get("DATABASE_URL", "")
if not DATABASE_URL and os.environ.get("DB_HOST"):
    DATABASE_URL = URL.create(
        "postgresql+psycopg",
        username=os.environ.get("DB_USER", "autoservice"),
        password=os.environ.get("DB_PASSWORD", ""),
        host=os.environ["DB_HOST"],
        port=int(os.environ.get("DB_PORT", "5432")),
        database=os.environ.get("DB_NAME", "autoservice"),
    ).render_as_string(hide_password=False)

SECRET_KEY = os.environ.get("SECRET_KEY", "")
if not DATABASE_URL.startswith("postgresql+psycopg://"):
    raise RuntimeError("Укажите DATABASE_URL для PostgreSQL в backend/.env")
if len(SECRET_KEY) < 32 or SECRET_KEY.startswith("replace_"):
    raise RuntimeError("Задайте случайный SECRET_KEY длиной от 32 символов в backend/.env")

ACCESS_TOKEN_MINUTES = int(os.environ.get("ACCESS_TOKEN_MINUTES", "30"))
if not 1 <= ACCESS_TOKEN_MINUTES <= 1440:
    raise RuntimeError("ACCESS_TOKEN_MINUTES должен быть от 1 до 1440")
CORS_ORIGINS = [s.strip() for s in os.environ.get("CORS_ORIGINS", "").split(",") if s.strip()]
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "uploads"))
if not UPLOAD_DIR.is_absolute():
    UPLOAD_DIR = BACKEND_DIR / UPLOAD_DIR
