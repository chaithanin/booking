/**
 * โหมดตรวจสอบ (Audit) — เห็นทุกเมนูและทุกข้อมูล แต่แก้ไขอะไรไม่ได้เลย
 *
 * ทำไมต้องบังคับที่เซิร์ฟเวอร์: สิทธิ์หมวด Administration เป็นสิทธิ์รวม เปิดเมนูแล้วแก้ไขได้ทันที
 * เช่น admin.users เปิดเมนู User Management ซึ่งลบผู้ใช้ได้ด้วย การซ่อนปุ่มในหน้าจอจึงไม่พอ
 * ต้องมีด่านที่ปฏิเสธคำขอที่เขียนข้อมูลทุกชนิดไม่ว่าจะมาจากหน้าจอหรือเรียก API ตรง
 */

/** คีย์ในตาราง UserPermission.functions ที่เปิดโหมดนี้ */
export const READ_ONLY_FUNCTION = "system.read_only";

/** HTTP method ที่ไม่เปลี่ยนข้อมูล */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * เส้นทางที่ยังต้องยอมให้เรียกได้แม้อยู่โหมดตรวจสอบ
 * ล็อกอิน/ออกจากระบบไม่ใช่การแก้ข้อมูล ถ้าบล็อกด้วยผู้ใช้จะเข้าระบบไม่ได้เลย
 * เปลี่ยนรหัสผ่านก็ให้ผ่าน เพราะแก้ได้แค่รหัสผ่านของตัวเองและต้องยืนยันรหัสเดิม
 * ไม่ใช่ข้อมูลในระบบ และการห้ามหมุนรหัสผ่านตัวเองเป็นความเสี่ยงมากกว่าประโยชน์
 */
// /api/audit/download แค่เพิ่มแถว audit ของผู้เรียกเอง — บัญชีโหมดตรวจสอบดาวน์โหลดได้ ต้องถูกบันทึกด้วย (ไม่ใช่การแก้ข้อมูลธุรกิจ)
const ALWAYS_ALLOWED = [/^\/api\/auth\/(login|logout|refresh|change-password)\/?$/i, /^\/api\/audit\/download\/?$/i];

/** คำขอนี้เข้าข่ายต้องถูกบล็อกในโหมดตรวจสอบหรือไม่ (ยังไม่ดูว่าผู้ใช้เป็นใคร) */
export function isReadOnlyBlocked(method: string, path: string): boolean {
  if (SAFE_METHODS.has(String(method ?? "").toUpperCase())) return false;
  return !ALWAYS_ALLOWED.some((re) => re.test(String(path ?? "")));
}

/** ผู้ใช้คนนี้ถูกตั้งเป็นโหมดตรวจสอบไหม */
export const hasReadOnlyFlag = (functions: Record<string, unknown> | null | undefined): boolean =>
  functions?.[READ_ONLY_FUNCTION] === true;

export const READ_ONLY_MESSAGE = "บัญชีนี้อยู่ในโหมดตรวจสอบ (Audit) ดูข้อมูลได้ทั้งหมดแต่แก้ไขไม่ได้";
