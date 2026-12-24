/**
 * โควตาห้องชุด: Thai (TC+TQ) 51% / Foreign (FQ) 49% ตามพื้นที่ (ตร.ม.)
 *
 * ที่นี่เป็นที่เดียวที่ตัดสินว่า "ห้องไหนนับเข้าโควตา" — หัว Matrix, Dashboard และการตรวจตอนจองฝั่งเซิร์ฟเวอร์
 * ใช้ตัวเดียวกัน (ไฟล์นี้ไม่พึ่งอะไรเลย ทั้งหน้าเว็บและ server import ได้)
 *
 * กติกา:
 *  - ห้องที่ "ไม่ว่าง" ทุกสถานะนับเข้าโควตา: Reserved, Pending, Waiting Payment, Booked(ขายแล้ว) — ไม่ใช่เฉพาะที่ขายแล้ว
 *  - นับจากสถานะปัจจุบันของห้องแต่ละห้อง "ทุกครั้งที่คำนวณ" ไม่มีตัวนับที่เก็บไว้ จึงไม่มีทางนับซ้ำ:
 *      จอง → ขาย (ห้องเดิม สถานะเปลี่ยน) = นับห้องนั้นห้องเดียว,
 *      ยกเลิก (กลับเป็น Available) = หลุดจากโควตาทันที
 *  - ห้องว่าง (Available) ไม่นับ ยกเว้นห้องที่กำลังจะจอง (pending) และยังไม่ได้นับอยู่แล้ว
 */
export const FQ_LIMIT_PERCENT = 49;
export const THAI_LIMIT_PERCENT = 100 - FQ_LIMIT_PERCENT;

/** ห้องที่ไม่ว่างแล้ว (จอง/รอชำระ/ขายแล้ว) นับเข้าโควตา */
export const countsTowardQuota = (status: unknown): boolean => String(status ?? '').trim() !== 'Available';

export type QuotaKind = 'FQ' | 'THAI';

/** FQ / Foreigner → FQ · TC / TQ / Thai / Thai Company → THAI · ว่างหรือไม่รู้จัก → null */
export function quotaKindOf(quota: unknown): QuotaKind | null {
  const q = String(quota ?? '').toUpperCase().trim();
  if (!q) return null;
  if (q === 'FQ' || q.includes('FOREIGN')) return 'FQ';
  if (q === 'TC' || q === 'TQ' || q.includes('THAI')) return 'THAI';
  return null;
}

export type QuotaRoom = { Status?: unknown; Quota?: unknown; SizeValue?: unknown; Size?: unknown; Room?: unknown; Project?: unknown };

/** พื้นที่ห้อง (ตร.ม.) — SizeValue มาก่อน ไม่มีก็แกะจากข้อความอย่าง "26.5 SQ.M" */
export function roomArea(room: Pick<QuotaRoom, 'SizeValue' | 'Size'> | null | undefined): number {
  const v = Number(room?.SizeValue);
  if (Number.isFinite(v) && v > 0) return v;
  const s = parseFloat(String(room?.Size ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(s) && s > 0 ? s : 0;
}

export type QuotaSummary = {
  totalArea: number;
  /** พื้นที่ของห้องที่ไม่ว่าง แยกตามโควตา */
  fqArea: number;
  thaiArea: number;
  /** ห้องที่ไม่ว่างแต่ยังไม่ได้กำหนดโควตา (ไม่เข้าทั้งสองฝั่ง) — ใช้เตือนว่าตัวเลขอาจต่ำกว่าจริง */
  unassignedArea: number;
  unassignedUnits: number;
  fqUnits: number;
  thaiUnits: number;
  fqPercent: number;
  thaiPercent: number;
  fqLimit: number;
  thaiLimit: number;
  /** เหลืออีกเท่าไรก่อนชนเพดาน (ไม่ติดลบ) */
  fqRemainingPercent: number;
  thaiRemainingPercent: number;
  fqRemainingArea: number;
  thaiRemainingArea: number;
  fqFull: boolean;
  thaiFull: boolean;
};

/**
 * @param rooms    ห้องทั้งหมดที่อยู่ในขอบเขตโควตาเดียวกัน (โครงการเดียว)
 * @param pending  ห้องที่กำลังจะถูกจอง — นับเพิ่มก็ต่อเมื่อห้องนั้นยังไม่ได้ถูกนับ (ไม่ว่างอยู่แล้ว = ข้าม) กันนับซ้ำ
 */
export function computeQuota(rooms: QuotaRoom[], pending: QuotaRoom[] = []): QuotaSummary {
  let totalArea = 0, fqArea = 0, thaiArea = 0, unassignedArea = 0, fqUnits = 0, thaiUnits = 0, unassignedUnits = 0;
  const add = (r: QuotaRoom) => {
    const area = roomArea(r);
    const kind = quotaKindOf(r.Quota);
    if (kind === 'FQ') { fqArea += area; fqUnits++; }
    else if (kind === 'THAI') { thaiArea += area; thaiUnits++; }
    else { unassignedArea += area; unassignedUnits++; }
  };
  for (const r of rooms) {
    totalArea += roomArea(r);
    if (countsTowardQuota(r.Status)) add(r);
  }
  for (const r of pending) {
    if (countsTowardQuota(r.Status)) continue; // นับอยู่แล้วในรายการห้อง (ถ้าอยู่ในขอบเขต) หรือไม่ใช่ห้องว่าง — ไม่บวกซ้ำ
    if (quotaKindOf(r.Quota) === null) continue; // ยังไม่รู้ว่าเป็นโควตาไหน
    add(r);
  }
  const pct = (a: number) => (totalArea > 0 ? (a / totalArea) * 100 : 0);
  const fqPercent = pct(fqArea);
  const thaiPercent = pct(thaiArea);
  return {
    totalArea, fqArea, thaiArea, unassignedArea, unassignedUnits, fqUnits, thaiUnits,
    fqPercent, thaiPercent, fqLimit: FQ_LIMIT_PERCENT, thaiLimit: THAI_LIMIT_PERCENT,
    fqRemainingPercent: Math.max(0, FQ_LIMIT_PERCENT - fqPercent),
    thaiRemainingPercent: Math.max(0, THAI_LIMIT_PERCENT - thaiPercent),
    fqRemainingArea: Math.max(0, (totalArea * FQ_LIMIT_PERCENT) / 100 - fqArea),
    thaiRemainingArea: Math.max(0, (totalArea * THAI_LIMIT_PERCENT) / 100 - thaiArea),
    fqFull: fqPercent >= FQ_LIMIT_PERCENT,
    thaiFull: thaiPercent >= THAI_LIMIT_PERCENT,
  };
}
