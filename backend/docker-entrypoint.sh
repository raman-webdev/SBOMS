#!/bin/sh
set -e

echo "Waiting for PostgreSQL…"
i=1
while [ "$i" -le 30 ]; do
  if python - <<'PY'
import os
import psycopg2

url = os.environ["DATABASE_URL"].replace("postgresql+psycopg2", "postgresql")
psycopg2.connect(url, connect_timeout=2).close()
PY
  then
    echo "PostgreSQL is ready."
    break
  fi
  i=$((i + 1))
  sleep 2
done

echo "Applying database migrations…"
alembic upgrade head

echo "Seeding demo data (idempotent)…"
python -m app.seed

exec uvicorn app.main:app --host 0.0.0.0 --port 8000
