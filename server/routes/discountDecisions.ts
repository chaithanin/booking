import { Router, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { RateLimiter, clientIp } from "../lib/rateLimit";
import { webhookConfig } from "../lib/webhooks";
import { approvedDiscountOf } from "../../src/lib/quotation";
import {
  applyDecision,
  classifyDecision,
  parseDecisionBody,
  resolveApprovedDiscount,
  verifyAgencyCareSignature,
} from "../lib/discountRequests";

/**
 * ผลอนุมัติส่วนลดจาก Agency Care → Booking (AC-03 / BK-07)
 *
 * POST /api/integrations/agency-care/discount-decisions
 * - ยืนยันตัวด้วย secret ชุดเดียวกับ webhook ขาออก (AGENCY_CARE_WEBHOOK_SECRET) และลายเซ็นแบบเดียวกัน
 *   headers: X-AgencyCare-Event-Id, X-AgencyCare-Timestamp (วินาที ±5 นาที), X-AgencyCare-Signature (v1=<hex>)
 * - idempotent ด้วย id: ส่ง id เดิมซ้ำได้ ตอบ 200 เหมือนเดิมโดยไม่เขียนซ้ำ
 * - 404 ไม่รู้จัก requestId · 409 คำขอไม่ใช่ pending แล้ว · 503 ยังไม่ได้ตั้ง secret
 * - ต้องอ่าน raw body เพื่อตรวจลายเซ็น — server/index.ts ใช้ express.raw กับ path นี้แทน express.json
 */
// ใช้ใน server/index.ts เพื่อเลือก express.raw — ต้องตรงกับ path ของ route ด้านล่าง (เขียนตรง ๆ ให้ authorization.test อ่านเจอ)
export const AGENCY_CARE_DECISIONS_PATH = "/api/integrations/agency-care/discount-decisions";

export const discountDecisionsRouter = Router();

// ลายเซ็นผิดซ้ำ ๆ จาก IP เดียว = เดา secret → ชะลอ (ตัวนับแยกต่อ instance)
const badSignatureLimiter = new RateLimiter({ max: 20, windowMs: 60_000, message: "Too many invalid requests" });

/** ตอบกลับแค่ผลของคำขอ ไม่ส่งข้อมูลลูกค้า/ใบเสนอราคาออกไป */
const summary = (r: { id: string; status: string; data: unknown }) => ({
  requestId: r.id,
  status: r.status,
  approvedDiscount: approvedDiscountOf(r.status, (r.data ?? {}) as Record<string, unknown>),
});

const header = (req: Request, name: string) => {
  const v = req.headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};

discountDecisionsRouter.post("/api/integrations/agency-care/discount-decisions", badSignatureLimiter.guard(clientIp), async (req: Request, res: Response) => {
  const secret = webhookConfig().secret;
  if (!secret) return res.status(503).json({ error: "Agency Care integration is not configured" });

  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : typeof req.body === "string" ? req.body : "";
  const sig = verifyAgencyCareSignature({
    secret,
    timestamp: header(req, "X-AgencyCare-Timestamp"),
    signature: header(req, "X-AgencyCare-Signature"),
    rawBody,
  });
  if ("error" in sig) {
    badSignatureLimiter.hit(clientIp(req));
    console.warn(JSON.stringify({ severity: "WARNING", message: "agency-care decision rejected", reason: sig.error, remoteIp: clientIp(req) }));
    return res.status(401).json({ error: sig.error });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return res.status(400).json({ error: "body must be JSON" });
  }
  const parsed = parseDecisionBody(json);
  if ("error" in parsed) return res.status(400).json({ error: parsed.error });
  const d = parsed.value;
  const headerId = String(header(req, "X-AgencyCare-Event-Id") ?? "").trim();
  if (headerId !== d.id) return res.status(400).json({ error: "X-AgencyCare-Event-Id must match body.id" });

  // id นี้เคยประมวลผลแล้ว (อาจเป็นของคำขออื่น) → ไม่เขียนซ้ำ
  const seen = await prisma.quotationRequest.findFirst({ where: { data: { path: ["decisionEventId"], equals: d.id } } });
  if (seen) {
    if (seen.id !== d.requestId) return res.status(409).json({ error: "event id already used for another request", code: "EVENT_ID_REUSED" });
    return res.json({ ok: true, duplicate: true, ...summary(seen) });
  }

  const row = await prisma.quotationRequest.findUnique({ where: { id: d.requestId } });
  if (!row) return res.status(404).json({ error: "Unknown requestId", code: "REQUEST_NOT_FOUND" });
  const kind = classifyDecision(row, d.id);
  if (kind === "duplicate") return res.json({ ok: true, duplicate: true, ...summary(row) });
  if (kind === "conflict") return res.status(409).json({ error: `request is ${row.status}, not pending`, code: "REQUEST_NOT_PENDING", status: row.status });

  const current = (row.data ?? {}) as Record<string, unknown>;
  const resolved = resolveApprovedDiscount(d.decision, current, d.approvedDiscount);
  if ("error" in resolved) return res.status(400).json({ error: resolved.error });

  const data = applyDecision(current, {
    status: d.decision,
    approvedDiscount: resolved.value,
    reason: d.reason,
    by: d.decidedBy,
    at: new Date(d.decidedAt),
    source: "agency-care",
    eventId: d.id,
  });
  // เขียนเฉพาะเมื่อยัง pending และไม่มีใครแก้ระหว่างนี้ (หน้าอนุมัติใน Booking อาจกดพร้อมกัน)
  const updated = await prisma.quotationRequest.updateMany({
    where: { id: row.id, status: "pending", updatedAt: row.updatedAt },
    data: { status: d.decision, data: data as Prisma.InputJsonValue },
  });
  const fresh = await prisma.quotationRequest.findUnique({ where: { id: row.id } });
  if (updated.count !== 1) {
    if (fresh && classifyDecision(fresh, d.id) === "duplicate") return res.json({ ok: true, duplicate: true, ...summary(fresh) });
    return res.status(409).json({ error: "request changed concurrently, not pending", code: "REQUEST_NOT_PENDING", status: fresh?.status ?? null });
  }
  console.log(JSON.stringify({ severity: "NOTICE", message: "discount decision from agency care", requestId: row.id, decision: d.decision, eventId: d.id, by: d.decidedBy.id }));
  res.json({ ok: true, duplicate: false, ...summary(fresh ?? { id: row.id, status: d.decision, data }) });
});
