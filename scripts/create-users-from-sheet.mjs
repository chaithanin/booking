#!/usr/bin/env node
/**
 * สร้างบัญชีผู้ใช้ Booking จากรายชื่อพนักงาน (.xlsx) — ชื่อผู้ใช้ = <ชื่อ>.<ตัวแรกของนามสกุล> (หรือคอลัมน์ที่ 6 ถ้าใส่ไว้)
 * ทุกบัญชีใช้รหัสผ่านเริ่มต้นเดียวกัน และถูกบังคับเปลี่ยนรหัสผ่านตอนล็อกอินครั้งแรก (mustChangePassword)
 *
 *   SHEET=พนักงาน.xlsx INITIAL_PASSWORD='…' node scripts/create-users-from-sheet.mjs          # ดูผลก่อน ไม่เขียนอะไร
 *   SHEET=พนักงาน.xlsx INITIAL_PASSWORD='…' APPLY=1 node scripts/create-users-from-sheet.mjs  # สร้างจริง
 *
 * env:
 *   SHEET             ไฟล์รายชื่อ (คอลัมน์: รหัส · ชื่อ · ชื่อเล่น · แผนก · ตำแหน่ง)
 *   INITIAL_PASSWORD  รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัว) — ไม่เก็บไว้ในรีโป
 *   APPLY=1           สร้างจริง (ไม่ใส่ = dry run แสดงรายชื่อที่จะสร้างเท่านั้น)
 *   ROLE=Sales        บทบาท (template สิทธิ์) ที่ตั้งให้ทุกบัญชีที่สร้าง — ชื่อตรงกับ template ในหน้า User Permissions
 *                     (Sales, Senior Sales, Closer, Sales Admin, Marketing, Agency, …) ไม่ใส่ = สร้างบัญชีเปล่าไม่มีสิทธิ์
 *   ROLE_DEPARTMENTS="SALES,SALES SUPPORT"   ให้บทบาทเฉพาะแผนกในรายการ (ไม่ใส่ = ทุกคน)
 *   BOOKING_API_URL   ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_USER, BOOKING_PASSWORD | BOOKING_TOKEN   บัญชีผู้ดูแลที่มีสิทธิ์ admin.users (ไม่ใส่ = ถามตอนรัน)
 *
 * ปลอดภัยที่จะรันซ้ำ: ชื่อผู้ใช้ที่มีอยู่แล้วถูกข้ามและไม่ถูกแตะ (ไม่รีเซ็ตรหัสผ่านของใคร)
 * บัญชีที่สร้างยังไม่มีสิทธิ์โครงการ/ฟังก์ชัน — ตั้งต่อในหน้า User Permissions
 */
import { readXlsxRows } from "./lib/xlsx.mjs";
import { usersFromRows, wantsRole } from "./lib/userSheet.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";
import { promptMissingCredentials } from "./lib/promptCredentials.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const SHEET = env("SHEET");
const INITIAL_PASSWORD = process.env.INITIAL_PASSWORD ?? "";
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const ROLE = env("ROLE");
const ROLE_DEPARTMENTS = env("ROLE_DEPARTMENTS").split(",").map((x) => x.trim()).filter(Boolean);
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");

if (!SHEET) { console.error("ต้องระบุ SHEET=<ไฟล์ .xlsx>"); process.exit(2); }
if (INITIAL_PASSWORD.length < 8) { console.error("INITIAL_PASSWORD ต้องมีอย่างน้อย 8 ตัวอักษร (เซิร์ฟเวอร์ไม่รับสั้นกว่านี้)"); process.exit(2); }

let parsed;
try {
  parsed = usersFromRows(readXlsxRows(SHEET));
} catch (e) {
  console.error(`อ่าน ${SHEET} ไม่ได้: ${e?.code === "ENOENT" ? "ไม่พบไฟล์นี้" : (e?.message ?? e)}`);
  process.exit(2);
}
const { users, errors, duplicates } = parsed;
if (errors.length) { console.error(`แถวที่ทำชื่อผู้ใช้ไม่ได้ ${errors.length} แถว:\n  ${errors.join("\n  ")}`); process.exit(2); }
if (duplicates.length) { console.error(`ชื่อผู้ใช้ชนกัน — แก้ไฟล์หรือสร้างมือก่อน ระบบไม่เดาให้:\n  ${duplicates.join("\n  ")}`); process.exit(2); }
if (!users.length) { console.error("ไม่พบรายชื่อในไฟล์"); process.exit(2); }

console.log(`พบ ${users.length} คน — ชื่อผู้ใช้ที่จะสร้าง (? = ชื่อมากกว่าสองคำ ใช้คำสุดท้ายเป็นนามสกุล ตรวจด้วยตา):`);
for (const u of users) console.log(`  ${u.username.padEnd(20)} ${u.displayName}${u.ambiguous ? "   ?" : ""}${wantsRole(u, ROLE, ROLE_DEPARTMENTS) ? `   [บทบาท ${ROLE}]` : ""}`);
if (ROLE) console.log(`\nบทบาท ${ROLE}: ${users.filter((u) => wantsRole(u, ROLE, ROLE_DEPARTMENTS)).length}/${users.length} คน${ROLE_DEPARTMENTS.length ? ` (เฉพาะแผนก ${ROLE_DEPARTMENTS.join(", ")})` : " (ทุกคน)"} — โครงการไม่จำกัด (เข้าได้ทุกโครงการ)`);
if (!APPLY) { console.log("\nDRY RUN: ยังไม่สร้างอะไร — ถ้ารายชื่อถูกต้อง รันซ้ำพร้อม APPLY=1"); process.exit(0); }

const creds = await promptMissingCredentials(
  { bookingUser: env("BOOKING_USER"), bookingPassword: env("BOOKING_PASSWORD"), bookingToken: env("BOOKING_TOKEN") },
  { need: { mango: false, booking: true } },
);
const problem = credentialProblem({ token: creds.bookingToken, user: creds.bookingUser, password: creds.bookingPassword });
if (problem) { console.error(problem); process.exit(2); }

async function call(path, opts = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...opts,
    headers: { Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const text = await res.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 200) }; }
  return { ok: res.ok, status: res.status, body };
}

let token = creds.bookingToken;
if (!token) {
  const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: creds.bookingUser, password: creds.bookingPassword }) });
  token = login.body?.token;
  if (!token) { console.error(`ล็อกอินไม่สำเร็จ (${login.status}): ${login.body?.error ?? ""}`); process.exit(1); }
}

const existing = await call("/api/users", {}, token);
if (!existing.ok) { console.error(`อ่านรายชื่อผู้ใช้ไม่ได้ (${existing.status}): ${existing.body?.error ?? ""}`); process.exit(1); }
const have = new Set((existing.body?.data ?? []).map((u) => String(u.id).toLowerCase()));

let created = 0, skipped = 0, failed = 0;
for (const u of users) {
  if (have.has(u.username)) { console.log(`ข้าม ${u.username} (มีอยู่แล้ว ไม่แตะ)`); skipped++; continue; }
  const r = await call("/api/users", { method: "POST", body: JSON.stringify({ id: u.username, name: u.displayName, password: INITIAL_PASSWORD, isAdmin: false, isAgency: false, mustChangePassword: true, ...(wantsRole(u, ROLE, ROLE_DEPARTMENTS) ? { permissionTemplate: ROLE } : {}) }) }, token);
  if (r.ok) { console.log(`สร้าง ${u.username}${wantsRole(u, ROLE, ROLE_DEPARTMENTS) ? ` (บทบาท ${ROLE})` : ""}`); created++; }
  else { console.error(`ล้มเหลว ${u.username}: ${r.status} ${r.body?.error ?? ""}`); failed++; }
}
console.log(`\nเสร็จ: สร้าง ${created}, ข้าม ${skipped}, ล้มเหลว ${failed}`);
if (failed) process.exit(1);
