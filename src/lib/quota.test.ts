import { describe, expect, it } from 'vitest';
import { computeQuota, countsTowardQuota, quotaKindOf, roomArea, FQ_LIMIT_PERCENT, THAI_LIMIT_PERCENT } from './quota';

const r = (Room: string, Status: string, Quota: string | undefined, SizeValue: number) => ({ Room, Status, Quota, SizeValue });

describe('countsTowardQuota', () => {
  it('ทุกสถานะที่ไม่ว่างนับเข้าโควตา ไม่ใช่เฉพาะที่ขายแล้ว', () => {
    for (const s of ['Reserved', 'Pending', 'Waiting Payment', 'Booked']) expect(countsTowardQuota(s), s).toBe(true);
    expect(countsTowardQuota('Available')).toBe(false);
  });
});

describe('quotaKindOf', () => {
  it('รู้จักรหัสและชื่อเต็มของทั้งสองโควตา', () => {
    for (const q of ['FQ', 'fq', 'Foreigner', 'FOREIGN QUOTA']) expect(quotaKindOf(q), q).toBe('FQ');
    for (const q of ['TC', 'TQ', 'Thai', 'Thai Company', 'tq']) expect(quotaKindOf(q), q).toBe('THAI');
    for (const q of ['', null, undefined, 'XX']) expect(quotaKindOf(q), String(q)).toBeNull();
  });
});

describe('roomArea', () => {
  it('SizeValue มาก่อน แล้วแกะจากข้อความ ไม่รู้ = 0', () => {
    expect(roomArea({ SizeValue: 30, Size: '99' })).toBe(30);
    expect(roomArea({ Size: '26.5 SQ.M' })).toBe(26.5);
    expect(roomArea({})).toBe(0);
    expect(roomArea(null)).toBe(0);
  });
});

describe('computeQuota', () => {
  // ทั้งโครงการ 1,000 ตร.ม. = 10 ห้อง × 100
  const base = () => [
    ...Array.from({ length: 4 }, (_, i) => r(`F${i}`, 'Booked', 'FQ', 100)),      // ขายแล้ว FQ 400 = 40%
    ...Array.from({ length: 2 }, (_, i) => r(`T${i}`, 'Booked', 'TQ', 100)),      // ขายแล้ว TQ 200
    r('R1', 'Reserved', 'FQ', 100),                                               // จอง FQ
    r('R2', 'Reserved', 'TC', 100),                                               // จอง TC
    r('W1', 'Waiting Payment', 'TQ', 100),
    r('A1', 'Available', undefined, 100),
  ];

  it('นับ Reserved / Waiting Payment รวมกับ Booked แยก Thai และ Foreign', () => {
    const q = computeQuota(base());
    expect(q.totalArea).toBe(1000);
    expect(q.fqArea).toBe(500);          // 4 ขายแล้ว + 1 จอง
    expect(q.thaiArea).toBe(400);        // 2 TQ ขายแล้ว + TC จอง + TQ รอชำระ
    expect(q.fqUnits).toBe(5);
    expect(q.thaiUnits).toBe(4);
    expect(q.fqPercent).toBeCloseTo(50);
    expect(q.thaiPercent).toBeCloseTo(40);
  });

  it('นับเฉพาะที่ขายแล้ว (วิธีเดิมของ Dashboard) จะต่ำกว่า — ตัวเลขใหม่ต้องมากกว่า', () => {
    const soldOnly = computeQuota(base().filter((x) => x.Status === 'Booked'));
    const all = computeQuota(base());
    expect(soldOnly.fqArea).toBe(400);
    expect(all.fqArea).toBeGreaterThan(soldOnly.fqArea);
  });

  it('คำนวณส่วนที่เหลือและเพดาน 49 / 51', () => {
    expect(FQ_LIMIT_PERCENT).toBe(49);
    expect(THAI_LIMIT_PERCENT).toBe(51);
    const q = computeQuota([r('a', 'Reserved', 'FQ', 100), r('b', 'Available', undefined, 300), r('c', 'Booked', 'TQ', 100)]);
    // total 500: FQ 100 = 20% → เหลือ 29%, Thai 100 = 20% → เหลือ 31%
    expect(q.fqRemainingPercent).toBeCloseTo(29);
    expect(q.thaiRemainingPercent).toBeCloseTo(31);
    expect(q.fqRemainingArea).toBeCloseTo(145);
    expect(q.fqFull).toBe(false);
  });

  it('ถึงเพดานแล้ว remaining = 0 (ไม่ติดลบ) และธง full เปิด', () => {
    const q = computeQuota([r('a', 'Booked', 'FQ', 60), r('b', 'Available', undefined, 40)]);
    expect(q.fqPercent).toBeCloseTo(60);
    expect(q.fqRemainingPercent).toBe(0);
    expect(q.fqRemainingArea).toBe(0);
    expect(q.fqFull).toBe(true);
  });

  it('จอง → ขาย: ห้องเดิมเปลี่ยนสถานะ นับห้องเดียว ไม่นับซ้ำ', () => {
    const before = computeQuota([r('X', 'Reserved', 'FQ', 100), r('Y', 'Available', undefined, 100)]);
    const after = computeQuota([r('X', 'Booked', 'FQ', 100), r('Y', 'Available', undefined, 100)]);
    expect(before.fqArea).toBe(100);
    expect(after.fqArea).toBe(100);
    expect(after.fqUnits).toBe(1);
  });

  it('ยกเลิกการจอง: กลับเป็น Available แล้วหลุดจากโควตาทันที', () => {
    const reserved = computeQuota([r('X', 'Reserved', 'FQ', 100), r('Y', 'Available', undefined, 100)]);
    const cancelled = computeQuota([r('X', 'Available', '', 100), r('Y', 'Available', undefined, 100)]);
    expect(reserved.fqPercent).toBeCloseTo(50);
    expect(cancelled.fqPercent).toBe(0);
    expect(cancelled.fqUnits).toBe(0);
  });

  it('ห้องที่กำลังจะจอง (pending) บวกเพิ่มได้ครั้งเดียว และไม่บวกซ้ำถ้านับอยู่แล้ว', () => {
    const rooms = [r('X', 'Reserved', 'FQ', 100), r('Y', 'Available', undefined, 100)];
    expect(computeQuota(rooms, [r('Y', 'Available', 'FQ', 100)]).fqArea).toBe(200);
    // X ถูกนับอยู่แล้ว (Reserved) → ใส่ใน pending อีกก็ไม่เพิ่ม
    expect(computeQuota(rooms, [r('X', 'Reserved', 'FQ', 100)]).fqArea).toBe(100);
    // pending ที่ยังไม่รู้โควตาไม่ถูกนับเดา
    expect(computeQuota(rooms, [r('Y', 'Available', '', 100)]).fqArea).toBe(100);
  });

  it('ห้องไม่ว่างที่ยังไม่กำหนดโควตา ไม่เข้าทั้งสองฝั่งแต่รายงานแยกไว้เตือน', () => {
    const q = computeQuota([r('a', 'Reserved', '', 80), r('b', 'Booked', undefined, 20), r('c', 'Available', undefined, 100)]);
    expect(q.fqArea).toBe(0);
    expect(q.thaiArea).toBe(0);
    expect(q.unassignedUnits).toBe(2);
    expect(q.unassignedArea).toBe(100);
  });

  it('ไม่มีห้อง/ไม่มีพื้นที่ = 0% ไม่หารศูนย์', () => {
    const q = computeQuota([]);
    expect(q.fqPercent).toBe(0);
    expect(q.thaiPercent).toBe(0);
    expect(q.fqRemainingPercent).toBe(49);
    expect(Number.isNaN(q.fqPercent)).toBe(false);
  });
});
