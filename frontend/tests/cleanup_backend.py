from pathlib import Path
import os
import re

from dotenv import dotenv_values
from sqlalchemy import create_engine, text

frontend = Path(__file__).resolve().parents[1]
manifest = frontend / '.ui-test-schema.json'
if manifest.exists():
    schema = manifest.read_text(encoding='utf-8').strip()
    assert re.fullmatch(r'autoservice_ui_test_[a-f0-9]{32}', schema)
    settings = dotenv_values(frontend.parent / 'backend/.env')
    url = os.environ.get('TEST_DATABASE_URL') or settings.get('TEST_DATABASE_URL')
    url = url or os.environ.get('DATABASE_URL') or settings.get('DATABASE_URL')
    engine = create_engine(url)
    with engine.begin() as connection:
        connection.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
    engine.dispose()
    manifest.unlink()
    print('Removed temporary UI test schema.')
