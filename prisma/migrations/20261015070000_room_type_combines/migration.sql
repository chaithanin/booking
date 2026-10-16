-- แบบห้องที่เกิดจากการรวมห้องติดกัน (เช่น TYPE 007 + TYPE 008) เก็บว่าประกอบจากแบบไหนบ้าง
-- AlterTable
ALTER TABLE "RoomType" ADD COLUMN     "combinesTypes" TEXT NOT NULL DEFAULT '';
