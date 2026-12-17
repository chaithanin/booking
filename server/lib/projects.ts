import type { Room as DbRoom } from "@prisma/client";

/**
 * Project Management — ตัวช่วยฝั่งเซิร์ฟเวอร์
 * - สถานะกลาง (unified status) ที่ทุกระบบใช้ร่วมกัน: CTN Booking → Agency Care → Deal D → CollectPro
 * - สร้างรหัสห้องอัตโนมัติจากชั้น (prefix + ลำดับ)
 * - สรุปตัวเลขของโครงการจากตาราง Room
 */

export const PROJECT_TYPES = ["Condo", "Villa", "Hotel", "Apartment"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

/** สถานะกลางที่ใช้ร่วมกันทุกระบบ */
export const UNIFIED_STATUSES = ["AVAILABLE", "HOLDING", "RESERVED", "BOOKED", "SOLD", "BLOCKED", "NO_ACTIVE", "MAINTENANCE"] as const;
export type UnifiedStatus = (typeof UNIFIED_STATUSES)[number];

/**
 * สถานะห้องในระบบ Booking → สถานะกลาง
 *   Available → AVAILABLE, Pending (ล็อก 10 นาที) → HOLDING, Reserved → RESERVED,
 *   Waiting Payment → BOOKED (จองแล้วรอชำระ), Booked → SOLD (ขายแล้ว)
 * หมายเหตุในห้องที่มีคำว่า NO ACTIVE / BLOCKED / MAINTENANCE จะทับสถานะเหล่านี้
 */
/**
 * หมายเหตุของห้องเป็นข้อความอิสระ ส่วนใหญ่เป็น**เงื่อนไขการขาย**ที่พนักงานพิมพ์เอง
 * จึงต้องอ่านคำสถานะเฉพาะเมื่ออยู่**ต้นแท็ก** (หมายเหตุคั่นแท็กด้วย "|") ไม่ใช่ที่ไหนก็ได้
 *
 * เคสจริงที่พบ 2 พ.ย. 2026: OLYMPUS มี 38 ห้องที่หมายเหตุเขียนว่า
 * "Free 1 year Maintenance fee" ซึ่งถูกรายงานเป็น MAINTENANCE มาตลอด
 * ทั้งที่เป็นห้องขายปกติ — กระทบหน้า Project Management และ API ที่ส่งต่อให้ระบบอื่น
 *
 * ที่ผ่าน: "NO ACTIVE" · "BLOCKED - under renovation" · "ห้องมุม | NO ACTIVE"
 * ที่ไม่ผ่าน: "Free 1 year Maintenance fee" · "No Assignment fee"
 */
const statusTag = (note: unknown, re: RegExp): boolean =>
  String(note ?? "").split("|").some((tag) => re.test(tag.trim()));

/**
 * "MAINTENANCE" เข้มกว่าคำอื่น — ต้องเป็นทั้งแท็ก หรือตามด้วยเครื่องหมายคั่น
 * เพราะ "Maintenance fee 1 Year" เป็นเงื่อนไขการขายที่พบบ่อยมาก ไม่ใช่สถานะห้อง
 * ส่วน BLOCKED / NO ACTIVE ไม่เคยโผล่ในเงื่อนไขการขาย จึงยอมให้ตามด้วยคำได้
 * ("blocked by owner" ยังนับเป็น BLOCKED เหมือนเดิม)
 */
const TAG_MAINTENANCE = /^MAINTENANCE(?:$|\s*[-–—:;,.()/])/i;
const TAG_BLOCKED = /^BLOCKED\b/i;
const TAG_INACTIVE = /^(?:NO\s*ACT(?:IVE|ICE|VE)?|NOT\s*ACTIVE|IN\s*ACTIVE)\b/i;

export function unifiedStatus(room: Pick<DbRoom, "status" | "note">): UnifiedStatus {
  if (statusTag(room.note, TAG_MAINTENANCE)) return "MAINTENANCE";
  if (statusTag(room.note, TAG_BLOCKED)) return "BLOCKED";
  if (statusTag(room.note, TAG_INACTIVE)) return "NO_ACTIVE";
  switch (room.status) {
    case "Booked": return "SOLD";
    case "Waiting Payment": return "BOOKED";
    case "Reserved": return "RESERVED";
    case "Pending": return "HOLDING";
    default: return "AVAILABLE";
  }
}

/**
 * ห้องที่ปิดไม่ให้ซื้อขาย — หมายเหตุขึ้นต้นด้วย NO ACTIVE / BLOCKED / MAINTENANCE
 * (กติกาเดียวกับที่ซิงก์ Mango ใช้ข้ามห้อง: scripts/lib/mangoSync.mjs isInactiveRoom)
 * เปิดขายกลับมาโดยลบแท็กนั้นออกจากหมายเหตุ
 */
export const isClosedRoom = (room: Pick<DbRoom, "status" | "note">): boolean => {
  const u = unifiedStatus(room);
  return u === "NO_ACTIVE" || u === "BLOCKED" || u === "MAINTENANCE";
};

/** สถานะที่ถือว่า "จอง/ซื้อขาย" — ห้องที่ปิดไว้เปลี่ยนเข้าสถานะเหล่านี้ไม่ได้ */
export const SELLING_STATUSES = ["Pending", "Reserved", "Waiting Payment", "Booked"] as const;

/** true = ต้องปฏิเสธการเปลี่ยนสถานะนี้ เพราะห้องปิดไม่ให้ซื้อขาย (สถานะเดิมซ้ำไม่นับ เช่นต่ออายุล็อก) */
export const closedRoomBlocksStatus = (room: Pick<DbRoom, "status" | "note">, nextStatus: string | undefined): boolean =>
  !!nextStatus && nextStatus !== room.status && (SELLING_STATUSES as readonly string[]).includes(nextStatus) && isClosedRoom(room);

/** สถานะกลาง → สถานะที่ตาราง Room ใช้ (สำหรับ import ที่ส่งรหัสกลางมา) */
export function bookingStatusFromUnified(code: string): DbRoom["status"] | null {
  switch (String(code || "").trim().toUpperCase()) {
    case "AVAILABLE": return "Available";
    case "HOLDING": return "Pending";
    case "RESERVED": return "Reserved";
    case "BOOKED": return "Waiting Payment";
    case "SOLD": return "Booked";
    default: return null;
  }
}

/**
 * ล็อบบี้/พื้นที่ส่วนกลาง ไม่ใช่ยูนิตขาย — ในฐานข้อมูลเก็บ status เป็น "Available" เหมือนห้องว่าง
 * ถ้านับรวมจะทำให้ "ห้องว่าง" เกินจริง (LOVEIT มีล็อบบี้ 22 ห้อง)
 * หน้าเว็บกันการจองไว้แล้วด้วยกติกานี้ (RoomDetailsModal, MatrixReport, FloorPlan) จึงใช้กติกาเดียวกัน
 */
export const isNonSellableUnit = (room: { type?: string | null }): boolean => {
  const t = String(room.type ?? "").trim().toLowerCase();
  return t === "lobby" || t === "robby";
};

export interface UnitCounts {
  /** ยูนิตขายได้ทั้งหมด — ไม่รวมล็อบบี้ */
  total: number;
  available: number;
  holding: number;
  reserved: number;
  booked: number;
  sold: number;
  blocked: number;
  inactive: number;
  maintenance: number;
  /** ล็อบบี้/พื้นที่ส่วนกลาง แยกไว้ ไม่รวมใน total — ไม่ได้ซ่อน แค่ไม่นับเป็นยูนิตขาย */
  lobby: number;
}

export function countUnits(rooms: Pick<DbRoom, "status" | "note" | "type">[]): UnitCounts {
  const c: UnitCounts = { total: 0, available: 0, holding: 0, reserved: 0, booked: 0, sold: 0, blocked: 0, inactive: 0, maintenance: 0, lobby: 0 };
  for (const r of rooms) {
    if (isNonSellableUnit(r)) { c.lobby++; continue; }
    c.total++;
    switch (unifiedStatus(r)) {
      case "AVAILABLE": c.available++; break;
      case "HOLDING": c.holding++; break;
      case "RESERVED": c.reserved++; break;
      case "BOOKED": c.booked++; break;
      case "SOLD": c.sold++; break;
      case "BLOCKED": c.blocked++; break;
      case "NO_ACTIVE": c.inactive++; break;
      case "MAINTENANCE": c.maintenance++; break;
    }
  }
  return c;
}

/** ห้องหนึ่งห้องเท่าที่ summarizeTypeUsage ต้องใช้ — ช่องขนาด/ราคาไม่ส่งมาก็ได้ (ผู้เรียกบางรายไม่ได้ดึงมา) */
export type TypeUsageRoom = Pick<DbRoom, "status" | "note" | "type" | "building"> &
  Partial<Pick<DbRoom, "sizeValue" | "price" | "priceTC" | "priceFQ" | "priceTQ">>;

/** สรุปการใช้งานแบบห้องหนึ่งแบบ — มีกี่ห้อง ว่างกี่ห้อง อยู่ตึกไหน และขนาด/ราคาที่ห้องจริงใช้อยู่ */
export interface TypeUsage {
  name: string;
  units: number;
  available: number;
  buildings: string[];
  /**
   * ขนาดและราคาที่อ่านจากห้องจริง (ข้อมูลชุดเดียวกับหน้า Matrix) ไม่ใช่ค่าที่เก็บไว้ในแม่แบบ
   * ใช้ค่าที่พบบ่อยที่สุด ไม่ใช่ค่าเฉลี่ย เพราะค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง
   * null = ไม่มีห้องไหนกรอกค่านั้นไว้เลย — ไม่แทนด้วย 0 เพราะ 0 แปลว่า "ฟรี" ซึ่งคนละเรื่องกับ "ไม่รู้"
   */
  actual: {
    sqm: number | null;
    sqmMin: number | null;
    sqmMax: number | null;
    /** TC = Thai Company · FQ = Foreign Quota · TQ = Thai Quota · price = ราคาตั้งต้นที่ไม่แยกโควตา */
    price: number | null;
    priceTC: number | null;
    priceFQ: number | null;
    priceTQ: number | null;
  };
}

/**
 * แบบห้องที่ตั้งไว้ใน Project Management (ตาราง RoomType) กับประเภทที่ห้องจริงใช้ (ช่อง Room.type)
 * เป็นข้อมูลสองชุดที่ไม่มีอะไรเชื่อมกันอัตโนมัติ — `syncProjectsFromRooms()` สร้างให้แค่ ตึก/ชั้น
 * ผลคือหน้า Room Types ไม่เคยบอกว่าแบบไหนมีห้องใช้อยู่จริงกี่ห้อง และไม่เห็นประเภทที่ยังไม่มีแม่แบบเลย
 *
 * ฟังก์ชันนี้จับคู่สองชุดให้ โดยเทียบชื่อแบบไม่สนตัวพิมพ์ใหญ่เล็กและช่องว่างหัวท้าย
 * (ชื่อใน RoomType มี unique constraint แบบไม่สนตัวพิมพ์อยู่แล้ว จึงเทียบแบบเดียวกัน)
 *
 * ล็อบบี้ไม่ถูกนับเป็นแบบห้อง เพราะไม่ใช่ห้องขาย (เกณฑ์เดียวกับ countUnits)
 */
export function summarizeTypeUsage(
  rooms: TypeUsageRoom[],
  templateNames: string[] = [],
): { usage: Map<string, TypeUsage>; untemplated: TypeUsage[] } {
  const key = (s: unknown) => String(s ?? "").trim().toLowerCase();
  const byType = new Map<string, TypeUsage>();
  /** ค่าดิบของแต่ละแบบ ไว้หาค่าที่พบบ่อยสุดตอนท้าย */
  const raw = new Map<string, { sqm: number[]; price: number[]; tc: number[]; fq: number[]; tq: number[] }>();

  for (const r of rooms) {
    const name = String(r.type ?? "").trim();
    if (!name || isNonSellableUnit(r)) continue;
    const k = key(name);
    let row = byType.get(k);
    if (!row) {
      row = { name, units: 0, available: 0, buildings: [], actual: { sqm: null, sqmMin: null, sqmMax: null, price: null, priceTC: null, priceFQ: null, priceTQ: null } };
      byType.set(k, row);
      raw.set(k, { sqm: [], price: [], tc: [], fq: [], tq: [] });
    }
    row.units++;
    if (unifiedStatus(r) === "AVAILABLE") row.available++;
    const b = String(r.building ?? "").trim();
    if (b && !row.buildings.includes(b)) row.buildings.push(b);
    const bag = raw.get(k)!;
    bag.sqm.push(Number(r.sizeValue ?? 0));
    bag.price.push(Number(r.price ?? 0));
    bag.tc.push(Number(r.priceTC ?? 0));
    bag.fq.push(Number(r.priceFQ ?? 0));
    bag.tq.push(Number(r.priceTQ ?? 0));
  }
  for (const [k, row] of byType) {
    row.buildings.sort((a, b) => a.localeCompare(b));
    const bag = raw.get(k)!;
    const sizes = bag.sqm.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
    row.actual = {
      sqm: modeOf(bag.sqm),
      sqmMin: sizes.length ? sizes[0] : null,
      sqmMax: sizes.length ? sizes[sizes.length - 1] : null,
      price: modeOf(bag.price),
      priceTC: modeOf(bag.tc),
      priceFQ: modeOf(bag.fq),
      priceTQ: modeOf(bag.tq),
    };
  }

  const templated = new Set(templateNames.map(key));
  const untemplated = [...byType.values()]
    .filter((row) => !templated.has(key(row.name)))
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));

  return { usage: byType, untemplated };
}

export interface UnitCodeSpec {
  /** คำนำหน้า เช่น "01" (ชั้น 1) หรือ "A12" */
  prefix: string;
  /** จำนวนห้อง */
  units: number;
  /** เลขเริ่มต้น (ค่าเริ่มต้น 1) */
  start?: number;
  /** จำนวนหลักของเลขลำดับ (ค่าเริ่มต้น 2 → 01, 02, ...) */
  pad?: number;
  /** ตัวคั่นระหว่าง prefix กับลำดับ (ค่าเริ่มต้นไม่มี) */
  separator?: string;
}

/** สร้างรหัสห้องของชั้น: prefix "01", units 12 → 0101 … 0112 */
export function generateUnitCodes(spec: UnitCodeSpec): string[] {
  const units = Math.max(0, Math.min(500, Math.floor(spec.units || 0)));
  const start = Math.max(0, Math.floor(spec.start ?? 1));
  const pad = Math.max(0, Math.min(6, Math.floor(spec.pad ?? 2)));
  const prefix = String(spec.prefix ?? "").trim().toUpperCase();
  const sep = String(spec.separator ?? "");
  const out: string[] = [];
  for (let i = 0; i < units; i++) out.push(`${prefix}${sep}${String(start + i).padStart(pad, "0")}`);
  return out;
}

/** ค่าเริ่มต้นของ prefix ตามเลขชั้น: 1 → "01", 12 → "12", 100 → "100" */
export const defaultFloorPrefix = (floorNumber: number) => String(Math.max(0, Math.floor(floorNumber))).padStart(2, "0");

/** label ของชั้นที่ตาราง Room ใช้ (Room.floor) — เก็บเป็นตัวเลขไม่เติมศูนย์ให้ตรงกับข้อมูลเดิม */
export const floorLabel = (floorNumber: number) => String(Math.floor(floorNumber));

/** รหัสโครงการจากชื่อ: "Marina Golden Bay Victoria" → "MARINA-GOLDEN-BAY-VICTORIA" (ตัดให้สั้นเมื่อยาวเกิน) */
export function suggestProjectCode(name: string): string {
  const words = String(name || "").toUpperCase().replace(/[^A-Z0-9\s]+/g, " ").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const joined = words.join("-");
  return joined.length <= 20 ? joined : words.map((w) => w.slice(0, 3)).join("").slice(0, 20);
}

export interface PlanShape {
  id: string;
  room: string;
  type: "rect" | "polygon";
  /** พิกัดเป็นเปอร์เซ็นต์ของความกว้าง/สูงของรูป (0-100) — rect เก็บ 2 จุด (มุมซ้ายบน, ขวาล่าง) */
  points: { x: number; y: number }[];
  label?: { x: number; y: number };
}

/** เรียงเลขห้องแบบตัวเลข (A301 มาก่อน A3010, 927 มาก่อน 1004) */
export function compareUnitCodes(a: string, b: string): number {
  const num = (s: string) => Number(String(s).replace(/[^0-9]/g, "")) || 0;
  return num(a) - num(b) || String(a).localeCompare(String(b));
}

/**
 * คัดลอกผังห้องจากชั้นหนึ่งไปอีกชั้นที่ผังเหมือนกัน (LOVEIT ตึก A ชั้น 3–8 ผังเดียวกันทั้งหมด)
 *
 * **จับคู่ด้วยตำแหน่งในรายการเลขห้องที่เรียงแล้ว ไม่ใช่การแกะเลขชั้นออกจากรหัสห้อง**
 * ชั้น 3 มี A301…A324 · ชั้น 4 มี A401…A424 — ห้องลำดับที่ 1 ของชั้น 3 คู่กับลำดับที่ 1 ของชั้น 4
 * วิธีนี้ไม่ต้องเดารูปแบบรหัสห้องของแต่ละโครงการ (LOVEIT ใช้ A301, Lumina ใช้ PLOT 7,
 * Marina ใช้ 927/1004 ซึ่งแกะเลขชั้นไม่เหมือนกันเลย)
 *
 * รูปร่างที่จับคู่ไม่ได้ (ชั้นปลายทางมีห้องน้อยกว่า) จะถูกคงไว้แต่ปล่อยเลขห้องว่าง
 * ให้ไปผูกเองใน editor — ดีกว่าใส่เลขห้องผิดแล้วลูกค้ากดดูผิดห้อง
 */
export function copyPlanShapes(
  shapes: PlanShape[],
  sourceRoomCodes: string[],
  targetRoomCodes: string[],
): { shapes: PlanShape[]; mapped: number; unmapped: string[] } {
  const src = [...new Set(sourceRoomCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean))].sort(compareUnitCodes);
  const dst = [...new Set(targetRoomCodes.map((c) => String(c).trim().toUpperCase()).filter(Boolean))].sort(compareUnitCodes);
  const byCode = new Map<string, string>();
  for (const [i, code] of src.entries()) if (dst[i]) byCode.set(code, dst[i]);

  let mapped = 0;
  const unmapped: string[] = [];
  const out = shapes.map((s) => {
    const from = String(s.room ?? "").trim().toUpperCase();
    if (!from) return { ...s, room: "" };
    const to = byCode.get(from);
    if (!to) { unmapped.push(from); return { ...s, room: "" }; }
    mapped++;
    return { ...s, room: to };
  });
  return { shapes: out, mapped, unmapped };
}

/** ตรวจ/ทำความสะอาดรูปหลายเหลี่ยมของห้องบนแปลนก่อนบันทึก */
export function sanitizeShapes(raw: unknown): PlanShape[] {
  if (!Array.isArray(raw)) return [];
  const out: PlanShape[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 2000)) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const type = s.type === "polygon" ? "polygon" : "rect";
    const room = String(s.room ?? "").trim().toUpperCase();
    const pts = Array.isArray(s.points) ? s.points : [];
    const points = pts
      .map((p) => (p && typeof p === "object" ? { x: Number((p as { x?: unknown }).x), y: Number((p as { y?: unknown }).y) } : null))
      .filter((p): p is { x: number; y: number } => !!p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .map((p) => ({ x: Math.min(100, Math.max(0, Math.round(p.x * 100) / 100)), y: Math.min(100, Math.max(0, Math.round(p.y * 100) / 100)) }))
      .slice(0, 64);
    if (type === "rect" && points.length !== 2) continue;
    if (type === "polygon" && points.length < 3) continue;
    let id = String(s.id ?? "").trim().slice(0, 40);
    if (!id || seen.has(id)) id = `${type}-${out.length + 1}-${Math.random().toString(36).slice(2, 8)}`;
    seen.add(id);
    const label = s.label && typeof s.label === "object" ? { x: Number((s.label as { x?: unknown }).x), y: Number((s.label as { y?: unknown }).y) } : undefined;
    out.push({ id, room, type, points, ...(label && Number.isFinite(label.x) && Number.isFinite(label.y) ? { label } : {}) });
  }
  return out;
}

export interface ProjectSettings {
  enableBooking: boolean;
  enableHolding: boolean;
  enableReservation: boolean;
  enableQuotation: boolean;
  enableAgency: boolean;
  enableFloorPlan: boolean;
  enableRoomMatrix: boolean;
  enablePayment: boolean;
  currency: string;
  taxPercent: number;
  quotationValidityDays: number;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  enableBooking: true, enableHolding: true, enableReservation: true, enableQuotation: true, enableAgency: true,
  enableFloorPlan: true, enableRoomMatrix: true, enablePayment: true, currency: "THB", taxPercent: 7, quotationValidityDays: 7,
};

export function normalizeSettings(raw: unknown): ProjectSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const bool = (k: keyof ProjectSettings) => (typeof s[k] === "boolean" ? (s[k] as boolean) : DEFAULT_PROJECT_SETTINGS[k] as boolean);
  const num = (k: "taxPercent" | "quotationValidityDays", min: number, max: number) => {
    const n = Number(s[k]);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : DEFAULT_PROJECT_SETTINGS[k];
  };
  return {
    enableBooking: bool("enableBooking"), enableHolding: bool("enableHolding"), enableReservation: bool("enableReservation"),
    enableQuotation: bool("enableQuotation"), enableAgency: bool("enableAgency"), enableFloorPlan: bool("enableFloorPlan"),
    enableRoomMatrix: bool("enableRoomMatrix"), enablePayment: bool("enablePayment"),
    currency: String(s.currency || DEFAULT_PROJECT_SETTINGS.currency).toUpperCase().slice(0, 3) || "THB",
    taxPercent: num("taxPercent", 0, 100),
    quotationValidityDays: Math.round(num("quotationValidityDays", 1, 365)),
  };
}

/**
 * ชื่อตึกในไฟล์ import อาจสะกดต่างจากที่ตั้งไว้ใน Project Management ("A", "BUILDING A", "building a" ↔ "Building A")
 * → คืนชื่อตึกตามที่ตั้งไว้ เพื่อให้ห้องที่นำเข้าอยู่ตึกเดียวกับห้องที่ระบบสร้าง (ไม่เกิดตึกซ้ำ)
 */
export function buildingResolver(buildings: { projectName: string; name: string; code: string }[]) {
  const map = new Map<string, string>();
  const variants = (v: string) => { const l = v.trim().toLowerCase(); return l ? [l, l.replace(/^building\s+/, "")] : []; };
  for (const b of buildings) {
    const p = b.projectName.trim().toLowerCase();
    for (const v of [...variants(b.name), ...variants(b.code)]) if (v && !map.has(`${p}::${v}`)) map.set(`${p}::${v}`, b.name);
  }
  return (projectName: string, raw: string): string => {
    const p = projectName.trim().toLowerCase();
    for (const v of variants(raw)) { const hit = map.get(`${p}::${v}`); if (hit) return hit; }
    return raw;
  };
}

/** แบบห้องหนึ่งแบบที่สรุปมาจากห้องจริง — ยังไม่ได้เขียนลงฐานข้อมูล */
export interface PlannedRoomType {
  /** ชื่อที่จะใช้สร้าง — มีชื่อตึกนำหน้าเมื่อแยกตามตึก */
  name: string;
  /** ชื่อประเภทดิบจากช่อง Room.type ไม่มีชื่อตึกนำหน้า */
  type: string;
  /** จำนวนห้องที่ใช้ประเภทนี้ (ไม่รวมล็อบบี้) */
  units: number;
  /** ขนาดที่พบบ่อยที่สุด — null เมื่อไม่มีห้องไหนกรอกขนาดไว้เลย */
  sqm: number | null;
  /** ช่วงขนาดจริงที่พบ ใช้เตือนเมื่อห้องชื่อเดียวกันขนาดต่างกันมาก */
  sqmRange: { min: number; max: number } | null;
  /** ราคาที่พบบ่อยที่สุด (ใช้ priceTC เป็นหลัก) */
  standardPrice: number | null;
  /** ถอดจากชื่อแบบ — null เมื่อถอดไม่ได้ ผู้ดูแลระบบต้องกรอกเอง */
  bedrooms: number | null;
  /** จำนวนห้องที่ยังไม่มีขนาด / ราคา */
  missingSize: number;
  missingPrice: number;
  buildings: string[];
  /** มีแบบห้องชื่อนี้ใน Project Management อยู่แล้ว — จะถูกข้าม ไม่ทับของเดิม */
  exists: boolean;
}

/**
 * ถอดจำนวนห้องนอนจากชื่อประเภท — คืน null เมื่อถอดไม่ได้ (ไม่เดาเป็น 0)
 * เกณฑ์เดียวกับ scripts/lib/roomTypePlan.mjs เพื่อให้ CLI กับหน้าเว็บตัดสินเหมือนกัน
 */
export function bedroomsFromTypeName(name: unknown): number | null {
  const t = String(name ?? "").toUpperCase().replace(/\s+/g, "");
  if (!t) return null;
  if (/STUDIO|^STD|สตูดิโอ/.test(t)) return 0;
  if (/3BED|3BR|THREEBED|3ห้องนอน|^3(B|BD|RM)/.test(t)) return 3;
  if (/2BED|2BR|TWOBED|2ห้องนอน|^2(B|BD|RM)/.test(t)) return 2;
  if (/1BED|1BR|ONEBED|1ห้องนอน|^1(B|BD|RM)/.test(t)) return 1;
  return null;
}

/**
 * ค่าที่พบบ่อยที่สุด — **ไม่ใช่ค่าเฉลี่ย**
 *
 * ค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง เช่น ห้อง 26 กับ 50 ตร.ม. เฉลี่ยได้ 38
 * ซึ่งไม่ตรงกับห้องไหนเลย ส่วนค่าที่พบบ่อยที่สุดเป็นเลขของห้องจริงเสมอ
 * เสมอกันเลือกค่าน้อยกว่า เพื่อให้ผลเหมือนเดิมทุกครั้งที่สรุป
 */
export function modeOf(values: unknown[]): number | null {
  const nums = values.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  const count = new Map<number, number>();
  for (const n of nums) count.set(n, (count.get(n) ?? 0) + 1);
  let best: number | null = null;
  let bestN = -1;
  for (const [v, n] of [...count].sort((a, b) => a[0] - b[0])) if (n > bestN) { best = v; bestN = n; }
  return best;
}

/**
 * สรุปแบบห้องของโครงการจากห้องจริง (ช่อง Room.type) — ข้อมูลชุดเดียวกับที่หน้า Matrix ใช้
 *
 * ไม่เดาค่าที่ข้อมูลไม่ได้บอก: ขนาดกับราคามาจากห้องจริง จำนวนห้องนอนถอดจากชื่อเท่าที่ถอดได้
 * **จำนวนห้องน้ำไม่มีในตาราง Room เลย** จึงไม่อยู่ในผลสรุป ผู้ดูแลระบบต้องกรอกเอง
 * ล็อบบี้และห้องที่ยังไม่ตั้งประเภทถูกข้าม
 */
export function planRoomTypesFromRooms(
  rooms: Pick<DbRoom, "type" | "sizeValue" | "priceTC" | "price" | "building">[],
  existingNames: string[] = [],
  opts: { perBuilding?: boolean } = {},
): { types: PlannedRoomType[]; skipped: { nonSellable: number; noType: number } } {
  const key = (s: unknown) => String(s ?? "").trim().toLowerCase();
  const existing = new Set(existingNames.map(key));
  const groups = new Map<string, typeof rooms>();
  let nonSellable = 0;
  let noType = 0;

  // แยกตามตึก: ชื่อประเภทเดียวกันคนละตึกเป็นคนละแบบ เพราะผังและขนาดต่างกันจริง
  // (LOVEIT ตึก A มี 10 แบบ · B 11 · C 12 · D 9 — รวมกันเป็นชุดเดียวจะเหลือไม่กี่แบบและขนาดเพี้ยน)
  const buildingOf = (r: { building?: string | null }) => String(r.building ?? "").trim();
  const groupKey = (r: { type?: string | null; building?: string | null }) =>
    opts.perBuilding && buildingOf(r) ? `${key(buildingOf(r))}::${key(r.type)}` : key(r.type);

  for (const r of rooms) {
    const name = String(r.type ?? "").trim();
    if (!name) { noType++; continue; }
    if (isNonSellableUnit(r)) { nonSellable++; continue; }
    const k = groupKey(r);
    const list = groups.get(k);
    if (list) list.push(r); else groups.set(k, [r]);
  }

  const types = [...groups.values()].map((list) => {
    const sizes = list.map((r) => r.sizeValue);
    const prices = list.map((r) => (Number(r.priceTC) > 0 ? r.priceTC : r.price));
    const nums = sizes.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
    const buildings = [...new Set(list.map((r) => String(r.building ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const type = String(list[0].type ?? "").trim();
    // ตั้งชื่อให้รู้ว่าเป็นของตึกไหน เพราะชื่อแบบห้องห้ามซ้ำกันในโครงการเดียว
    const name = opts.perBuilding && buildingOf(list[0]) ? `${buildingOf(list[0])} · ${type}` : type;
    return {
      name,
      type,
      units: list.length,
      sqm: modeOf(sizes),
      sqmRange: nums.length ? { min: nums[0], max: nums[nums.length - 1] } : null,
      standardPrice: modeOf(prices),
      bedrooms: bedroomsFromTypeName(type),
      missingSize: sizes.filter((s) => !(Number(s) > 0)).length,
      missingPrice: prices.filter((p) => !(Number(p) > 0)).length,
      buildings,
      exists: existing.has(key(name)),
    };
  })
    // แยกตามตึก: เรียงตามตึกก่อนเพื่อให้ไล่ดูเป็นชุดได้ · ไม่แยก: แบบที่มีห้องเยอะสุดขึ้นก่อน
    .sort((a, b) => (opts.perBuilding ? (a.buildings[0] ?? "").localeCompare(b.buildings[0] ?? "") : 0) || b.units - a.units || a.name.localeCompare(b.name));

  return { types, skipped: { nonSellable, noType } };
}

/** หนึ่งช่องในตาราง ตึก × ชั้น × แบบห้อง */
export interface TypeFloorCell {
  building: string;
  floor: string;
  type: string;
  units: number;
  available: number;
}

/**
 * สรุปว่าแต่ละ ตึก+ชั้น มีห้องแบบไหนกี่ห้อง — ตารางที่หน้า Room Types เอาไปกาง
 *
 * ใช้ช่อง Room.type ของห้องจริง (ข้อมูลชุดเดียวกับที่หน้า Matrix ใช้) ไม่ใช่แม่แบบในตาราง RoomType
 * เพราะแม่แบบกับห้องไม่ได้ผูกกันด้วย id มีแค่ชื่อที่บังเอิญตรงกัน
 *
 * ล็อบบี้และห้องที่ยังไม่ตั้งประเภทไม่ถูกนับ (เกณฑ์เดียวกับ countUnits / summarizeTypeUsage)
 * เรียงตามตึก แล้วชั้นแบบเลข (ชั้น 2 มาก่อนชั้น 10 ซึ่งเรียงแบบข้อความจะสลับกัน)
 */
export function summarizeTypeByFloor(
  rooms: Pick<DbRoom, "status" | "note" | "type" | "building" | "floor">[],
): TypeFloorCell[] {
  const cells = new Map<string, TypeFloorCell>();
  for (const r of rooms) {
    const type = String(r.type ?? "").trim();
    if (!type || isNonSellableUnit(r)) continue;
    const building = String(r.building ?? "").trim();
    const floor = String(r.floor ?? "").trim();
    const k = `${building.toLowerCase()}::${floor}::${type.toLowerCase()}`;
    let cell = cells.get(k);
    if (!cell) { cell = { building, floor, type, units: 0, available: 0 }; cells.set(k, cell); }
    cell.units++;
    if (unifiedStatus(r) === "AVAILABLE") cell.available++;
  }
  const floorNum = (s: string) => { const n = parseInt(s, 10); return isNaN(n) ? Number.MAX_SAFE_INTEGER : n; };
  return [...cells.values()].sort(
    (a, b) =>
      a.building.localeCompare(b.building) ||
      floorNum(a.floor) - floorNum(b.floor) ||
      a.floor.localeCompare(b.floor) ||
      a.type.localeCompare(b.type),
  );
}

/**
 * เปลี่ยนเลขห้องที่ผูกไว้กับกรอบบนแปลน
 *
 * `FloorPlan.shapes[].room` เก็บ**เลขห้องเป็นข้อความ** ไม่ได้ผูกด้วย id
 * เปลี่ยนเลขห้องในหน้า Room Manager แล้วกรอบบนแปลนจึงชี้ไปเลขที่ไม่มีอยู่จริง
 * หน้าจองจะวาดกรอบนั้นเป็นสีเทา "Unassigned" โดยไม่มีอะไรบอกว่าเกิดอะไรขึ้น
 *
 * @param mapping เลขห้องเดิม → เลขห้องใหม่ (เทียบแบบไม่สนตัวพิมพ์ใหญ่เล็ก)
 * @returns ชุดกรอบที่แก้แล้ว หรือ null เมื่อไม่มีอะไรต้องแก้ — ผู้เรียกจะได้ไม่เขียนทับฐานข้อมูลเปล่าๆ
 */
export function renameRoomsInShapes(shapes: PlanShape[], mapping: Map<string, string>): PlanShape[] | null {
  if (!Array.isArray(shapes) || !mapping.size) return null;
  let hit = false;
  const out = shapes.map((s) => {
    const to = mapping.get(String(s.room ?? "").trim().toUpperCase());
    if (!to || to === s.room) return s;
    hit = true;
    return { ...s, room: to };
  });
  return hit ? out : null;
}

/** คู่เดียว — ใช้ตอนแก้ห้องทีละห้องในหน้า Room Manager */
export function renameRoomInShapes(shapes: PlanShape[], from: string, to: string): PlanShape[] | null {
  const a = String(from ?? "").trim().toUpperCase();
  const b = String(to ?? "").trim().toUpperCase();
  if (!a || !b || a === b) return null;
  return renameRoomsInShapes(shapes, new Map([[a, b]]));
}

/**
 * แบบห้องที่เกิดจากการ **รวมห้องติดกัน** (เช่น TYPE 007 + TYPE 008 = ยูนิตเดียว ~100 ตร.ม.)
 *
 * เก็บเป็นรายชื่อแบบที่เอามารวม คั่นด้วย " + " ไม่ใช่ id เพราะแบบห้องอ้างอิงกันด้วยชื่ออยู่แล้ว
 * ทั้งระบบ (Room.type ก็ผูกด้วยชื่อ) และผู้ดูแลระบบอ่านออกทันทีเวลาเปิดดูในฐานข้อมูล
 *
 * **ไม่ใช่ความสัมพันธ์บังคับ** — ยูนิตจริงยังเป็นสองห้องแยกกันจนกว่าจะขายรวมแล้วไปเปลี่ยน
 * Type ของห้องเอง แบบรวมจึงเริ่มต้นด้วยจำนวนห้องที่ใช้ = 0 ซึ่งถูกต้องแล้ว
 */
export const MAX_COMBINE_PARTS = 4;

/** แยกรายชื่อแบบที่เอามารวม — ตัดช่องว่าง ตัดชื่อซ้ำ ตัดค่าว่าง */
export function parseCombines(raw: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of String(raw ?? "").split("+")) {
    const name = part.trim();
    if (!name) continue;
    const k = name.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(name);
    if (out.length >= MAX_COMBINE_PARTS) break;
  }
  return out;
}

/** เก็บกลับเป็นข้อความรูปแบบเดียวกันเสมอ ไม่ว่าผู้ใช้จะพิมพ์มาแบบไหน */
export const formatCombines = (names: string[]): string => names.join(" + ");

/**
 * ตรวจรายชื่อแบบที่เอามารวม เทียบกับแบบที่มีจริงในโครงการ
 *
 * - ต้องมีอย่างน้อย 2 แบบ ไม่งั้นไม่เรียกว่า "รวม"
 * - ห้ามรวมตัวเอง ไม่งั้นจะได้ขนาดเป็นสองเท่าของตัวเองแบบวนไม่จบ
 * - ชื่อที่ไม่มีอยู่จริงในโครงการถูกคืนไว้ใน `unknown` ให้ผู้เรียกตัดสินว่าจะตีกลับหรือเตือน
 */
export function checkCombines(
  names: string[],
  existingTypeNames: string[],
  selfName = "",
): { ok: boolean; unknown: string[]; error?: string } {
  const key = (s: string) => s.trim().toLowerCase();
  const have = new Set(existingTypeNames.map(key));
  const unknown = names.filter((n) => !have.has(key(n)));
  if (!names.length) return { ok: true, unknown: [] };
  if (names.length < 2) return { ok: false, unknown, error: "A combined type needs at least 2 room types" };
  if (selfName && names.some((n) => key(n) === key(selfName))) return { ok: false, unknown, error: "A combined type cannot include itself" };
  if (unknown.length) return { ok: false, unknown, error: `Unknown room type(s): ${unknown.join(", ")}` };
  return { ok: true, unknown: [] };
}

/** รวมขนาดและราคาของแบบที่เอามารวม — ใช้เติมค่าตั้งต้นให้ผู้ดูแลระบบ แก้ทับได้ */
export function combinedTotals(parts: { sqm?: number | null; standardPrice?: number | null }[]): { sqm: number; standardPrice: number } {
  const sum = (pick: (p: { sqm?: number | null; standardPrice?: number | null }) => number | null | undefined) =>
    parts.reduce((t, p) => t + (Number(pick(p)) > 0 ? Number(pick(p)) : 0), 0);
  // ปัดทศนิยมสองตำแหน่ง กัน 38.1 + 44.2 กลายเป็น 82.30000000000001
  return { sqm: Math.round(sum((p) => p.sqm) * 100) / 100, standardPrice: sum((p) => p.standardPrice) };
}

/**
 * เตือนเมื่อเลขห้องที่กำลังจะสร้าง "หน้าตาไม่เหมือน" เลขห้องที่ชั้นนั้นมีอยู่แล้ว
 *
 * เคสจริงที่เจอ: ชั้น 1 ตึก A มีห้อง 101–124 อยู่แล้ว แต่ prefix ของชั้นตั้งไว้เป็น "01"
 * กดปุ่ม Units ทีเดียวได้ห้องใหม่ 0101–0112 โผล่มาซ้อนในหน้า Matrix ราคา 0 ทั้งแถว
 * โดยไม่มีอะไรทักท้วง เพราะเลขไม่ซ้ำกับของเดิมจริงๆ ระบบจึงสร้างให้ตามสั่ง
 *
 * เทียบด้วย "ความยาว" ของเลข เพราะนั่นคือสิ่งที่ต่างกันชัดที่สุดเวลาตั้ง prefix ผิด
 * (101 ยาว 3 · 0101 ยาว 4) คืน null เมื่อไม่มีอะไรน่าสงสัย
 */
export function unitCodeShapeWarning(existingCodes: string[], newCodes: string[]): string | null {
  const clean = (list: string[]) => list.map((c) => String(c ?? "").trim().toUpperCase()).filter(Boolean);
  const have = clean(existingCodes);
  const want = clean(newCodes);
  if (!have.length || !want.length) return null;

  const lengths = (list: string[]) => new Set(list.map((c) => c.length));
  const haveLen = lengths(have);
  const wantLen = lengths(want);
  // ของเดิมยาวไม่เท่ากันอยู่แล้ว ก็ไม่มีมาตรฐานให้เทียบ ไม่ต้องเตือน
  if (haveLen.size !== 1 || wantLen.size !== 1) return null;
  const a = [...haveLen][0];
  const b = [...wantLen][0];
  if (a === b) return null;

  const sample = (list: string[]) => (list.length > 2 ? `${list[0]}–${list[list.length - 1]}` : list.join(", "));
  return `ชั้นนี้มีห้องอยู่แล้ว ${have.length} ห้อง รหัส ${sample(have)} (ยาว ${a} หลัก) แต่รหัสที่จะสร้างคือ ${sample(want)} (ยาว ${b} หลัก) — มักเกิดจากตั้ง prefix ของชั้นผิด ตรวจก่อนสร้าง`;
}
