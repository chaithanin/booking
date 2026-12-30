import { describe, expect, it } from 'vitest';
import { planNavSync, readNavState, roomCloseSteps, snapKey, type NavSnap } from './navHistory';

const snap = (o: Partial<NavSnap> = {}): NavSnap => ({ p: 'loveit', b: 'A', f: '3', r: 'ALL', m: null, o: '', ...o });

describe('planNavSync — เมื่อไหร่เพิ่มรายการประวัติ', () => {
  it('ไม่ต่างจากที่บันทึกไว้ → ไม่ทำอะไร', () => {
    expect(planNavSync({ entry: snap(), current: snap(), recentUserInput: true, settling: false })).toBe('none');
  });
  it('ผู้ใช้เพิ่งกดแล้วหน้าเปลี่ยน → push (Back จะกลับหน้าเดิม)', () => {
    expect(planNavSync({ entry: snap(), current: snap({ f: '4' }), recentUserInput: true, settling: false })).toBe('push');
    expect(planNavSync({ entry: snap(), current: snap({ o: 'ql' }), recentUserInput: true, settling: false })).toBe('push');
  });
  it('เปลี่ยนเองโดยไม่มีผู้ใช้กด (โหลดข้อมูลเสร็จ) → แทนที่รายการเดิม ไม่เพิ่มขั้น Back เปล่าๆ', () => {
    expect(planNavSync({ entry: snap({ b: 'ALL' }), current: snap({ b: 'A' }), recentUserInput: false, settling: false })).toBe('replace');
  });
  it('เพิ่งย้อนกลับ/เพิ่งเปิดแอป (settling) แล้วมีค่าเปลี่ยนตาม → แทนที่ ไม่ทิ้งประวัติด้านหน้า (Forward)', () => {
    expect(planNavSync({ entry: snap(), current: snap({ b: 'B' }), recentUserInput: true, settling: true })).toBe('replace');
  });
  it('รายการยังไม่มีสแนปช็อต → แนบให้ด้วยการแทนที่', () => {
    expect(planNavSync({ entry: null, current: snap(), recentUserInput: true, settling: false })).toBe('replace');
  });
});

describe('readNavState / roomCloseSteps', () => {
  it('อ่านสแนปช็อตและความลึกของการเปิดห้องจาก history state', () => {
    expect(readNavState({ nav: snap(), roomDepth: 2 })).toEqual({ nav: snap(), roomDepth: 2 });
    expect(roomCloseSteps({ nav: snap(), roomDepth: 2 })).toBe(2);
  });
  it('ค่าที่ไม่รู้จักหรือผิดรูป = ไม่มีสแนปช็อต ความลึก 0 (ไม่พัง)', () => {
    for (const bad of [null, undefined, 'x', 5, {}, { nav: { p: 1 } }, { roomDepth: -3 }, { roomDepth: 'a' }]) {
      const s = readNavState(bad);
      expect(s.nav).toBeUndefined();
      expect(s.roomDepth).toBe(0);
    }
    expect(roomCloseSteps(null)).toBe(0);
  });
  it('snapKey เท่ากันเมื่อค่าเท่ากัน ต่างกันเมื่อต่างกัน', () => {
    expect(snapKey(snap())).toBe(snapKey(snap()));
    expect(snapKey(snap())).not.toBe(snapKey(snap({ m: 7 })));
    expect(snapKey(null)).toBe('');
  });
});
