/**
 * บังคับเปลี่ยนรหัสผ่านตอนล็อกอินครั้งแรก
 *
 * ผู้ดูแลสร้างบัญชีด้วยรหัสผ่านเริ่มต้นที่ทุกคนรู้ร่วมกัน (เช่นสร้างทีมใหม่เป็นชุด) จึงตั้ง User.mustChangePassword
 * ไว้ — ผู้ใช้ล็อกอินได้ แต่ทุก endpoint อื่นถูกปฏิเสธด้วย 403 PASSWORD_CHANGE_REQUIRED จนกว่าจะเปลี่ยนรหัสผ่านของตัวเอง
 * (เปลี่ยนสำเร็จแล้วเซิร์ฟเวอร์ล้างธงนี้เอง) หน้าจอใช้ code นี้เปิดหน้าเปลี่ยนรหัสที่ปิดไม่ได้
 */
export const PASSWORD_CHANGE_REQUIRED_CODE = "PASSWORD_CHANGE_REQUIRED";
export const PASSWORD_CHANGE_REQUIRED_MESSAGE = "ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน — กรุณาตั้งรหัสผ่านใหม่";

/** เส้นทางที่ยังต้องเรียกได้ระหว่างรอเปลี่ยนรหัส: ล็อกอิน, ดูตัวเอง, เปลี่ยนรหัสผ่าน */
const EXEMPT = [/^\/api\/auth\/(login|logout|refresh|me|change-password)\/?$/i];
export const isPasswordGateExempt = (path: string): boolean => EXEMPT.some((re) => re.test(String(path ?? "")));
