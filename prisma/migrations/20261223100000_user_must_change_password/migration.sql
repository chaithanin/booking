-- บังคับเปลี่ยนรหัสผ่านตอนล็อกอินครั้งแรก (default false — บัญชีเดิมทั้งหมดไม่ถูกแตะ)
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
