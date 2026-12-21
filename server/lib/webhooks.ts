import { createHmac, randomUUID } from "node:crypto";
import type { Prisma, PrismaClient, Room as DbRoom } from "@prisma/client";
import { prisma } from "../db";
import type { AgencyAccountEvent, AgencyActivityEvent } from "./agencyActivity";

/**
 * Outbound webhooks → Agency Care (และระบบอื่นในอนาคต)
 *
 * - ทุกครั้งที่สถานะห้องเปลี่ยน (จอง / ยกเลิก / หมดเวลา / แก้ในหน้า Room Management) ระบบสร้าง event
 *   ลงตาราง WebhookDelivery (คิวถาวรใน DB) แล้วส่งไป AGENCY_CARE_WEBHOOK_URL แบบ POST JSON
 * - ลายเซ็น: header X-Booking-Signature = v1=<HMAC-SHA256(secret, "<timestamp>.<body>")>
 *   ปลายทางตรวจด้วย secret เดียวกัน (AGENCY_CARE_WEBHOOK_SECRET) และกัน replay ด้วย X-Booking-Timestamp
 * - ส่งไม่สำเร็จ → retry ตาม backoff (1, 5, 15, 60, 360 นาที) สูงสุด 10 ครั้ง แล้วขึ้นสถานะ failed (retry มือได้จากหน้า admin)
 * - payload ไม่มีข้อมูลส่วนบุคคลของลูกค้า (ไม่มีชื่อ/เบอร์) — ส่งเฉพาะห้อง ราคา โควตา เอเจนซี่ เซลส์ รหัสจอง
 *   ยกเว้น event กิจกรรมเอเจนซี่ (agency.*, lib/agencyActivity.ts) ที่ส่ง customerName ตาม requirement BK-08 (ไม่มีเบอร์/อีเมล)
 */

export const WEBHOOK_SOURCE = "booking.chaithanin.com";
export const MAX_ATTEMPTS = 10;
const BACKOFF_MINUTES = [1, 5, 15, 60, 360];
const REQUEST_TIMEOUT_MS = 10_000;

export type BookingEventReason = "booking" | "hold_expired" | "admin_edit" | "replay" | "test";

export interface BookingEvent {
  id: string;
  type: "booking.status_changed" | "booking.ping";
  version: 1;
  source: string;
  occurredAt: string;
  reason: BookingEventReason;
  project: string;
  room: { code: string; building: string; floor: string; type: string; size: string; sizeValue: number };
  fromStatus: string;
  toStatus: string;
  quota: string;
  price: number;
  bookingRef: string;
  agency: string;
  sale: string;
  byUser: { id: string; name: string; isAgency: boolean } | null;
}

export const webhookConfig = () => ({
  url: (process.env.AGENCY_CARE_WEBHOOK_URL || "").trim(),
  secret: (process.env.AGENCY_CARE_WEBHOOK_SECRET || "").trim(),
});
export const webhooksEnabled = () => {
  const c = webhookConfig();
  return c.url !== "" && c.secret !== "";
};

/** ราคาที่ใช้กับโควตาที่เลือก (FQ → ราคา FQ, TQ → ราคา TQ, อื่น ๆ → ราคา TC) */
export function priceForQuota(r: Pick<DbRoom, "quota" | "price" | "priceTC" | "priceFQ" | "priceTQ">): number {
  const q = String(r.quota || "").toUpperCase();
  if (q === "FQ") return r.priceFQ || r.price;
  if (q === "TQ") return r.priceTQ || r.price;
  return r.priceTC || r.price;
}

export function buildBookingEvent(input: {
  room: DbRoom;
  /** ค่าห้องก่อนเปลี่ยน — ตอนยกเลิกระบบล้าง agency/sale/quota/bookingId แล้ว จึงต้องใช้ค่าเดิมเพื่อให้ปลายทางรู้ว่ายอดของเอเจนซี่ไหนถูกยกเลิก */
  previous?: DbRoom | null;
  fromStatus: string;
  toStatus: string;
  reason: BookingEventReason;
  byUser?: { uid: string; name: string; isAgency: boolean } | null;
  occurredAt?: Date;
  id?: string;
}): BookingEvent {
  const cur = input.room;
  const prev = input.previous ?? null;
  const pick = (a: string, b: string | undefined) => (String(a || "").trim() ? String(a).trim() : String(b || "").trim());
  const r: DbRoom = prev
    ? { ...cur, agency: pick(cur.agency, prev.agency), sale: pick(cur.sale, prev.sale), quota: pick(cur.quota, prev.quota), bookingId: pick(cur.bookingId, prev.bookingId) }
    : cur;
  return {
    id: input.id ?? randomUUID(),
    type: "booking.status_changed",
    version: 1,
    source: WEBHOOK_SOURCE,
    occurredAt: (input.occurredAt ?? new Date()).toISOString(),
    reason: input.reason,
    project: r.project,
    room: { code: r.room, building: r.building, floor: r.floor, type: r.type, size: r.size, sizeValue: r.sizeValue },
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    quota: String(r.quota || "").toUpperCase(),
    price: priceForQuota(r),
    bookingRef: r.bookingId,
    agency: String(r.agency || "").trim(),
    sale: String(r.sale || "").trim(),
    byUser: input.byUser ? { id: input.byUser.uid, name: input.byUser.name, isAgency: !!input.byUser.isAgency } : null,
  };
}

export function signPayload(secret: string, timestamp: string, body: string): string {
  return `v1=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
}

export function backoffMinutes(attempt: number): number {
  return BACKOFF_MINUTES[Math.min(attempt, BACKOFF_MINUTES.length) - 1] ?? BACKOFF_MINUTES[BACKOFF_MINUTES.length - 1];
}

type Db = PrismaClient | Prisma.TransactionClient;

/** ทุก event ที่ส่งผ่านคิวนี้ (สถานะห้อง + กิจกรรมเอเจนซี่) */
export type OutboundEvent = BookingEvent | AgencyActivityEvent | AgencyAccountEvent;

/** สร้างแถวคิวส่ง (เรียกใน transaction เดียวกับการเปลี่ยนสถานะได้) — ไม่ทำอะไรถ้ายังไม่ตั้งค่า webhook */
export async function enqueueBookingEvent(db: Db, event: OutboundEvent): Promise<boolean> {
  if (!webhooksEnabled()) return false;
  await db.webhookDelivery.create({
    data: { eventId: event.id, eventType: event.type, payload: event as unknown as Prisma.InputJsonValue, url: webhookConfig().url },
  });
  return true;
}

/** เรียกหลัง commit เพื่อส่งทันที (ไม่ต้องรอ worker รอบถัดไป) */
export function scheduleDelivery() {
  if (!webhooksEnabled()) return;
  setImmediate(() => { void deliverPending(); });
}

async function post(url: string, secret: string, body: string, eventId: string): Promise<{ ok: boolean; status: number; text: string }> {
  const ts = String(Math.floor(Date.now() / 1000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "chaithanin-booking-webhook/1",
        "X-Booking-Event-Id": eventId,
        "X-Booking-Timestamp": ts,
        "X-Booking-Signature": signPayload(secret, ts, body),
      },
      body,
      signal: controller.signal,
    });
    const text = (await res.text().catch(() => "")).slice(0, 500);
    return { ok: res.ok, status: res.status, text };
  } finally {
    clearTimeout(timer);
  }
}

let delivering = false;

/** ส่งทุกแถวที่ถึงกำหนด (pending และ nextAttemptAt <= now) — กันรันซ้อนใน process เดียวกัน */
export async function deliverPending(limit = 25): Promise<{ sent: number; failed: number }> {
  if (!webhooksEnabled() || delivering) return { sent: 0, failed: 0 };
  delivering = true;
  let sent = 0;
  let failed = 0;
  try {
    const { url, secret } = webhookConfig();
    for (let batch = 0; batch < 40; batch++) {
    const rows = await prisma.webhookDelivery.findMany({
      where: { status: "pending", nextAttemptAt: { lte: new Date() } },
      orderBy: { createdAt: "asc" },
      take: limit,
    });
    if (rows.length === 0) break;
    for (const row of rows) {
      const body = JSON.stringify(row.payload);
      const attempt = row.attempts + 1;
      try {
        const r = await post(url, secret, body, row.eventId);
        if (r.ok) {
          await prisma.webhookDelivery.update({ where: { id: row.id }, data: { status: "sent", attempts: attempt, lastStatus: r.status, lastError: null, sentAt: new Date() } });
          sent++;
        } else {
          await markFailure(row.id, attempt, r.status, `HTTP ${r.status}: ${r.text}`);
          failed++;
        }
      } catch (e) {
        await markFailure(row.id, attempt, null, (e as Error).message);
        failed++;
      }
    }
    if (rows.length < limit) break;
    }
  } finally {
    delivering = false;
  }
  if (sent || failed) console.log(JSON.stringify({ severity: failed ? "WARNING" : "INFO", message: `[webhooks] delivered ${sent}, failed ${failed}` }));
  return { sent, failed };
}

async function markFailure(id: string, attempt: number, status: number | null, error: string) {
  const exhausted = attempt >= MAX_ATTEMPTS;
  await prisma.webhookDelivery.update({
    where: { id },
    data: {
      attempts: attempt,
      lastStatus: status,
      lastError: error.slice(0, 1000),
      status: exhausted ? "failed" : "pending",
      nextAttemptAt: new Date(Date.now() + backoffMinutes(attempt) * 60_000),
    },
  });
}

let worker: NodeJS.Timeout | null = null;

/** worker ส่งคิวทุก 60 วินาที (Cloud Run: ทำงานเฉพาะตอน instance ยังอยู่ — แถวที่ค้างจะถูกส่งเมื่อมี request ถัดไป/instance ใหม่) */
export function startWebhookWorker(intervalMs = 60_000) {
  if (!webhooksEnabled() || worker) return;
  worker = setInterval(() => { void deliverPending(); }, intervalMs);
  worker.unref();
  setImmediate(() => { void deliverPending(); });
  console.log(`[webhooks] enabled → ${maskUrl(webhookConfig().url)}`);
}

export function stopWebhookWorker() {
  if (worker) clearInterval(worker);
  worker = null;
}

export function maskUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}${u.pathname}`;
  } catch {
    return url ? "(invalid url)" : "";
  }
}
