import type { PlanShape } from '../services/projects';

/**
 * พิกัดกรอบห้องบนแปลนเก็บเป็น % ของภาพ (0–100) ทุกจุด
 * ตัวช่วยในไฟล์นี้เป็นฟังก์ชันบริสุทธิ์ทั้งหมด เพื่อเขียนเทสได้โดยไม่ต้องมี DOM
 */
export type Point = { x: number; y: number };

const clamp = (n: number, lo = 0, hi = 100) => Math.min(hi, Math.max(lo, n));

/** กรอบสี่เหลี่ยมที่ครอบรูปทั้งรูป */
export function boundsOf(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

/**
 * เลื่อนกรอบห้องทั้งรูปไปตามระยะที่ลาก โดยไม่ให้หลุดออกนอกภาพ
 *
 * **บั๊กเดิม**: โค้ดเก่าตัดค่าทีละจุด (`Math.min(100, Math.max(0, q.x + dx))`)
 * พอลากชนขอบ จุดที่ชนจะหยุด แต่จุดอื่นยังเลื่อนต่อ รูปเลยถูกบีบจนผิดรูปถาวร
 * ที่ถูกคือจำกัดระยะเลื่อนจากกรอบนอกสุดก่อน แล้วค่อยบวกระยะเดียวกันให้ทุกจุด
 *
 * ป้ายชื่อ (label) เลื่อนตามรูปด้วยระยะเดียวกัน ของเดิมไม่ได้ตัดค่าให้เลย ป้ายจึงหลุดออกนอกภาพได้
 */
export function moveShape(shape: PlanShape, dx: number, dy: number): PlanShape {
  if (!shape.points.length) return shape;
  const b = boundsOf(shape.points);
  // เลื่อนได้มากสุดเท่าที่ขอบยังอยู่ในภาพ — ซ้าย/บนจำกัดด้วย min, ขวา/ล่างจำกัดด้วย max
  const ddx = Math.min(100 - b.maxX, Math.max(-b.minX, dx));
  const ddy = Math.min(100 - b.maxY, Math.max(-b.minY, dy));
  if (ddx === 0 && ddy === 0) return shape;
  return {
    ...shape,
    points: shape.points.map((p) => ({ x: clamp(p.x + ddx), y: clamp(p.y + ddy) })),
    ...(shape.label ? { label: { x: clamp(shape.label.x + ddx), y: clamp(shape.label.y + ddy) } } : {}),
  };
}
