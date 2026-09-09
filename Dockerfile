# syntax=docker/dockerfile:1
# Image สำหรับ Cloud Run: build Next.js แบบ standalone + Prisma CLI สำหรับรัน migration/seed

FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- ติดตั้ง dependencies ----
FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# ---- build ----
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ---- Prisma CLI สำหรับ migrate/seed ใน Cloud Run Job (แยกจากโค้ดแอปเพื่อให้ image เล็ก) ----
FROM base AS prisma-cli
RUN npm init -y >/dev/null && npm install --no-audit --no-fund prisma@6.19.3

# ---- runtime ----
FROM base AS runner
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0
RUN groupadd --system app && useradd --system --gid app --create-home app

COPY --from=builder --chown=app:app /app/.next/standalone ./
COPY --from=builder --chown=app:app /app/.next/static ./.next/static
COPY --from=builder --chown=app:app /app/public ./public
COPY --from=builder --chown=app:app /app/prisma ./prisma
COPY --from=prisma-cli --chown=app:app /app/node_modules /opt/prisma-cli/node_modules
COPY --chown=app:app docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

USER app
EXPOSE 8080
ENTRYPOINT ["entrypoint.sh"]
CMD ["web"]
