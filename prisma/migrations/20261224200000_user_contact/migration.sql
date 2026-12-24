-- ข้อมูลติดต่อของผู้ใช้ (ไม่บังคับ): ชื่อเอเจนซี่ / เบอร์โทร / อีเมล
ALTER TABLE "User" ADD COLUMN "agencyName" TEXT;
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "User" ADD COLUMN "email" TEXT;
