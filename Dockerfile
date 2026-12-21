# Single Render Web Service: FastAPI serves the API (/api) and the built React app (/).

# 1. Build the frontend
FROM node:22-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The app bundles the dated AESAN snapshot (src/lib/alerts.ts imports ../../../data/aesan/alerts_snapshot.json,
# i.e. /app/data/...) so the Alertas page is never empty. Only that file is needed here.
COPY data/aesan/alerts_snapshot.json /app/data/aesan/alerts_snapshot.json
RUN npm run build

# 2. Python runtime with Tesseract (English + Spanish) for label OCR
FROM python:3.11-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-spa libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt
COPY backend/ backend/
COPY data/ data/
COPY eval/ eval/
COPY --from=frontend /app/frontend/dist frontend/dist
ENV PYTHONUNBUFFERED=1 PAIBS_DB_PATH=/app/data/paibs.sqlite3
# Render sets $PORT; default to 8000 locally. `exec` makes uvicorn PID 1 so it receives
# Render's SIGTERM on redeploy and shuts down gracefully.
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips='*'"]
