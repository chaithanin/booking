-- ผูกบัญชีเอเจนซี่กับ Agency.code ของ Agency Care (nullable — บัญชีเดิมทั้งหมดไม่ถูกแตะ)
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "agencyCode" TEXT;

-- CreateIndex
CREATE INDEX "User_agencyCode_idx" ON "User"("agencyCode");
