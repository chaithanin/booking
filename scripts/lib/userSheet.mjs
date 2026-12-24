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

/** ชื่อผู้ใช้ที่ผู้ดูแลพิมพ์เองในคอลัมน์ที่ 6: ตัวพิมพ์เล็ก ตัวเลข จุด ขีด ขีดล่าง ยาว 3–40 และขึ้นต้น/ลงท้ายด้วยตัวอักษรหรือตัวเลข */
const CUSTOM_USERNAME = /^[a-z0-9][a-z0-9._-]{1,38}[a-z0-9]$/;

/** แถวหัวตาราง: ช่องรหัสขึ้นต้น "รหัส" หรือช่องชื่อขึ้นต้น "ชื่อ" (ไฟล์ต้นฉบับใช้ "รหัส"/"ชื่อ", ไฟล์ที่ export ออกไปใช้ "รหัสพนักงาน"/"ชื่อ (ในระบบ)") */
const isHeaderRow = (code, name) => /^รหัส/.test(code) || /^ชื่อ/.test(name);

/**
 * อ่านแถวจากไฟล์ → รายการผู้ใช้ที่จะสร้าง (ข้ามหัวตารางและแถวว่าง)
 * คอลัมน์ที่ 6 (ไม่บังคับ) = ชื่อผู้ใช้ที่กำหนดเอง ใช้แทนชื่อที่คำนวณจากชื่อ-นามสกุล
 * (ไฟล์ที่ export ไว้ให้ตรวจมีคอลัมน์ Username — ผู้ดูแลแก้แล้วนำกลับมาใช้ได้เลย)
 * @returns {{ users: object[], errors: string[], duplicates: string[] }}
 *   duplicates = ชื่อผู้ใช้ที่ชนกันระหว่างคนในไฟล์ (ต้องแก้ก่อนสร้าง ไม่เดา)
 */
export function usersFromRows(rows) {
  const users = [];
  const errors = [];
  for (const row of rows ?? []) {
    const [code, name, nickname, department, position, custom] = (row ?? []).map((c) => String(c ?? "").trim());
    if (!name || isHeaderRow(code, name)) continue; // หัวตารางหรือแถวว่าง
    const u = usernameFor(name);
    if ("error" in u) { errors.push(`รหัส ${code || "?"}: ${u.error}`); continue; }
    const wanted = (custom ?? "").toLowerCase();
    if (wanted && !CUSTOM_USERNAME.test(wanted)) { errors.push(`รหัส ${code || "?"}: ชื่อผู้ใช้ที่กำหนด "${custom}" ใช้ไม่ได้ (a-z 0-9 . _ - ยาว 3–40)`); continue; }
    users.push({ code, name, nickname, department, position, ...u, ...(wanted ? { username: wanted, ambiguous: false, custom: true } : {}) });
  }
  const seen = new Map();
  for (const u of users) seen.set(u.username, [...(seen.get(u.username) ?? []), u]);
  const duplicates = [...seen.entries()].filter(([, list]) => list.length > 1).map(([k, list]) => `${k}: ${list.map((x) => `${x.name} (${x.code})`).join(" / ")}`);
  return { users, errors, duplicates };
}

/**
 * ผู้ใช้คนนี้ควรได้บทบาท (template สิทธิ์) ไหม
 * @param {string[]} departments ว่าง = ทุกคน · มีค่า = เฉพาะแผนกในรายการ (เทียบแบบไม่สนตัวพิมพ์/ช่องว่างซ้ำ)
 */
export function wantsRole(user, role, departments = []) {
  if (!role) return false;
  if (!departments.length) return true;
  const norm = (x) => String(x ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  return departments.map(norm).includes(norm(user.department));
}

/**
 * เลือกคนในไฟล์ตามแผนก (เทียบแบบไม่สนตัวพิมพ์/ช่องว่างซ้ำ)
 * @param {string[]} only   ว่าง = ทุกแผนก · มีค่า = เฉพาะแผนกในรายการ
 * @param {string[]} except แผนกที่ไม่เอา
 */
export function pickByDepartment(users, only = [], except = []) {
  const norm = (x) => String(x ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  const inc = only.map(norm);
  const exc = new Set(except.map(norm));
  return users.filter((u) => (!inc.length || inc.includes(norm(u.department))) && !exc.has(norm(u.department)));
}
