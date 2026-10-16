/**
 * ราคาต่อตารางเมตร
 *
 * ลูกค้าเทียบห้องข้ามแบบด้วยราคารวมไม่ได้ เพราะขนาดต่างกัน (26 ตร.ม. กับ 76 ตร.ม.)
 * ราคาต่อตารางเมตรเป็นตัวเดียวที่เทียบกันตรงๆ ได้ และเป็นตัวเลขที่เอเจนซี่ถามบ่อยที่สุด
 */

const toNumber = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/[^0-9.-]+/g, ''));
  return Number.isFinite(n) ? n : null;
};

/** ขนาดห้องเป็นตัวเลข — SizeValue มาก่อน แล้วค่อยแกะจากข้อความอย่าง "26 SQ.M" */
export function sizeOf(room: { SizeValue?: unknown; Size?: unknown } | null | undefined): number | null {
  const v = toNumber(room?.SizeValue);
  if (v !== null && v > 0) return v;
  const s = toNumber(room?.Size);
  return s !== null && s > 0 ? s : null;
}

/**
 * @returns บาทต่อตารางเมตร · null เมื่อคำนวณไม่ได้
 *
 * คืน null ไม่ใช่ 0 เพราะ 0 แปลว่า "ฟรี" ซึ่งคนละเรื่องกับ "ไม่รู้ขนาด" หรือ "ยังไม่มีราคา"
 * ถ้าปล่อยเป็น 0 หน้าจอจะโชว์ 0 บาท/ตร.ม. ซึ่งผิดและดูเหมือนข้อมูลจริง
 */
export function pricePerSqm(price: unknown, size: unknown): number | null {
  const p = toNumber(price);
  const s = toNumber(size);
  if (p === null || s === null || p <= 0 || s <= 0) return null;
  return Math.round(p / s);
}

/** ราคาต่อตารางเมตรของห้องหนึ่งห้อง ตามราคาที่ส่งเข้ามา */
export const roomPricePerSqm = (room: { SizeValue?: unknown; Size?: unknown } | null | undefined, price: unknown): number | null =>
  pricePerSqm(price, sizeOf(room));

/** ข้อความสำหรับแสดงผล — "101,500" หรือ "-" เมื่อคำนวณไม่ได้ */
export function formatPricePerSqm(value: number | null): string {
  if (value === null) return '-';
  return new Intl.NumberFormat('th-TH', { style: 'decimal', maximumFractionDigits: 0 }).format(value);
}
