"""Run the browser test API in a temporary PostgreSQL schema."""
from pathlib import Path
import os
import re
import sys
from uuid import uuid4

from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

backend = Path(__file__).resolve().parents[2] / 'backend'
sys.path.insert(0, str(backend))
settings = dotenv_values(backend / '.env')
database_url = os.environ.get('TEST_DATABASE_URL') or settings.get('TEST_DATABASE_URL')
database_url = database_url or os.environ.get('DATABASE_URL') or settings.get('DATABASE_URL')
if not database_url:
    raise RuntimeError('Configure backend/.env before running UI tests')

schema = 'autoservice_ui_test_' + uuid4().hex
assert re.fullmatch(r'autoservice_ui_test_[a-f0-9]{32}', schema)
control = create_engine(database_url)
with control.begin() as connection:
    connection.execute(text(f'CREATE SCHEMA "{schema}"'))
manifest = Path(__file__).resolve().parents[1] / '.ui-test-schema.json'
manifest.write_text(schema, encoding='utf-8')

url = make_url(database_url)
query = dict(url.query)
query['options'] = '-csearch_path=' + schema
os.environ['DATABASE_URL'] = url.set(query=query).render_as_string(hide_password=False)
os.environ['SECRET_KEY'] = settings.get('SECRET_KEY') or os.environ.get('SECRET_KEY', '')
os.environ['UPLOAD_DIR'] = str(Path(__file__).resolve().parents[1] / 'test-results' / 'uploads')

try:
    from alembic import command
    from alembic.config import Config
    from app.db import engine, SessionLocal
    from app.seed import demo
    import uvicorn

    command.upgrade(Config(str(backend / 'alembic.ini')), 'head')
    with SessionLocal() as db:
        demo(db)
        db.commit()
    uvicorn.run('app.main:app', host='127.0.0.1', port=8002, log_level='warning')
finally:
    if 'engine' in locals():
        engine.dispose()
    with control.begin() as connection:
        connection.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
    control.dispose()
