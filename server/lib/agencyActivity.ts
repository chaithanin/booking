import type { Room as DbRoom } from "@prisma/client";
import { prisma } from "../db";
import { quotaCode } from "../../src/lib/quotation";
import type { SalesSupportTopic } from "../../src/lib/salesSupport";
import { WEBHOOK_SOURCE, enqueueBookingEvent, priceForQuota, scheduleDelivery } from "./webhooks";

/**
 * กิจกรรมของเอเจนซี่ → Agency Care (BK-08) ผ่านคิว webhook เดิม (WebhookDelivery: URL/secret/ลายเซ็น/retry ชุดเดียวกับ booking.status_changed)
 *
 * - ส่งเฉพาะบัญชีเอเจนซี่ล้วน (isAgency && !isAdmin) อ่านธงจากฐานข้อมูลสด
 * - id ของแต่ละ event คงที่ (ดู *EventId ด้านล่าง) ปลายทางใช้กันนับซ้ำ และคิวฝั่งเรากันซ้ำด้วย eventId unique
 * - ข้อมูลลูกค้าส่งแค่ customerName (ไม่มีเบอร์/อีเมล)
 * - ส่งไม่สำเร็จ/ใส่คิวไม่ได้ ต้องไม่ทำให้ action ของผู้ใช้ล้ม — recordAgencyActivity กลืน error ทั้งหมด
 * - ออเดอร์ไม่ส่งซ้ำที่นี่ เพราะมี booking.status_changed อยู่แล้ว
 * - ตัวเลขรายงาน/แดชบอร์ดอยู่ที่ Agency Care (BK-09) Booking ไม่เก็บรายงานเอง
 */

export type AgencyActivityType =
  | "agency.login"
  | "agency.pricelist_downloaded"
  | "agency.quotation_issued"
  | "agency.quotation_downloaded"
  | "agency.discount_requested"
  | "agency.sales_support_requested";

export const AGENCY_ACTIVITY_TYPES: readonly AgencyActivityType[] = [
  "agency.login",
  "agency.pricelist_downloaded",
  "agency.quotation_issued",
  "agency.quotation_downloaded",
  "agency.discount_requested",
  "agency.sales_support_requested",
];

export type AgencyActor = { uid: string; name: string; agencyCode?: string | null };

type Envelope<T extends AgencyActivityType> = {
  id: string;
  type: T;
  version: 1;
  source: string;
  occurredAt: string;
  /** รหัสเอเจนซี่ของ Agency Care (User.agencyCode) หรือชื่อบัญชีถ้ายังไม่ผูกรหัส */
  agency: string;
  byUser: { id: string; name: string; isAgency: true };
};

export type QuotationFields = {
  quotationNo: string;
  project: string;
  room: string;
  /** รหัสโควตา FQ / TQ / TC */
  quota: string;
  /** ราคามาตรฐานตามโควตา (ก่อนส่วนลด) */
  price: number;
  /** 0 = ราคามาตรฐาน, > 0 = ส่วนลดที่อนุมัติแล้ว */
  discount: number;
  customerName: string;
};

export type AgencyLoginEvent = Envelope<"agency.login">;
export type PricelistDownloadedEvent = Envelope<"agency.pricelist_downloaded"> & { project: string; format: DownloadFormat };
export type QuotationIssuedEvent = Envelope<"agency.quotation_issued"> & QuotationFields & { discountRequestId: string | null };
export type QuotationDownloadedEvent = Envelope<"agency.quotation_downloaded"> & QuotationFields & { format: DownloadFormat };
export type DiscountRequestedEvent = Envelope<"agency.discount_requested"> & {
  requestId: string;
  quotationNo: string;
  project: string;
  room: string;
  quota: string;
  price: number;
  requestedDiscount: number;
  customerName: string;
};

/** เอเจนซี่กด "Request sales support" ที่ห้อง (ลูกค้าพร้อมซื้อ / ขอส่วนลดเพิ่ม / อื่น ๆ) → Agency Care สร้างงานให้เซลส์และผู้จัดการ */
export type { SalesSupportTopic };
export type SalesSupportRequestedEvent = Envelope<"agency.sales_support_requested"> & {
  requestId: string;
  topic: SalesSupportTopic;
  project: string;
  building: string;
  floor: string;
  room: string;
  /** รหัสโควตา FQ / TQ / TC ที่เอเจนซี่เลือก ("" = ไม่ได้เลือก) */
  quota: string;
  /** ราคาห้องตามโควตา ณ ตอนกด (จากฐานข้อมูล ไม่เชื่อค่าจากหน้าเว็บ) */
  price: number;
  /** ส่วนลดที่อยากได้ (บาท) 0 = ไม่ระบุ */
  requestedDiscount: number;
  customerName: string;
  message: string;
};

export type AgencyActivityEvent =
  | AgencyLoginEvent
  | PricelistDownloadedEvent
  | QuotationIssuedEvent
  | QuotationDownloadedEvent
  | DiscountRequestedEvent
  | SalesSupportRequestedEvent;

/**
 * สถานะบัญชีเอเจนซี่ (C-07) — envelope เดียวกับกิจกรรม แต่ไม่ใช่ "กิจกรรม" ที่นับในรายงาน
 * byUser = บัญชีเอเจนซี่ที่ถูกระงับ/เปิดคืน (ไม่ใช่ Admin ที่กด) · by = Admin ที่กด
 */
export type AgencyAccountEventType = "agency.account_suspended" | "agency.account_reactivated";
export type AgencyAccountEvent = {
  id: string;
  type: AgencyAccountEventType;
  version: 1;
  source: string;
  occurredAt: string;
  agency: string;
  byUser: { id: string; name: string; isAgency: true };
  by: { id: string; name: string };
  reason: string | null;
};

export const accountEventId = (type: AgencyAccountEventType, userId: string, ms: number) =>
  `${type === "agency.account_suspended" ? "acsus" : "acreact"}:${userId}:${ms}`;

export function buildAccountEvent(
  type: AgencyAccountEventType,
  account: AgencyActor,
  by: { id: string; name: string },
  reason: string | null,
  occurredAt: Date = new Date(),
): AgencyAccountEvent {
  return {
    id: accountEventId(type, account.uid, occurredAt.getTime()),
    type,
    version: 1,
    source: WEBHOOK_SOURCE,
    occurredAt: occurredAt.toISOString(),
    agency: String(account.agencyCode || "").trim() || account.name,
    byUser: { id: account.uid, name: account.name, isAgency: true },
    by: { id: by.id, name: by.name },
    reason,
  };
}

export type DownloadFormat = "pdf" | "print";
export const downloadFormat = (v: unknown): DownloadFormat => (v === "print" ? "print" : "pdf");

// ---------- id คงที่ของแต่ละ event ----------
export const loginEventId = (userId: string, ms: number) => `login:${userId}:${ms}`;
export const pricelistEventId = (userId: string, ms: number) => `pl:${userId}:${ms}`;
export const quotationIssuedEventId = (quotationNo: string) => `quo:${quotationNo}`;
export const quotationDownloadedEventId = (quotationNo: string, ms: number) => `quodl:${quotationNo}:${ms}`;
export const discountRequestedEventId = (requestId: string) => `qreq:${requestId}`;
export const salesSupportEventId = (requestId: string) => `ssr:${requestId}`;

/** เลขใบเสนอราคาเก็บแบบ "No. XXX" — รับได้ทั้งมีและไม่มีคำนำหน้า */
export const quotationNoCandidates = (raw: string): string[] => {
  const no = raw.trim();
  if (!no) return [];
  const bare = no.replace(/^No\.\s*/i, "");
  return Array.from(new Set([no, `No. ${bare}`, bare]));
};

type FieldsOf<E> = Omit<E, keyof Envelope<AgencyActivityType>>;

/** ประกอบ envelope มาตรฐาน (รูปแบบเดียวกับ booking.status_changed) */
export function buildAgencyEvent<E extends AgencyActivityEvent>(
  type: E["type"],
  id: string,
  actor: AgencyActor,
  fields: FieldsOf<E>,
  occurredAt: Date = new Date(),
): E {
  return {
    id,
    type,
    version: 1,
    source: WEBHOOK_SOURCE,
    occurredAt: occurredAt.toISOString(),
    agency: String(actor.agencyCode || "").trim() || actor.name,
    byUser: { id: actor.uid, name: actor.name, isAgency: true },
    ...fields,
  } as E;
}

/** บัญชีนี้เป็นเอเจนซี่ล้วนไหม (อ่านจากฐานข้อมูลสด) — ไม่ใช่ = ไม่ส่ง event */
export async function agencyActor(uid: string): Promise<AgencyActor | null> {
  const row = await prisma.user.findUnique({ where: { id: uid }, select: { id: true, name: true, isAgency: true, isAdmin: true, agencyCode: true } });
  if (!row || !row.isAgency || row.isAdmin) return null;
  return { uid: row.id, name: row.name, agencyCode: row.agencyCode };
}

/** ราคามาตรฐานของห้องตามโควตาของใบเสนอราคา (Foreigner/Thai/Thai Company หรือ FQ/TQ/TC) */
export function standardPrice(room: Pick<DbRoom, "quota" | "price" | "priceTC" | "priceFQ" | "priceTQ"> | null, quota: string): number {
  if (!room) return 0;
  return priceForQuota({ ...room, quota: quotaCode(quota) });
}

export async function lookupStandardPrice(project: string, unit: string, quota: string): Promise<number> {
  if (!project || !unit) return 0;
  const room = await prisma.room.findFirst({ where: { project, room: unit }, select: { quota: true, price: true, priceTC: true, priceFQ: true, priceTQ: true } });
  return standardPrice(room, quota);
}

const isUniqueViolation = (e: unknown) => (e as { code?: string } | null)?.code === "P2002";

/**
 * ใส่คิวส่ง Agency Care — ไม่ throw เด็ดขาด
 * id ซ้ำ (เช่น ส่ง quo:<เลขใบ> ซ้ำ) = มีในคิวอยู่แล้ว ข้ามเงียบ ๆ
 * บันทึก log หนึ่งบรรทัดเสมอ (แม้ยังไม่ได้ตั้งค่า webhook) เพื่อให้ย้อนดูเวลาได้จาก Cloud Logging
 */
export async function recordAgencyActivity(event: AgencyActivityEvent | AgencyAccountEvent): Promise<void> {
  try {
    console.log(JSON.stringify({ severity: "INFO", message: "agency activity", type: event.type, id: event.id, agency: event.agency, user: event.byUser.id }));
    const queued = await enqueueBookingEvent(prisma, event);
    if (queued) scheduleDelivery();
  } catch (e) {
    if (isUniqueViolation(e)) return;
    console.warn(JSON.stringify({ severity: "WARNING", message: "agency activity enqueue failed", type: event.type, id: event.id, error: (e as Error).message }));
  }
}
