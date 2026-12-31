-- ระงับบัญชีเอเจนซี่ชั่วคราว (nullable — บัญชีเดิมทั้งหมดยังใช้งานได้ตามเดิม)
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "suspendedAt" TIMESTAMP(3),
ADD COLUMN     "suspendedBy" TEXT,
ADD COLUMN     "suspendReason" TEXT;
