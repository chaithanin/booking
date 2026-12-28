import { Router } from "express";
import { randomUUID } from "node:crypto";
import { prisma } from "../db";
import { requireAuth, type AuthedRequest } from "../auth";
import { RateLimiter } from "../lib/rateLimit";
import { actorOf, recordAudit } from "../lib/auditLog";
import {
  agencyActor,
  buildAgencyEvent,
  salesSupportEventId,
  standardPrice,
  type SalesSupportRequestedEvent,
  type SalesSupportTopic,
} from "../lib/agencyActivity";
import { enqueueBookingEvent, scheduleDelivery, webhooksEnabled } from "../lib/webhooks";
import { canQuoteUnit, quotaCode } from "../../src/lib/quotation";
import { parseSalesSupportBody } from "../../src/lib/salesSupport";

/**
 * "Request sales support" ที่หน้ารายละเอียดห้อง: เอเจนซี่แจ้งว่ามีลูกค้าอยากซื้อห้องนี้ / ต้องการส่วนลดเพิ่ม / อื่น ๆ
 * Booking ไม่เก็บคำขอเอง — ส่ง event `agency.sales_support_requested` ผ่านคิว webhook เดิมไป Agency Care
 * ซึ่งสร้างงานให้เซลส์ที่ดูแลเอเจนซี่และผู้จัดการ แสดงในหน้า Agency Requests แล้วเตือนทุก 5 นาทีจนมีคนรับเรื่อง
 *
 * ต่างจาก activity อื่น ๆ: ถ้าส่งเข้าคิวไม่ได้ต้องบอกผู้ใช้ (ไม่กลืน error) เพราะเอเจนซี่จะคิดว่าเซลส์ได้รับแล้ว
 */
export const salesSupportRouter = Router();

// หนึ่งห้องส่งซ้ำได้ทุก 5 นาที (เซลส์ถูกเตือนทุก 5 นาทีอยู่แล้ว) และรวมทุกห้องไม่เกิน 10 ครั้ง / 10 นาที
const perUnit = new RateLimiter({ max: 1, windowMs: 5 * 60_000, message: "You already sent a request for this unit. Your seller has been notified." });
const perUser = new RateLimiter({ max: 10, windowMs: 10 * 60_000, message: "Too many requests, try again in a few minutes" });

salesSupportRouter.post("/api/sales-support-requests", requireAuth, async (req: AuthedRequest, res) => {
  const actor = await agencyActor(req.user!.uid);
  if (!actor) return res.status(403).json({ error: "Sales support requests are for agency accounts" });

  const parsed = parseSalesSupportBody(req.body);
  if ("error" in parsed) return res.status(400).json({ error: parsed.error });
  const input = parsed.value;

  const u = perUser.check(actor.uid);
  if (u.limited) { res.setHeader("Retry-After", String(u.retryAfterSec)); return res.status(429).json({ error: "Too many requests, try again in a few minutes", retryAfterSec: u.retryAfterSec }); }

  const room = await prisma.room.findFirst({
    where: { project: input.project, room: input.room },
    select: { project: true, building: true, floor: true, room: true, status: true, quota: true, price: true, priceTC: true, priceFQ: true, priceTQ: true },
  });
  if (!room) return res.status(404).json({ error: "Unit not found" });
  if (!canQuoteUnit(room.status)) return res.status(409).json({ error: "This unit is no longer available", code: "UNIT_UNAVAILABLE" });

  if (!webhooksEnabled()) return res.status(503).json({ error: "Sales support is not connected right now. Please contact your seller directly." });

  const key = `${actor.uid}:${room.project}:${room.room}`;
  const dup = perUnit.check(key);
  if (dup.limited) { res.setHeader("Retry-After", String(dup.retryAfterSec)); return res.status(429).json({ error: "You already sent a request for this unit. Your seller has been notified.", retryAfterSec: dup.retryAfterSec }); }

  const quota = input.quota ? quotaCode(input.quota) : "";
  const price = quota ? standardPrice(room, quota) : room.price;
  const requestId = randomUUID();
  const event = buildAgencyEvent<SalesSupportRequestedEvent>("agency.sales_support_requested", salesSupportEventId(requestId), actor, {
    requestId,
    topic: input.topic as SalesSupportTopic,
    project: room.project,
    building: room.building,
    floor: room.floor,
    room: room.room,
    quota,
    price,
    requestedDiscount: input.requestedDiscount,
    customerName: input.customerName,
    message: input.message,
  });

  try {
    const queued = await enqueueBookingEvent(prisma, event);
    if (!queued) return res.status(503).json({ error: "Sales support is not connected right now. Please contact your seller directly." });
  } catch (e) {
    console.error(JSON.stringify({ severity: "ERROR", message: "sales support enqueue failed", requestId, error: (e as Error).message }));
    return res.status(500).json({ error: "Could not send the request. Please try again." });
  }
  perUser.hit(actor.uid);
  perUnit.hit(key);
  scheduleDelivery();
  console.log(JSON.stringify({ severity: "NOTICE", message: "sales support requested", requestId, user: actor.uid, agency: event.agency, project: room.project, room: room.room, topic: input.topic }));
  void recordAudit({
    action: "agency.sales_support_requested", actor: actorOf(req.user), req, targetType: "room", targetId: `${room.project}/${room.room}`,
    summary: `ขอ Sales Support ห้อง ${room.room} (${input.topic})`, meta: { requestId, topic: input.topic, quota, requestedDiscount: input.requestedDiscount },
  });
  res.status(201).json({ status: "success", requestId });
});
