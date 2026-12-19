import { timingSafeEqual } from "node:crypto";
import {
  MAX_DISCOUNT,
  approvedDiscountOf,
  quotaCode,
  requestedDiscountOf,
  sameCustomerName,
  usedQuotationNoOf,
} from "../../src/lib/quotation";
import { signPayload } from "./webhooks";

/**
 * กติกาคำขอส่วนลดของเอเจนซี่ (BK-06, BK-07) และผลอนุมัติที่ Agency Care ส่งกลับมา
 * ฟังก์ชันในไฟล์นี้ไม่แตะฐานข้อมูล — route เป็นคนอ่าน/เขียน แล้วใช้ตัวนี้ตัดสิน เพื่อให้ทดสอบได้ตรง ๆ
 */

export type RequestRow = { id: string; status: string; data: unknown };
type Data = Record<string, unknown>;
const dataOf = (row: RequestRow): Data => (row.data && typeof row.data === "object" ? (row.data as Data) : {});

/** ช่องที่ระบบเป็นคนเขียนเท่านั้น — ตัดทิ้งจาก body ตอนสร้างคำขอ กันเอเจนซี่ปลอมผลอนุมัติมาเอง */
export const SERVER_OWNED_REQUEST_FIELDS = [
  "status", "approvedDiscount", "usedQuotationNo", "usedAt", "decisionEventId", "decidedBy", "decidedAt",
  "decisionSource", "decisionReason", "rejectReason", "auditLog", "createdById",
] as const;

export function sanitizeNewRequest(body: Data): Data {
  const out: Data = { ...body };
  for (const k of SERVER_OWNED_REQUEST_FIELDS) delete out[k];
  return out;
}

/** เจ้าของคำขอ — ใช้ createdById (ตั้งจาก token) ก่อน คำขอรุ่นเก่าที่ไม่มีช่องนี้เทียบจากชื่อผู้สร้าง */
export function isRequestOwner(row: RequestRow, user: { uid: string; name: string }): boolean {
  const d = dataOf(row);
  if (typeof d.createdById === "string" && d.createdById) return d.createdById === user.uid;
  return d.createdBy === user.name || d.createdBy === user.uid;
}

export type IssueError = { status: number; code: string; error: string };

/**
 * เอเจนซี่ออกใบเสนอราคาที่มีส่วนลดได้เฉพาะเมื่อ (BK-07):
 * คำขอเป็นของตัวเอง · อนุมัติ/ปรับตัวเลขแล้ว · ยังไม่เคยใช้ออกใบ · ส่วนลดตรงกับที่อนุมัติ
 * · โครงการ/ห้อง/โควตา/ชื่อลูกค้าตรงกับคำขอ (ส่วนลดอนุมัติให้ลูกค้าและห้องนั้นเท่านั้น)
 */
export function checkApprovedDiscountUse(input: {
  request: RequestRow | null;
  user: { uid: string; name: string };
  discount: number;
  project: string;
  unit: string;
  quota: string;
  customerName: string;
}): IssueError | null {
  const { request } = input;
  if (!request || !isRequestOwner(request, input.user)) {
    return { status: 404, code: "DISCOUNT_REQUEST_NOT_FOUND", error: "ไม่พบคำขอส่วนลดนี้" };
  }
  const d = dataOf(request);
  if (request.status !== "approved" && request.status !== "adjusted") {
    return { status: 409, code: "DISCOUNT_NOT_APPROVED", error: "คำขอส่วนลดนี้ยังไม่ได้รับอนุมัติ" };
  }
  const used = usedQuotationNoOf(d);
  if (used) return { status: 409, code: "DISCOUNT_REQUEST_ALREADY_USED", error: `คำขอส่วนลดนี้ใช้ออกใบเสนอราคา ${used} ไปแล้ว` };
  const approved = approvedDiscountOf(request.status, d);
  if (approved <= 0 || input.discount !== approved) {
    return { status: 403, code: "DISCOUNT_MISMATCH", error: "ส่วนลดในใบเสนอราคาต้องเท่ากับส่วนลดที่อนุมัติ" };
  }
  const pdf = (d.pdfData && typeof d.pdfData === "object" ? d.pdfData : {}) as Data;
  const reqProject = String(d.project ?? pdf.Project ?? "").trim();
  const reqUnit = String(d.room ?? pdf.Unit ?? "").trim();
  const reqQuota = quotaCode(String(d.quota ?? pdf.Quota ?? ""));
  const reqCustomer = String(d.customerName ?? pdf.ContactName ?? "");
  const mismatch =
    reqProject !== input.project.trim() ||
    reqUnit !== input.unit.trim() ||
    (reqQuota !== "" && reqQuota !== quotaCode(input.quota)) ||
    (reqCustomer.trim() !== "" && !sameCustomerName(reqCustomer, input.customerName));
  if (mismatch) {
    return { status: 403, code: "DISCOUNT_REQUEST_MISMATCH", error: "โครงการ ห้อง โควตา หรือชื่อลูกค้าไม่ตรงกับคำขอส่วนลดที่อนุมัติ" };
  }
  return null;
}

/** ข้อมูลคำขอหลังออกใบเสนอราคาแล้ว — ผูกเลขใบไว้ ใช้ซ้ำไม่ได้ */
export function markRequestUsed(row: RequestRow, quotationNo: string, by: { uid: string; name: string }, at = new Date()): Data {
  const d = dataOf(row);
  const auditLog = Array.isArray(d.auditLog) ? (d.auditLog as unknown[]) : [];
  return {
    ...d,
    usedQuotationNo: quotationNo,
    usedAt: at.toISOString(),
    auditLog: [...auditLog, { status: "issued", timestamp: at.toISOString(), user: by.name, userId: by.uid, quotationNo }],
  };
}

// ---------- การตัดสินคำขอ (หน้าอนุมัติใน Booking และ Agency Care) ----------

export type Decision = "approved" | "rejected" | "adjusted";
export const DECISIONS: readonly Decision[] = ["approved", "rejected", "adjusted"];

/** ส่วนลดที่จะบันทึกเป็น approvedDiscount ตามผลตัดสิน หรือข้อความผิดพลาดถ้าตัวเลขใช้ไม่ได้ */
export function resolveApprovedDiscount(
  decision: Decision | "pending",
  current: Data,
  approvedDiscount: unknown,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const given = approvedDiscount === undefined || approvedDiscount === null || approvedDiscount === "" ? null : Number(approvedDiscount);
  const valid = (n: number) => Number.isInteger(n) && n > 0 && n <= MAX_DISCOUNT;
  if (decision === "adjusted") {
    if (given === null || !valid(given)) return { ok: false, error: `adjusted ต้องมี approvedDiscount เป็นจำนวนเต็ม 1..${MAX_DISCOUNT}` };
    return { ok: true, value: given };
  }
  if (decision === "approved") {
    const requested = requestedDiscountOf(current);
    // อนุมัติ = ตามที่ขอ ถ้าส่งตัวเลขอื่นมาด้วยให้ใช้ adjusted แทน (กันความกำกวมว่าตัวเลขไหนคือที่อนุมัติ)
    if (given !== null && given !== requested) return { ok: false, error: "approved ต้องเท่ากับส่วนลดที่ขอ ถ้าเปลี่ยนตัวเลขให้ใช้ adjusted" };
    return { ok: true, value: requested > 0 ? requested : null };
  }
  return { ok: true, value: null };
}

/** ข้อมูลคำขอหลังตัดสิน + บรรทัด auditLog (ใช้ทั้งหน้าอนุมัติใน Booking และ endpoint จาก Agency Care) */
export function applyDecision(
  current: Data,
  input: {
    status: Decision | "pending";
    approvedDiscount: number | null;
    reason?: string;
    by: { id: string; name: string };
    at: Date;
    source: "booking" | "agency-care";
    eventId?: string;
  },
): Data {
  const auditLog = Array.isArray(current.auditLog) ? (current.auditLog as unknown[]) : [];
  const entry = {
    status: input.status,
    timestamp: input.at.toISOString(),
    user: input.by.name,
    userId: input.by.id,
    source: input.source,
    ...(input.approvedDiscount !== null ? { approvedDiscount: input.approvedDiscount } : {}),
    ...(input.reason ? { reason: input.reason } : {}),
    ...(input.eventId ? { eventId: input.eventId } : {}),
  };
  const next: Data = {
    ...current,
    status: input.status,
    approvedDiscount: input.approvedDiscount,
    decidedBy: input.status === "pending" ? null : input.by,
    decidedAt: input.status === "pending" ? null : input.at.toISOString(),
    decisionSource: input.status === "pending" ? null : input.source,
    decisionReason: input.reason ?? null,
    auditLog: [...auditLog, entry],
  };
  // หน้าจอเดิมอ่านเหตุผลที่ไม่อนุมัติจาก rejectReason
  if (input.status === "rejected" && input.reason) next.rejectReason = input.reason;
  if (input.eventId) next.decisionEventId = input.eventId;
  return next;
}

// ---------- endpoint รับผลอนุมัติจาก Agency Care ----------

export const DECISION_TOLERANCE_SEC = 300;

export type DiscountDecisionBody = {
  id: string;
  requestId: string;
  decision: Decision;
  approvedDiscount?: number;
  reason?: string;
  decidedBy: { id: string; name: string };
  decidedAt: string;
};

/** ตรวจ body ที่ Agency Care ส่งมา — คืนค่าที่ใช้ได้ หรือข้อความผิดพลาด (ตอบ 400) */
export function parseDecisionBody(raw: unknown): { ok: true; value: DiscountDecisionBody } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "body must be a JSON object" };
  const b = raw as Data;
  const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() !== "" && v.length <= max ? v.trim() : null);
  const id = str(b.id, 200);
  if (!id) return { ok: false, error: "id is required" };
  const requestId = str(b.requestId, 200);
  if (!requestId) return { ok: false, error: "requestId is required" };
  if (typeof b.decision !== "string" || !(DECISIONS as readonly string[]).includes(b.decision)) {
    return { ok: false, error: "decision must be approved, rejected or adjusted" };
  }
  if (b.approvedDiscount !== undefined && b.approvedDiscount !== null && typeof b.approvedDiscount !== "number") {
    return { ok: false, error: "approvedDiscount must be a number" };
  }
  if (b.reason !== undefined && b.reason !== null && (typeof b.reason !== "string" || b.reason.length > 1000)) {
    return { ok: false, error: "reason must be a string (max 1000 chars)" };
  }
  const by = b.decidedBy as Data | undefined;
  const byId = by && typeof by === "object" ? str(by.id, 200) : null;
  const byName = by && typeof by === "object" ? str(by.name, 200) : null;
  if (!byId || !byName) return { ok: false, error: "decidedBy.id and decidedBy.name are required" };
  let decidedAt = new Date().toISOString();
  if (b.decidedAt !== undefined && b.decidedAt !== null) {
    const t = typeof b.decidedAt === "string" ? Date.parse(b.decidedAt) : NaN;
    if (!Number.isFinite(t)) return { ok: false, error: "decidedAt must be an ISO date" };
    decidedAt = new Date(t).toISOString();
  }
  return {
    ok: true,
    value: {
      id,
      requestId,
      decision: b.decision as Decision,
      ...(typeof b.approvedDiscount === "number" ? { approvedDiscount: b.approvedDiscount } : {}),
      ...(typeof b.reason === "string" && b.reason.trim() ? { reason: b.reason.trim() } : {}),
      decidedBy: { id: byId, name: byName },
      decidedAt,
    },
  };
}

/**
 * ตรวจลายเซ็นของ Agency Care — แบบเดียวกับที่ Booking เซ็นขาออก:
 * X-AgencyCare-Signature = v1=<hex HMAC-SHA256(secret, "<X-AgencyCare-Timestamp>.<raw body>")>
 * timestamp เป็นวินาที unix ต้องห่างจากเวลาปัจจุบันไม่เกิน ±5 นาที (กัน replay)
 */
export function verifyAgencyCareSignature(input: {
  secret: string;
  timestamp: string | undefined;
  signature: string | undefined;
  rawBody: string;
  nowMs?: number;
}): { ok: true } | { ok: false; error: string } {
  const ts = String(input.timestamp ?? "").trim();
  const sig = String(input.signature ?? "").trim();
  if (!ts || !sig) return { ok: false, error: "missing signature headers" };
  if (!/^\d{1,12}$/.test(ts)) return { ok: false, error: "invalid timestamp" };
  const now = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (Math.abs(now - Number(ts)) > DECISION_TOLERANCE_SEC) return { ok: false, error: "timestamp outside tolerance" };
  const expected = Buffer.from(signPayload(input.secret, ts, input.rawBody));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { ok: false, error: "invalid signature" };
  return { ok: true };
}

/**
 * ผลของการรับ event ซ้ำ/ชน (idempotency):
 * - id นี้เคยใช้กับคำขอนี้แล้ว → duplicate (ตอบ 200 เหมือนครั้งแรก ไม่เขียนซ้ำ)
 * - id นี้เคยใช้กับคำขออื่น → conflict
 * - คำขอไม่อยู่ในสถานะ pending แล้ว → conflict (ตัดสินไปแล้วทางอื่น)
 */
export function classifyDecision(row: RequestRow, eventId: string): "apply" | "duplicate" | "conflict" {
  const d = dataOf(row);
  if (d.decisionEventId === eventId) return "duplicate";
  if (row.status !== "pending") return "conflict";
  return "apply";
}
