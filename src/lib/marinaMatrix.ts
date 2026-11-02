import { parseRoomCode } from "./utils";

/**
 * Building Matrix ของ MARINA GOLDEN BAY – VICTORIA (หน้า ALL) — จัดห้องเป็นรูปทรงอาคารตามผัง Pricelist & Matrix
 *   ฝั่งซ้าย  = JOMTIEN VIEW ห้อง 15 → 28 (28 ติดแกนลิฟต์)      ฝั่งขวา = PATTAYA VIEW ห้อง 01 → 14 (01 ติดแกนลิฟต์)
 *   แถว = ชั้น 50 (บน) → 1 (ล่าง); 27-28 = สระว่ายน้ำ, 4-5 = ล็อบบี้/ส่วนกลาง, 1-3 = ที่จอดรถ
 *   ชั้นที่แคบกว่าชั้นล่างจะมี GARDEN (ดาดฟ้าของห้องชั้นล่าง) ที่ช่องถัดจากห้องนอกสุด — คำนวณจากข้อมูลจริง ไม่ต้องกำหนดเอง
 *   ห้องรวม (Room "622-623" หรือ Note "Combined unit 602 - 603") แสดงเป็นช่องเดียวกว้าง 2 ช่อง
 *   ห้องที่ถูกปิด (ถูกกลืนไปกับห้องรวมแล้ว) ไม่แย่งช่องของห้องรวม — ลงได้เฉพาะช่องที่ยังว่าง
 */
export const MARINA_LEFT_UNITS = [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28]; // เรียงจากนอกสุด → แกนลิฟต์
export const MARINA_RIGHT_UNITS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]; // เรียงจากแกนลิฟต์ → นอกสุด
export const MARINA_TOP_FLOOR = 50;

export type MatrixStatus = "AVAILABLE" | "HOLDING" | "RESERVED" | "BOOKED" | "SOLD" | "INACTIVE";

export type MatrixCell =
  | { kind: "unit"; rooms: any[]; code: string; units: number[]; span: number; size: number; price: number; status: MatrixStatus }
  | { kind: "garden" }
  | { kind: "covered" }
  | { kind: "empty" };

export interface MatrixRow {
  key: string;
  label: string;
  kind: "units" | "pool" | "facilities" | "parking";
  floors: number[];
  left: MatrixCell[]; // ยาว 14 ตามลำดับ MARINA_LEFT_UNITS
  right: MatrixCell[]; // ยาว 14 ตามลำดับ MARINA_RIGHT_UNITS
  core: string; // ป้ายช่องกลาง (ลิฟต์/ล็อบบี้/สกายเลานจ์)
}

const SPECIAL_ROWS: { from: number; to: number; kind: MatrixRow["kind"]; label: string; core: string }[] = [
  { from: 27, to: 28, kind: "pool", label: "27-28", core: "ELEVATOR" },
  { from: 4, to: 5, kind: "facilities", label: "4-5", core: "" },
  { from: 3, to: 3, kind: "parking", label: "3", core: "ELEVATOR" },
  { from: 2, to: 2, kind: "parking", label: "2", core: "" },
  { from: 1, to: 1, kind: "parking", label: "1", core: "" },
];

const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
  return isNaN(n) ? 0 : n;
};

/** เลขยูนิตทั้งหมดของห้อง: "622-623" → [22, 23]; Note "Combined unit 602 - 603" → [2, 3]; ปกติ → [unit] */
export function marinaUnitsOf(room: any): number[] {
  const code = String(room?.Room ?? "").toUpperCase();
  const parts = code.split(/\s*[-/]\s*/).map((p) => p.replace(/[^0-9]/g, "")).filter(Boolean);
  if (parts.length > 1) return parts.map((p) => parseInt(p.slice(-2), 10)).filter((n) => !isNaN(n));
  const note = String(room?.Note ?? "");
  const m = note.match(/combined\s*units?\s*[:\-]?\s*([0-9]{3,4}(?:\s*[-,&]\s*[0-9]{3,4})+)/i);
  if (m) {
    const own = { floor: marinaFloorOf(room), unit: parseRoomCode(room).unit };
    const units = m[1].split(/\s*[-,&]\s*/).map((p) => ({ floor: parseInt(p.slice(0, -2), 10), unit: parseInt(p.slice(-2), 10) }));
    if (units.every((u) => u.floor === own.floor) && units.some((u) => u.unit === own.unit)) return units.map((u) => u.unit);
  }
  const { unit } = parseRoomCode(room);
  return unit ? [unit] : [];
}

/** ชั้นของห้อง — ห้องรวม "4926 - 4927 - 4928" ใช้รหัสแรก (parseRoomCode ตรงๆ จะอ่านตัวเลขทั้งหมดติดกัน) */
export function marinaFloorOf(room: any): number {
  const first = String(room?.Room ?? "").split(/\s*[-/]\s*/)[0];
  return parseRoomCode({ ...room, Room: first }).floor;
}

const emptyRow = (): MatrixCell[] => Array.from({ length: 14 }, () => ({ kind: "empty" } as MatrixCell));

/** สถานะที่ใช้แสดง: Booked → SOLD, Reserved → RESERVED, Pending → HOLDING, Waiting Payment → BOOKED, อื่นๆ → AVAILABLE */
export function matrixStatusLabel(status: string): MatrixStatus {
  const s = String(status || "").toLowerCase();
  if (s === "booked" || s === "sold") return "SOLD";
  if (s === "reserved") return "RESERVED";
  if (s === "pending") return "HOLDING";
  if (s === "waiting payment") return "BOOKED";
  return "AVAILABLE";
}

/**
 * คำที่บอกว่าห้องถูกปิด ไม่ใช่ยูนิตที่ขายอยู่ — ครอบคลุมการสะกดผิดที่มีในข้อมูลจริง
 * ("NO ACTICE", "NO ACTVE") แต่ไม่ไปจับคำอย่าง "NO ACTION REQUIRED"
 *
 * **ต้องอยู่ต้นแท็ก** หมายเหตุคั่นแท็กด้วย "|" และส่วนใหญ่เป็นเงื่อนไขการขายที่พิมพ์เอง
 * เช่น "Free 1 year Maintenance fee" ซึ่งต้องไม่ถูกตีว่าเป็นห้องปิด
 */
const INACTIVE_WORD = /^(?:(?:NO\s*ACT(?:IVE|ICE|VE)?|NOT\s*ACTIVE|IN\s*ACTIVE|BLOCKED)\b|MAINTENANCE(?:$|\s*[-–—:;,.()/]))/i;

/**
 * ห้องนี้ถูกปิด ไม่ขายแล้วใช่ไหม
 *
 * ที่มา: การรวมห้องตาม Mango (2 พ.ย. 2026) ไม่ลบห้องที่ถูกกลืนทิ้ง เพื่อไม่ให้ประวัติหาย
 * ฐานข้อมูลจึงมีทั้งห้องรวม "2024-2025" และห้องเดิม "2025" ที่ปิดไว้ และก่อนหน้านั้น
 * ยังมีห้องที่คนทำเครื่องหมายไว้ในรหัสห้องเองอีก 7 ห้อง ("907 NO ACTICE", "2005- NO ACTIVE")
 * ห้องกลุ่มนี้ชี้ไปที่ช่องเดียวกับห้องรวม ถ้าปล่อยให้แย่งช่องกัน แถวนั้นจะกว้างเกิน 14 ช่อง
 * และตารางเบี้ยวทั้งอาคาร (ช่อง covered ไม่พิมพ์ <td> ส่วนช่องห้องพิมพ์ <td> ที่กิน span)
 *
 * ดูทั้งหมายเหตุ (กติกาเดียวกับ unifiedStatus ฝั่งเซิร์ฟเวอร์) และรหัสห้อง
 */
export function isInactiveMarinaRoom(room: any): boolean {
  const tags = String(room?.Note ?? "").split("|").map((t) => t.trim()).filter(Boolean);
  return tags.some((t) => INACTIVE_WORD.test(t)) || /[\s\-–—(]+(?:NO|NOT|IN)\s*ACT/i.test(String(room?.Room ?? ""));
}

function placeRooms(floorRooms: any[]): { left: MatrixCell[]; right: MatrixCell[] } {
  const left = emptyRow();
  const right = emptyRow();
  // รวมห้องที่เป็นยูนิตเดียวกัน (ห้องรวม) เข้าเป็นช่องเดียว
  const groups = new Map<string, { rooms: any[]; units: Set<number> }>();
  for (const r of floorRooms) {
    const units = marinaUnitsOf(r);
    if (!units.length) continue;
    const key = units.length > 1 ? `c:${[...units].sort((a, b) => a - b).join("-")}` : `u:${units[0]}`;
    const g = groups.get(key) || { rooms: [], units: new Set<number>() };
    g.rooms.push(r);
    units.forEach((u) => g.units.add(u));
    groups.set(key, g);
  }
  /**
   * ลำดับการลงช่อง — สำคัญ เพราะห้องที่ถูกกลืนชี้ไปที่ช่องเดียวกับห้องรวมที่กลืนมัน
   *   1. ห้องรวม (กินหลายช่อง) ต้องได้ช่องของตัวเองก่อน ไม่งั้นถูกห้องเดี่ยวแย่งไปแล้วลงไม่ได้
   *   2. ห้องเดี่ยวที่ยังขายอยู่
   *   3. ห้องที่ถูกปิด — ลงได้เฉพาะช่องที่ยังว่างจริง (ของห้องรวมจึงไม่ถูกทับ)
   */
  const ordered = [...groups.values()].sort((a, b) => rankOf(a) - rankOf(b));
  for (const g of ordered) {
    const units = [...g.units].sort((a, b) => a - b);
    const side = units[0] <= 14 ? right : left;
    const order = units[0] <= 14 ? MARINA_RIGHT_UNITS : MARINA_LEFT_UNITS;
    const idxs = units.map((u) => order.indexOf(u)).filter((i) => i >= 0).sort((a, b) => a - b);
    if (!idxs.length) continue;
    const first = idxs[0];
    const span = idxs[idxs.length - 1] - first + 1;
    // ทุกช่องที่จะกินต้องว่างทั้งแถบ ไม่ใช่แค่ช่องแรก — ทับช่อง covered ของห้องรวม
    // จะทำให้แถวนั้นพิมพ์ <td> เกิน 14 ช่อง และตารางเบี้ยวทั้งอาคาร
    let free = true;
    for (let i = first; i < first + span; i++) if (side[i].kind !== "empty") { free = false; break; }
    if (!free) continue; // ชนกับห้องอื่น — ข้าม (ห้องที่ถูกกลืน หรือข้อมูลซ้ำ)
    const rooms = g.rooms;
    const primary = rooms[0];
    const size = rooms.length > 1 ? rooms.reduce((s, r) => s + num(r.Size ?? r.SizeValue), 0) : num(primary.Size ?? primary.SizeValue);
    const price = rooms.length > 1 ? rooms.reduce((s, r) => s + num(r.Price ?? r.PriceTC), 0) : num(primary.Price ?? primary.PriceTC);
    // สถานะของช่องรวม: ถ้ามีห้องใดขายแล้ว/จอง ใช้สถานะที่ "ไปไกลที่สุด"
    const rank = { AVAILABLE: 0, HOLDING: 1, RESERVED: 2, BOOKED: 3, SOLD: 4 } as const;
    const status: MatrixStatus = rooms.every(isInactiveMarinaRoom)
      ? "INACTIVE"
      : rooms.filter((r) => !isInactiveMarinaRoom(r)).map((r) => matrixStatusLabel(r.Status)).sort((a, b) => rank[b as keyof typeof rank] - rank[a as keyof typeof rank])[0];
    const code = rooms.length > 1 ? rooms.map((r) => String(r.Room)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(" - ") : String(primary.Room);
    side[first] = { kind: "unit", rooms, code, units, span, size, price, status };
    for (let i = first + 1; i < first + span; i++) side[i] = { kind: "covered" };
  }
  return { left, right };
}

/** ลำดับความสำคัญในการแย่งช่อง: ห้องรวม → ห้องเดี่ยวที่ขายอยู่ → ห้องที่ถูกปิด */
const rankOf = (g: { rooms: any[]; units: Set<number> }): number => {
  if (g.rooms.every(isInactiveMarinaRoom)) return 2;
  return g.units.size > 1 ? 0 : 1;
};

/** ดัชนีช่องนอกสุดที่มีห้อง (-1 = ไม่มี) — ฝั่งซ้ายนอกสุดคือดัชนีต่ำสุด, ฝั่งขวานอกสุดคือดัชนีสูงสุด */
const outerIndex = (cells: MatrixCell[], side: "left" | "right"): number => {
  const filled = cells.map((c, i) => (c.kind === "unit" || c.kind === "covered" ? i : -1)).filter((i) => i >= 0);
  if (!filled.length) return -1;
  return side === "left" ? Math.min(...filled) : Math.max(...filled);
};

/** สร้างตารางทั้งอาคารจากห้อง Marina ทั้งหมด */
export function buildMarinaMatrix(rooms: any[]): MatrixRow[] {
  const byFloor = new Map<number, any[]>();
  for (const r of rooms) {
    const floor = marinaFloorOf(r);
    if (!floor || floor > 99) continue; // ชั้นเกิน 99 = รหัสอ่านไม่ออก
    byFloor.set(floor, [...(byFloor.get(floor) || []), r]);
  }
  const topFloor = Math.max(MARINA_TOP_FLOOR, ...byFloor.keys());
  const rows: MatrixRow[] = [];
  const unitRows = new Map<number, MatrixRow>();
  for (let f = topFloor; f >= 1; f--) {
    // แถวพิเศษ (สระ/ส่วนกลาง/ที่จอดรถ) ใช้เฉพาะเมื่อชั้นนั้นไม่มีห้องในระบบ — ถ้ามีห้องให้แสดงเป็นแถวห้องตามปกติ
    const special = SPECIAL_ROWS.find((s) => f >= s.from && f <= s.to && !Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i).some((x) => (byFloor.get(x) || []).length));
    if (special) {
      if (f === special.to) rows.push({ key: special.label, label: special.label, kind: special.kind, floors: Array.from({ length: special.to - special.from + 1 }, (_, i) => special.from + i), left: emptyRow(), right: emptyRow(), core: special.core });
      continue;
    }
    const { left, right } = placeRooms(byFloor.get(f) || []);
    const row: MatrixRow = { key: String(f), label: String(f), kind: "units", floors: [f], left, right, core: f === topFloor ? "SKY LOUNGE" : "" };
    rows.push(row);
    unitRows.set(f, row);
  }
  // GARDEN: ชั้นที่แคบกว่าชั้นล่างถัดไป → ช่องถัดจากห้องนอกสุดของชั้นนี้ (บนหลังคาห้องชั้นล่าง)
  for (const [f, row] of unitRows) {
    const below = unitRows.get(f - 1);
    if (!below) continue;
    const lo = outerIndex(row.left, "left"), loBelow = outerIndex(below.left, "left");
    if (lo >= 0 && loBelow >= 0 && loBelow < lo && row.left[lo - 1].kind === "empty") row.left[lo - 1] = { kind: "garden" };
    const ro = outerIndex(row.right, "right"), roBelow = outerIndex(below.right, "right");
    if (ro >= 0 && roBelow >= 0 && roBelow > ro && row.right[ro + 1].kind === "empty") row.right[ro + 1] = { kind: "garden" };
  }
  return rows;
}

/**
 * สรุปจำนวนตามสถานะ (นับเป็นห้องในฐานข้อมูล ไม่ใช่ช่อง)
 * ห้องที่ถูกปิดนับแยกเป็น INACTIVE ไม่ไปโป่งยอด "จอง" — Marina มี 22 ห้องที่ถูกกลืนไปแล้ว
 * ซึ่งเก็บสถานะเป็น Reserved ไว้เพื่อให้กดจองไม่ได้ ไม่ใช่เพราะมีคนจองจริง
 */
export function summarizeMatrix(rooms: any[]): Record<MatrixStatus, number> {
  const out: Record<MatrixStatus, number> = { AVAILABLE: 0, HOLDING: 0, RESERVED: 0, BOOKED: 0, SOLD: 0, INACTIVE: 0 };
  for (const r of rooms) out[isInactiveMarinaRoom(r) ? "INACTIVE" : matrixStatusLabel(r.Status)]++;
  return out;
}
