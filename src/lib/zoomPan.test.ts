import { describe, expect, it } from 'vitest';
import { clampOffset, clampScale, distance, fitScale, midpoint, zoomAt, zoomPercent, MAX_SCALE, MIN_SCALE } from './zoomPan';

const img = { width: 2000, height: 1000 };
const box = { width: 1000, height: 800 };

describe('fitScale', () => {
  it('ย่อให้พอดีด้านที่คับที่สุด', () => {
    expect(fitScale(img, box)).toBe(0.5); // กว้าง 2000 → 1000
  });

  it('รูปเล็กกว่ากรอบไม่ถูกขยาย เพราะจะเบลอโดยไม่ได้อะไรเพิ่ม', () => {
    expect(fitScale({ width: 400, height: 300 }, box)).toBe(1);
  });

  it('ขนาดที่ยังไม่รู้คืน 1 ไม่ใช่ 0 หรือ Infinity', () => {
    for (const [i, c] of [[{ width: 0, height: 0 }, box], [img, { width: 0, height: 0 }]] as const) {
      expect(fitScale(i, c)).toBe(1);
    }
  });
});

describe('clampScale', () => {
  it('ไม่ให้เกินขอบบนขอบล่าง', () => {
    expect(clampScale(99)).toBe(MAX_SCALE);
    expect(clampScale(0.001)).toBe(MIN_SCALE);
    expect(clampScale(2)).toBe(2);
  });

  it('ค่าที่ไม่ใช่ตัวเลขไม่ทำให้รูปหายไป', () => {
    expect(clampScale(NaN)).toBe(1);
  });
});

describe('zoomAt', () => {
  it('ซูมที่กลางกรอบพอดี offset ไม่ขยับ', () => {
    const got = zoomAt({ x: 0, y: 0 }, 1, 2, { x: 500, y: 400 }, box);
    expect(got).toEqual({ x: 0, y: 0 });
  });

  it('จุดที่ชี้ต้องอยู่ที่เดิมหลังซูม', () => {
    const anchor = { x: 800, y: 200 };
    const from = 1;
    const to = 2;
    const o0 = { x: 0, y: 0 };
    const o1 = zoomAt(o0, from, to, anchor, box);
    const center = { x: box.width / 2, y: box.height / 2 };
    // ตำแหน่งในรูปของจุดที่ชี้ (เทียบศูนย์กลางรูป) ต้องวาดลงจอที่เดิม
    const m = { x: (anchor.x - center.x - o0.x) / from, y: (anchor.y - center.y - o0.y) / from };
    expect(center.x + o1.x + m.x * to).toBeCloseTo(anchor.x, 6);
    expect(center.y + o1.y + m.y * to).toBeCloseTo(anchor.y, 6);
  });

  it('scale เดิมเป็นศูนย์ไม่ทำให้ได้ NaN', () => {
    expect(zoomAt({ x: 5, y: 5 }, 0, 2, { x: 0, y: 0 }, box)).toEqual({ x: 5, y: 5 });
  });
});

describe('clampOffset', () => {
  it('รูปเล็กกว่ากรอบถูกตรึงไว้กลางกรอบ', () => {
    expect(clampOffset({ x: 300, y: 300 }, img, 0.1, box)).toEqual({ x: 0, y: 0 });
  });

  it('รูปใหญ่กว่ากรอบเลื่อนได้เท่าส่วนที่ล้นข้างละครึ่ง', () => {
    // กว้าง 2000×1 = 2000 ล้นกรอบ 1000 → เลื่อนได้ ±500
    expect(clampOffset({ x: 9999, y: 0 }, img, 1, box).x).toBe(500);
    expect(clampOffset({ x: -9999, y: 0 }, img, 1, box).x).toBe(-500);
  });

  it('อยู่ในขอบเขตแล้วไม่ถูกแก้', () => {
    expect(clampOffset({ x: 100, y: 50 }, img, 1, box)).toEqual({ x: 100, y: 50 });
  });
});

describe('distance / midpoint', () => {
  it('ระยะสองนิ้ว', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });

  it('จุดกึ่งกลางสองนิ้ว', () => {
    expect(midpoint({ x: 0, y: 0 }, { x: 10, y: 4 })).toEqual({ x: 5, y: 2 });
  });
});

describe('zoomPercent', () => {
  it('แสดงเป็นเปอร์เซ็นต์ของขนาดจริง', () => {
    expect(zoomPercent(1)).toBe('100%');
    expect(zoomPercent(0.335)).toBe('34%');
  });
});
