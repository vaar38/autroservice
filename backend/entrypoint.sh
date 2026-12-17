#!/bin/sh
set -eu

python -m alembic upgrade head
if [ "${SEED_DEMO:-false}" = "true" ]; then
    python -m app.seed --showcase
fi
exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
