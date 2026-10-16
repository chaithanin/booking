/**
 * คณิตของการซูม/เลื่อนรูปในกล่องเต็มจอ
 *
 * แยกออกมาเป็นฟังก์ชันบริสุทธิ์เพราะเป็นส่วนที่พลาดแล้วหาสาเหตุยากที่สุด
 * (ซูมแล้วรูปกระโดดหนีจากนิ้ว หรือเลื่อนจนรูปหลุดออกนอกจอแล้วหาไม่เจอ)
 */

export interface Size { width: number; height: number }
export interface Point { x: number; y: number }

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 8;

/** ขนาดที่พอดีกรอบ — ไม่ขยายเกินขนาดจริงของรูป เพราะจะเบลอโดยไม่ได้อะไรเพิ่ม */
export function fitScale(image: Size, container: Size): number {
  if (!(image.width > 0) || !(image.height > 0) || !(container.width > 0) || !(container.height > 0)) return 1;
  return Math.min(container.width / image.width, container.height / image.height, 1);
}

export const clampScale = (scale: number, min = MIN_SCALE, max = MAX_SCALE): number =>
  Math.min(max, Math.max(min, Number.isFinite(scale) ? scale : 1));

/**
 * ซูมโดยให้จุดที่ชี้อยู่ "ไม่ขยับ" — ชี้ตรงไหนแล้วซูม จุดนั้นต้องอยู่ที่เดิม
 *
 * ตำแหน่งบนจอของจุดหนึ่งในรูป = ศูนย์กลางกรอบ + offset + (ตำแหน่งในรูป × scale)
 * ให้มันเท่าเดิมก่อนและหลังซูม จะได้ offset ใหม่ตามสูตรนี้
 *
 * @param anchor จุดที่ชี้ (พิกัดเทียบกับมุมบนซ้ายของกรอบ)
 */
export function zoomAt(
  offset: Point,
  fromScale: number,
  toScale: number,
  anchor: Point,
  container: Size,
): Point {
  const s1 = clampScale(toScale);
  if (!(fromScale > 0)) return offset;
  const center = { x: container.width / 2, y: container.height / 2 };
  const k = 1 - s1 / fromScale;
  return {
    x: offset.x + (anchor.x - center.x - offset.x) * k,
    y: offset.y + (anchor.y - center.y - offset.y) * k,
  };
}

/**
 * กันไม่ให้เลื่อนจนรูปหลุดออกนอกกรอบ
 *
 * ด้านที่รูปเล็กกว่ากรอบให้ตรึงไว้กลางกรอบ (offset 0) เพราะเลื่อนไปก็ไม่มีอะไรให้ดูเพิ่ม
 * ด้านที่รูปใหญ่กว่ากรอบ เลื่อนได้เท่าส่วนที่ล้นออกไปข้างละครึ่ง
 */
export function clampOffset(offset: Point, image: Size, scale: number, container: Size): Point {
  const w = image.width * scale;
  const h = image.height * scale;
  const limitX = Math.max(0, (w - container.width) / 2);
  const limitY = Math.max(0, (h - container.height) / 2);
  return {
    x: Math.min(limitX, Math.max(-limitX, offset.x)),
    y: Math.min(limitY, Math.max(-limitY, offset.y)),
  };
}

/** ระยะระหว่างสองนิ้ว — ใช้คำนวณอัตราซูมตอนหุบ/กางนิ้ว */
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** เปอร์เซ็นต์ที่แสดงบนปุ่ม — อิงขนาดจริงของรูป ไม่ใช่อิงขนาดที่พอดีกรอบ */
export const zoomPercent = (scale: number): string => `${Math.round(scale * 100)}%`;
