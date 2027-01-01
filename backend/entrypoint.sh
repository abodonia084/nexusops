#!/bin/sh
set -e
echo "==> Running Alembic migrations..."
alembic upgrade head
echo "==> Seeding default users (idempotent)..."
python scripts/seed_users.py
echo "==> Starting FastAPI server..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
