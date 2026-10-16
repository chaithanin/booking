/**
 * เลือกห้องที่จะลบ และตัดสินว่าห้องไหน "ว่างเปล่า" พอที่จะลบได้
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ (ไม่ยิง network) เพื่อเขียนเทสได้ — ตัว CLI อยู่ที่ scripts/delete-rooms.mjs
 *
 * **กติกาข้อเดียวที่สำคัญที่สุด: ห้องที่มีข้อมูลอยู่ จะไม่ถูกลบไม่ว่ากรณีใด**
 * ไม่มีตัวเลือก force ในสคริปต์นี้โดยตั้งใจ ถ้าจำเป็นต้องลบห้องที่มีข้อมูลจริงๆ
 * ให้ไปลบทีละห้องในหน้าเว็บ ซึ่งมีคนกดยืนยันและมีประวัติบันทึกไว้
 */

/** ค่าที่นับว่า "ไม่ได้กรอก" — ช่องว่างหรือขีด */
const blank = (v) => !String(v ?? "").trim() || String(v).trim() === "-";
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * ห้องที่ยังไม่มีอะไรอยู่เลย — สร้างมาเปล่าๆ แล้วไม่ได้ใช้
 *
 * ต้องผ่านทุกข้อ: สถานะว่าง · ไม่มีลูกค้า/เบอร์/เซลล์/เอเจนซี่/เลขใบจอง · ราคาเป็น 0 ทุกช่อง
 * ราคาคือตัวชี้ขาดที่ดีที่สุด เพราะห้องที่นำเข้าจากข้อมูลจริงมีราคาเสมอ
 */
export function isEmptyRoom(room) {
  const status = String(room?.Status ?? room?.status ?? "").trim().toLowerCase();
  if (status && status !== "available") return false;
  for (const k of ["Customer", "Mobile", "Sale", "Agency", "BookingId", "Payment", "Note"]) {
    if (!blank(room?.[k] ?? room?.[k.toLowerCase()])) return false;
  }
  for (const k of ["Price", "PriceTC", "PriceFQ", "PriceTQ"]) {
    if (num(room?.[k] ?? room?.[k.toLowerCase()]) > 0) return false;
  }
  return true;
}

/**
 * เลือกห้องตามเลขห้องที่ระบุ หรือตามรูปแบบ (regex)
 * แล้วแยกเป็นสองกอง: ลบได้ (ว่างเปล่า) กับ แตะไม่ได้ (มีข้อมูล)
 *
 * @param rooms   ห้องทั้งหมดของโครงการ (รูปแบบ ClientRoom — มี id, Room, Status, ...)
 * @param opts    { codes?: string[], pattern?: RegExp }
 */
export function planDeletion(rooms, opts = {}) {
  const codes = new Set((opts.codes ?? []).map((c) => String(c).trim().toUpperCase()).filter(Boolean));
  const pattern = opts.pattern ?? null;
  if (!codes.size && !pattern) return { matched: [], deletable: [], protectedRooms: [] };

  const matched = (Array.isArray(rooms) ? rooms : []).filter((r) => {
    const code = String(r?.Room ?? "").trim().toUpperCase();
    if (!code) return false;
    return codes.has(code) || (pattern ? pattern.test(code) : false);
  });

  const deletable = matched.filter(isEmptyRoom);
  const protectedRooms = matched.filter((r) => !isEmptyRoom(r));
  return { matched, deletable, protectedRooms };
}

/** อ่านรูปแบบจากข้อความที่ผู้ใช้ส่งมา — คืน null เมื่อรูปแบบไม่ถูกต้อง ผู้เรียกต้องหยุดเอง */
export function parsePattern(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  try {
    return new RegExp(s, "i");
  } catch {
    return null;
  }
}
