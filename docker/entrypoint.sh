#!/bin/sh
# entrypoint สำหรับ image เดียวใช้ได้ 3 โหมด:
#   web      -> รันเว็บเซิร์ฟเวอร์ (ค่าเริ่มต้น)
#   migrate  -> prisma migrate deploy (ใช้ใน Cloud Run Job "booking-migrate")
#   seed     -> migrate แล้ว seed ผู้ใช้เริ่มต้น/ข้อมูลตัวอย่าง (Cloud Run Job "booking-seed")
#   reset    -> ล้างฐานข้อมูลทั้งหมดแล้ว migrate ใหม่ (ใช้เฉพาะตอนตั้งค่าครั้งแรก / ทดสอบ — ข้อมูลหายทั้งหมด)
set -eu

PRISMA="node /opt/prisma-cli/node_modules/prisma/build/index.js"

case "${1:-web}" in
  web)
    exec node dist/server.cjs
    ;;
  migrate)
    exec $PRISMA migrate deploy --schema prisma/schema.prisma
    ;;
  seed)
    $PRISMA migrate deploy --schema prisma/schema.prisma
    exec node prisma/seed.mjs
    ;;
  reset)
    exec $PRISMA migrate reset --force --skip-seed --skip-generate --schema prisma/schema.prisma
    ;;
  *)
    exec "$@"
    ;;
esac
