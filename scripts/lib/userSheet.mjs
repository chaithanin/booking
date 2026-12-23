/**
 * สร้างชื่อผู้ใช้จากรายชื่อพนักงาน (ไฟล์ .xlsx คอลัมน์: รหัส · ชื่อ · ชื่อเล่น · แผนก · ตำแหน่ง)
 *
 * กติกาตั้งชื่อผู้ใช้ (ผู้ดูแลกำหนด 23 ธ.ค. 2026):  <ชื่อ>.<ตัวแรกของนามสกุล>  ตัวพิมพ์เล็กทั้งหมด
 *   "MR WATCHARAPONG KARKUNSUK" → watcharapong.k
 * ชื่อที่มีมากกว่าสองคำ (ชื่อกลาง/นามสกุลสองท่อน) ใช้ **คำสุดท้าย** เป็นนามสกุล — เป็นข้อสันนิษฐาน
 * ที่ต้องตรวจด้วยตา จึงมี `ambiguous` ให้ผู้เรียกแสดงในรายงานตอน dry run
 */

/** คำนำหน้าชื่อ ทั้งแบบมีเว้นวรรคและติดกัน: "MR ", "Mrs.VACHINI", "MS. AYE", "MS.KAMONCHANOK" */
const TITLE = /^(?:mr|mrs|ms|miss|mstr|dr)\b\.?\s*/i;

/** ตัดคำนำหน้า เว้นวรรคซ้ำ และจุดที่เกินมา แล้วแยกเป็นคำ */
export function nameTokens(raw) {
  const cleaned = String(raw ?? "").replace(/\s+/g, " ").trim().replace(TITLE, "").replace(/\./g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.split(" ") : [];
}

const lettersOnly = (s) => String(s ?? "").toLowerCase().replace(/[^a-z]/g, "");
const titleCase = (s) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());

/**
 * @returns {{ username: string, displayName: string, ambiguous: boolean } | { error: string }}
 */
export function usernameFor(rawName) {
  const tokens = nameTokens(rawName);
  if (tokens.length < 2) return { error: `ต้องมีทั้งชื่อและนามสกุล: "${String(rawName ?? "").trim()}"` };
  const first = lettersOnly(tokens[0]);
  const initial = lettersOnly(tokens[tokens.length - 1]).slice(0, 1);
  if (!first || !initial) return { error: `ชื่อไม่มีตัวอักษรภาษาอังกฤษให้ทำชื่อผู้ใช้: "${String(rawName ?? "").trim()}"` };
  return { username: `${first}.${initial}`, displayName: titleCase(tokens.join(" ")), ambiguous: tokens.length > 2 };
}

/**
 * อ่านแถวจากไฟล์ (แถวแรกเป็นหัวตาราง) → รายการผู้ใช้ที่จะสร้าง
 * @returns {{ users: object[], errors: string[], duplicates: string[] }}
 *   duplicates = ชื่อผู้ใช้ที่ชนกันระหว่างคนในไฟล์ (ต้องแก้ก่อนสร้าง ไม่เดา)
 */
export function usersFromRows(rows) {
  const users = [];
  const errors = [];
  for (const row of rows ?? []) {
    const [code, name, nickname, department, position] = (row ?? []).map((c) => String(c ?? "").trim());
    if (!name || /^ชื่อ$/.test(name) || /^รหัส$/.test(code)) continue; // หัวตารางหรือแถวว่าง
    const u = usernameFor(name);
    if ("error" in u) { errors.push(`รหัส ${code || "?"}: ${u.error}`); continue; }
    users.push({ code, name, nickname, department, position, ...u });
  }
  const seen = new Map();
  for (const u of users) seen.set(u.username, [...(seen.get(u.username) ?? []), u]);
  const duplicates = [...seen.entries()].filter(([, list]) => list.length > 1).map(([k, list]) => `${k}: ${list.map((x) => `${x.name} (${x.code})`).join(" / ")}`);
  return { users, errors, duplicates };
}
