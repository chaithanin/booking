# syntax=docker/dockerfile:1
# Image สำหรับ Cloud Run: Vite frontend + Express API (Prisma/PostgreSQL)

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- dependencies (รวม devDependencies สำหรับ build) ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build frontend (Vite) + backend bundle (esbuild) ----
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- production node_modules ----
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev

# ---- Prisma CLI สำหรับ migrate ใน Cloud Run Job ----
FROM base AS prisma-cli
RUN npm init -y >/dev/null && npm install --no-audit --no-fund prisma@6.19.3

# ---- runtime ----
FROM base AS runner
ENV NODE_ENV=production \
    PORT=8080
RUN groupadd --system app && useradd --system --gid app --create-home app

COPY --from=prod-deps --chown=app:app /app/node_modules ./node_modules
COPY --from=builder --chown=app:app /app/dist ./dist
COPY --from=builder --chown=app:app /app/prisma ./prisma
COPY --from=builder --chown=app:app /app/package.json ./package.json
# สคริปต์งานเสริม (เช่น scripts/sync-agency-care.mjs รันเป็น Cloud Run Job ด้วย image เดียวกัน)
COPY --from=builder --chown=app:app /app/scripts ./scripts
COPY --from=prisma-cli --chown=app:app /app/node_modules /opt/prisma-cli/node_modules
COPY --chown=app:app docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

USER app
EXPOSE 8080
ENTRYPOINT ["entrypoint.sh"]
CMD ["web"]
