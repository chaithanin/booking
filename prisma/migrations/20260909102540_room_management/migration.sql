-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "updatedBy" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "RoomAudit" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "roomCode" TEXT NOT NULL,
    "project" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "oldValue" TEXT NOT NULL DEFAULT '',
    "newValue" TEXT NOT NULL DEFAULT '',
    "userId" TEXT NOT NULL DEFAULT '',
    "userName" TEXT NOT NULL DEFAULT '',
    "ip" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RoomAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RoomAudit_roomId_createdAt_idx" ON "RoomAudit"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "RoomAudit_createdAt_idx" ON "RoomAudit"("createdAt");

-- CreateIndex
CREATE INDEX "Room_room_idx" ON "Room"("room");

-- CreateIndex
CREATE INDEX "Room_quota_idx" ON "Room"("quota");

-- CreateIndex
CREATE INDEX "Room_type_idx" ON "Room"("type");

-- CreateIndex
CREATE INDEX "Room_lastUpdate_idx" ON "Room"("lastUpdate");

-- AddForeignKey
ALTER TABLE "RoomAudit" ADD CONSTRAINT "RoomAudit_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
