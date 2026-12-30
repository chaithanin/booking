/**
 * ประวัติการเปิดหน้า (ปุ่ม Back / Forward ของเบราว์เซอร์และปุ่มย้อนกลับของมือถือ)
 *
 * เดิมแอปเป็นหน้าเดียว: แท็บโครงการ / อาคาร / ชั้น อยู่ในหน่วยความจำอย่างเดียว และเปิดห้องแล้ว "แทนที่" URL
 * ไม่ได้เพิ่มรายการในประวัติ ปุ่มย้อนกลับจึงข้ามทุกอย่างที่ผู้ใช้เพิ่งทำ ไปออกนอกแอป/หน้าอื่น
 *
 * หลักคิด: ทุกครั้งที่ผู้ใช้ "ไปหน้าใหม่" (เลือกโครงการ/อาคาร/ชั้น, เปิดหน้ารายงาน/ใบเสนอราคา, เปิดห้อง)
 * เพิ่มรายการประวัติหนึ่งรายการ พร้อมแนบสแนปช็อตของหน้านั้น — กด Back แล้วคืนค่าจากสแนปช็อต
 * ส่วนที่เปลี่ยนเอง (โหลดข้อมูลเสร็จแล้วเลือกอาคารแรกให้) ให้เขียนทับรายการเดิม ไม่เพิ่มขั้นให้กด Back เปล่าๆ
 */
export interface NavSnap {
  /** แท็บโครงการ */
  p: string;
  /** อาคาร */
  b: string;
  /** ชั้น (หรือชื่อโครงการย่อยในแท็บ other) */
  f: string;
  /** ช่วงชั้น */
  r: string;
  /** ชั้นของ Marina ที่เลือก */
  m: number | null;
  /** หน้าซ้อนที่เปิดอยู่ ('' = ไม่มี): gq = ใบเสนอราคา, ql = รายการใบเสนอราคา, pd = แดชบอร์ดโครงการ, pf = ราคาตามชั้น */
  o: string;
}

export interface NavState {
  nav?: NavSnap;
  /** จำนวนรายการประวัติที่เกิดจากการเปิดห้อง (กดปิดหน้าต่างห้อง = ถอยกลับเท่านี้ขั้น) */
  roomDepth: number;
  /** key ของสแนปช็อตของรายการ "ก่อนหน้า" — ใส่เมื่อรายการนี้เกิดจากเปิดหน้าซ้อน; ปิดหน้าซ้อนแล้วหน้าเท่ากับค่านี้ = ถอยกลับ 1 ขั้นแทนต่อประวัติ */
  back?: string;
}

export const snapKey = (s: NavSnap | null | undefined): string => (s ? JSON.stringify([s.p, s.b, s.f, s.r, s.m, s.o]) : '');

const isSnap = (v: unknown): v is NavSnap => {
  const s = v as NavSnap | null;
  return !!s && typeof s === 'object' && typeof s.p === 'string' && typeof s.b === 'string' && typeof s.f === 'string' && typeof s.r === 'string' && typeof s.o === 'string';
};

/** อ่านสถานะที่เราแนบไว้กับรายการประวัติ (ค่าอื่นที่ไม่รู้จัก = ไม่มีสแนปช็อต, ความลึก 0) */
export function readNavState(state: unknown): NavState {
  const st = (state ?? {}) as { nav?: unknown; roomDepth?: unknown; back?: unknown };
  const depth = typeof st.roomDepth === 'number' && st.roomDepth > 0 ? Math.floor(st.roomDepth) : 0;
  return { nav: isSnap(st.nav) ? st.nav : undefined, roomDepth: depth, back: typeof st.back === 'string' ? st.back : undefined };
}

export type NavSyncPlan = 'none' | 'push' | 'replace';

/**
 * หน้าปัจจุบันต่างจากที่บันทึกไว้ในรายการประวัติ — ต้องเพิ่มรายการใหม่ (push) หรือแค่ปรับรายการเดิม (replace)
 *   push    เฉพาะเมื่อผู้ใช้เพิ่งกด/แตะ (recentUserInput) และไม่ได้อยู่ในช่วงที่เพิ่งย้อนกลับ/เพิ่งเปิดแอป
 *   replace รายการเดิมยังไม่มีสแนปช็อต หรือการเปลี่ยนเกิดเองโดยไม่มีผู้ใช้ (ข้อมูลโหลดเสร็จ, เลือกอาคารแรกให้)
 */
export function planNavSync(input: { entry: NavSnap | null; current: NavSnap; recentUserInput: boolean; settling: boolean }): NavSyncPlan {
  const { entry, current, recentUserInput, settling } = input;
  if (!entry) return 'replace';
  if (snapKey(entry) === snapKey(current)) return 'none';
  return recentUserInput && !settling ? 'push' : 'replace';
}

/**
 * ปิดหน้าต่างห้อง = ย้อนกลับไปก่อนรายการแรกที่เกิดจากการเปิดห้อง (เปิดห้องต่อกันจากแปลนหลายห้องก็ยังกลับมาที่รายการ/ผังเดิมในครั้งเดียว)
 * 0 = ไม่มีรายการให้ถอย (เปิดจากลิงก์ตรง) ให้แทนที่ URL แทน
 */
export const roomCloseSteps = (state: unknown): number => readNavState(state).roomDepth;
