import { describe, expect, it } from 'vitest';
import { formatPricePerSqm, pricePerSqm, roomPricePerSqm, sizeOf } from './pricePerSqm';

describe('sizeOf', () => {
  it('ใช้ SizeValue ก่อน', () => {
    expect(sizeOf({ SizeValue: 26, Size: '99' })).toBe(26);
  });

  it('ไม่มี SizeValue ก็แกะจากข้อความได้', () => {
    expect(sizeOf({ Size: '26 SQ.M' })).toBe(26);
    expect(sizeOf({ Size: '35.72' })).toBe(35.72);
  });

  it('ขนาดศูนย์หรือว่างถือว่าไม่รู้ ไม่ใช่ศูนย์', () => {
    for (const r of [{ SizeValue: 0 }, { Size: '' }, {}, null, undefined]) {
      expect(sizeOf(r as never), JSON.stringify(r)).toBeNull();
    }
  });
});

describe('pricePerSqm', () => {
  it('หารแล้วปัดเป็นบาทถ้วน', () => {
    expect(pricePerSqm(2627118, 26)).toBe(101043);
    expect(pricePerSqm(8180260, 76)).toBe(107635);
  });

  it('รับตัวเลขที่มาเป็นข้อความพร้อมเครื่องหมายคั่นหลักพัน', () => {
    expect(pricePerSqm('2,627,118', '26')).toBe(101043);
  });

  it('ไม่มีราคาหรือไม่รู้ขนาด ต้องคืน null ไม่ใช่ 0 — ไม่งั้นหน้าจอโชว์ 0 บาท/ตร.ม. เหมือนเป็นข้อมูลจริง', () => {
    expect(pricePerSqm(0, 26)).toBeNull();
    expect(pricePerSqm(2627118, 0)).toBeNull();
    expect(pricePerSqm(null, 26)).toBeNull();
    expect(pricePerSqm(2627118, undefined)).toBeNull();
    expect(pricePerSqm('-', '26')).toBeNull();
  });

  it('ค่าติดลบไม่ถือว่าเป็นราคา', () => {
    expect(pricePerSqm(-100, 26)).toBeNull();
  });
});

describe('roomPricePerSqm', () => {
  it('คิดจากขนาดของห้องกับราคาที่ส่งเข้ามา', () => {
    expect(roomPricePerSqm({ SizeValue: 26 }, 2627118)).toBe(101043);
  });

  it('ห้องที่ยังไม่มีขนาดคืน null', () => {
    expect(roomPricePerSqm({ SizeValue: 0 }, 2627118)).toBeNull();
  });
});

describe('formatPricePerSqm', () => {
  it('ใส่เครื่องหมายคั่นหลักพัน', () => {
    expect(formatPricePerSqm(101043)).toBe('101,043');
  });

  it('คำนวณไม่ได้แสดงขีด เหมือนช่องราคาอื่นในหน้าจอ', () => {
    expect(formatPricePerSqm(null)).toBe('-');
  });
});
