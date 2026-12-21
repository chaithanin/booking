import { Router } from "express";
import { prisma } from "../db";
import { requireAuth, type AuthedRequest } from "../auth";
import { RateLimiter } from "../lib/rateLimit";
import { parseDiscountFromRemark, quotaCode } from "../../src/lib/quotation";
import {
  agencyActor,
  buildAgencyEvent,
  downloadFormat,
  lookupStandardPrice,
  pricelistEventId,
  quotationDownloadedEventId,
  quotationNoCandidates,
  recordAgencyActivity,
  type PricelistDownloadedEvent,
  type QuotationDownloadedEvent,
} from "../lib/agencyActivity";

/**
 * BK-08: หน้าเว็บแจ้งกิจกรรมที่เกิดฝั่ง browser (ดาวน์โหลด/พิมพ์ price list และใบเสนอราคา)
 * ผู้ใช้ที่ไม่ใช่เอเจนซี่ล้วน → 204 ไม่บันทึกอะไร · ทุกกรณีตอบเร็วและไม่ทำให้การดาวน์โหลดของผู้ใช้ล้ม
 */
export const activityRouter = Router();

// กันการยิงรัว ๆ จนคิว webhook บวม (ตัวนับแยกต่อ instance)
const limiter = new RateLimiter({ max: 30, windowMs: 60_000, message: "Too many activity events" });

const limited = (uid: string) => {
  const r = limiter.check(uid);
  if (r.limited) return true;
  limiter.hit(uid);
  return false;
};

activityRouter.post("/api/activity/pricelist-download", requireAuth, async (req: AuthedRequest, res) => {
  const actor = await agencyActor(req.user!.uid);
  if (!actor) return res.status(204).end();
  if (limited(`pl:${actor.uid}`)) return res.status(429).json({ error: "Too many requests" });
  const project = String(req.body?.project ?? "").trim().slice(0, 200);
  const now = new Date();
  await recordAgencyActivity(
    buildAgencyEvent<PricelistDownloadedEvent>("agency.pricelist_downloaded", pricelistEventId(actor.uid, now.getTime()), actor, {
      project,
      format: downloadFormat(req.body?.format),
    }, now),
  );
  res.status(202).json({ status: "accepted" });
});

activityRouter.post("/api/activity/quotation-download", requireAuth, async (req: AuthedRequest, res) => {
  const actor = await agencyActor(req.user!.uid);
  if (!actor) return res.status(204).end();
  if (limited(`quodl:${actor.uid}`)) return res.status(429).json({ error: "Too many requests" });
  const candidates = quotationNoCandidates(String(req.body?.quotationNo ?? "").slice(0, 100));
  if (candidates.length === 0) return res.status(400).json({ error: "quotationNo required" });
  // เฉพาะใบของเอเจนซี่เอง (กติกาเดียวกับรายการใบเสนอราคา) — ไม่บอกว่าใบของคนอื่นมีอยู่
  const q = await prisma.quotation.findFirst({
    where: {
      quotationNo: { in: candidates },
      OR: [{ agencyId: actor.uid }, { createdBy: actor.name }, { createdBy: actor.uid }],
    },
  });
  if (!q) return res.status(404).json({ error: "Quotation not found" });
  const now = new Date();
  const price = await lookupStandardPrice(q.project, q.unit, q.quota).catch(() => 0);
  await recordAgencyActivity(
    buildAgencyEvent<QuotationDownloadedEvent>("agency.quotation_downloaded", quotationDownloadedEventId(q.quotationNo, now.getTime()), actor, {
      quotationNo: q.quotationNo,
      project: q.project,
      room: q.unit,
      quota: quotaCode(q.quota),
      price,
      discount: parseDiscountFromRemark(q.remark),
      customerName: q.contactName,
      format: downloadFormat(req.body?.format),
    }, now),
  );
  res.status(202).json({ status: "accepted" });
});
