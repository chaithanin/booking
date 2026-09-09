/** คอมมิชชั่นของการจอง ใช้อัตราที่บันทึกไว้ ณ วันจอง ถ้าไม่มีใช้อัตราปัจจุบันของเอเจนซี่ */
export function commissionOf(
  b: { agreedPrice: number; commissionRate: number | null },
  fallbackRate: number,
): number {
  return Math.round((b.agreedPrice * (b.commissionRate ?? fallbackRate)) / 100);
}
