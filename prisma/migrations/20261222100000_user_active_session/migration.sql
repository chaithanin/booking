-- รหัสเซสชันปัจจุบัน สำหรับ "ล็อกอินได้ทีละเครื่อง" (nullable — บัญชีเดิมทั้งหมดไม่ถูกแตะ และไม่มีผลจนกว่าผู้ดูแลจะเปิดธงรายบัญชี)
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "activeSessionId" TEXT;
