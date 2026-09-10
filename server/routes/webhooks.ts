import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { requireAdmin, type AuthedRequest } from "../auth";
import { buildBookingEvent, deliverPending, enqueueBookingEvent, maskUrl, scheduleDelivery, webhookConfig, webhooksEnabled, WEBHOOK_SOURCE, type BookingEvent } from "../lib/webhooks";

export const webhooksRouter = Router();

/** สถานะการเชื่อมต่อ + จำนวนคิวแยกตามสถานะ */
webhooksRouter.get("/api/admin/webhooks/status", requireAdmin, async (_req, res) => {
  const groups = await prisma.webhookDelivery.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<string, number> = { pending: 0, sent: 0, failed: 0 };
  for (const g of groups) counts[g.status] = g._count._all;
  const last = await prisma.webhookDelivery.findFirst({ where: { status: "sent" }, orderBy: { sentAt: "desc" }, select: { sentAt: true, eventType: true } });
  const nextDue = await prisma.webhookDelivery.findFirst({ where: { status: "pending" }, orderBy: { nextAttemptAt: "asc" }, select: { nextAttemptAt: true } });
  res.json({ enabled: webhooksEnabled(), url: maskUrl(webhookConfig().url) || null, counts, lastSentAt: last?.sentAt ?? null, nextAttemptAt: nextDue?.nextAttemptAt ?? null });
});

webhooksRouter.get("/api/admin/webhooks/deliveries", requireAdmin, async (req, res) => {
  const status = String(req.query.status ?? "");
  const limit = Math.min(Number(req.query.limit || 50), 500);
  const rows = await prisma.webhookDelivery.findMany({
    where: status ? { status } : undefined,
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, eventId: true, eventType: true, status: true, attempts: true, lastStatus: true, lastError: true, nextAttemptAt: true, sentAt: true, createdAt: true, payload: true },
  });
  res.json({ status: "success", data: rows });
});

/** ส่งซ้ำ 1 แถว (failed หรือ pending ที่ยังไม่ถึงกำหนด) */
webhooksRouter.post("/api/admin/webhooks/deliveries/:id/retry", requireAdmin, async (req, res) => {
  const row = await prisma.webhookDelivery.findUnique({ where: { id: String(req.params.id) } });
  if (!row) return res.status(404).json({ error: "Delivery not found" });
  await prisma.webhookDelivery.update({ where: { id: row.id }, data: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lastError: null } });
  const result = await deliverPending();
  res.json({ status: "success", ...result });
});

/** ส่งซ้ำทันทีทุกแถวที่ failed และแถว pending ที่กำลังรอ backoff (ใช้หลังแก้ปลายทางเสร็จ ไม่ต้องรอรอบ retry) */
webhooksRouter.post("/api/admin/webhooks/retry-failed", requireAdmin, async (_req, res) => {
  const updated = await prisma.webhookDelivery.updateMany({
    where: { status: { in: ["failed", "pending"] } },
    data: { status: "pending", attempts: 0, nextAttemptAt: new Date(), lastError: null },
  });
  const result = await deliverPending(200);
  res.json({ status: "success", requeued: updated.count, ...result });
});

/** ส่ง event ทดสอบ (booking.ping) เพื่อตรวจว่า URL/secret ถูกต้อง */
webhooksRouter.post("/api/admin/webhooks/test", requireAdmin, async (req: AuthedRequest, res) => {
  if (!webhooksEnabled()) return res.status(400).json({ error: "Set AGENCY_CARE_WEBHOOK_URL and AGENCY_CARE_WEBHOOK_SECRET first" });
  const event: BookingEvent = {
    id: randomUUID(), type: "booking.ping", version: 1, source: WEBHOOK_SOURCE, occurredAt: new Date().toISOString(), reason: "test",
    project: "", room: { code: "", building: "", floor: "", type: "", size: "", sizeValue: 0 }, fromStatus: "", toStatus: "", quota: "", price: 0, bookingRef: "", agency: "", sale: "",
    byUser: req.user ? { id: req.user.uid, name: req.user.name, isAgency: req.user.isAgency } : null,
  };
  await enqueueBookingEvent(prisma, event);
  const result = await deliverPending();
  const row = await prisma.webhookDelivery.findUnique({ where: { eventId: event.id }, select: { status: true, lastStatus: true, lastError: true } });
  res.json({ status: row?.status === "sent" ? "success" : "error", eventId: event.id, delivery: row, ...result });
});

/**
 * Replay ประวัติจาก BookingLog เป็น event (ใช้ส่งย้อนหลังครั้งแรก หรือหลังเปลี่ยนปลายทาง)
 * body: { since?: ISO date, project?: string, limit?: number (สูงสุด 1000) }
 * eventId = "log:<bookingLog.id>" → ปลายทางกันซ้ำได้แม้ replay หลายรอบ
 */
webhooksRouter.post("/api/admin/webhooks/replay", requireAdmin, async (req, res) => {
  if (!webhooksEnabled()) return res.status(400).json({ error: "Webhook not configured" });
  const since = req.body?.since ? new Date(String(req.body.since)) : null;
  const project = req.body?.project ? String(req.body.project) : null;
  const limit = Math.min(Number(req.body?.limit || 500), 1000);
  const where: Prisma.BookingLogWhereInput = {
    ...(since && !isNaN(since.getTime()) ? { createdAt: { gte: since } } : {}),
    ...(project ? { project: { equals: project, mode: "insensitive" } } : {}),
  };
  const logs = await prisma.bookingLog.findMany({ where, orderBy: { createdAt: "asc" }, take: limit, include: { roomRef: true } });
  const existing = new Set((await prisma.webhookDelivery.findMany({ where: { eventId: { in: logs.map((l) => `log:${l.id}`) } }, select: { eventId: true } })).map((r) => r.eventId));
  let queued = 0;
  for (const log of logs) {
    const eventId = `log:${log.id}`;
    if (existing.has(eventId)) continue;
    const payload = (log.payload ?? {}) as Record<string, unknown>;
    const event = buildBookingEvent({
      id: eventId,
      room: log.roomRef,
      fromStatus: log.fromStatus,
      toStatus: log.toStatus,
      reason: "replay",
      occurredAt: log.createdAt,
      byUser: log.byUser ? { uid: log.byUser, name: log.byUser, isAgency: false } : null,
    });
    // ค่า ณ เวลาที่จอง (ถ้ามีใน payload) สำคัญกว่าค่าปัจจุบันของห้อง
    if (typeof payload.Agency === "string") event.agency = payload.Agency.trim();
    if (typeof payload.Sale === "string") event.sale = payload.Sale.trim();
    if (typeof payload.Quota === "string") event.quota = payload.Quota.toUpperCase();
    if (typeof payload.BookingID === "string") event.bookingRef = payload.BookingID;
    await enqueueBookingEvent(prisma, event);
    queued++;
  }
  scheduleDelivery();
  res.json({ status: "success", scanned: logs.length, queued, skippedExisting: logs.length - queued });
});
