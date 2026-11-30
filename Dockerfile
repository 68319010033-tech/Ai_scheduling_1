# Multi-stage Dockerfile (Same-origin: Node.js Express + Python OR-Tools CP-SAT + Frontend static)
FROM node:20-bookworm-slim AS frontend-build
WORKDIR /app
COPY . .
# ถ้ามี frontend/package.json ให้ build อัตโนมัติ (ถ้ายังไม่มีโฟลเดอร์ frontend ให้สร้าง dist ว่างไว้)
RUN if [ -f frontend/package.json ]; then \
      cd frontend && npm ci && npm run build; \
    else \
      mkdir -p frontend/dist; \
    fi

FROM node:20-bookworm-slim
WORKDIR /app/backend

# ติดตั้ง Python 3 + pip + OR-Tools
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip \
    && rm -rf /var/lib/apt/lists/*

COPY backend/worker/requirements.txt ./worker/requirements.txt
RUN pip3 install --no-cache-dir --break-system-packages -r ./worker/requirements.txt

# ติดตั้ง dependencies ของ backend (production เท่านั้น)
COPY backend/package*.json ./
RUN npm ci --omit=dev

# คัดลอกโค้ด backend และ frontend/dist ที่ build แล้ว
COPY backend/ ./
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

ENV NODE_ENV=production \
    PYTHON_BIN=python3 \
    PORT=3000

EXPOSE 3000
CMD ["node", "src/server.js"]
