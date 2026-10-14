-- แบบห้องแต่ละไทป์ ("ROOM LAYOUT PLAN") เก็บรายชั้น
-- เดิมเก็บได้แค่รายตึกใน Building.planUrl แต่ทุกตึกแต่ละชั้นใช้คนละแผ่น
-- AlterTable
ALTER TABLE "Floor" ADD COLUMN     "layoutUrl" TEXT NOT NULL DEFAULT '';
