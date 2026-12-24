#!/usr/bin/env node
/**
 * ตั้งบทบาท (template สิทธิ์) ให้บัญชีที่ "มีอยู่แล้ว" ใน Booking — ใช้กับบัญชีที่สร้างไว้โดยยังไม่มีสิทธิ์
 * (create-users-from-sheet.mjs ข้ามบัญชีที่มีอยู่แล้วและไม่แตะสิทธิ์ จึงต้องใช้สคริปต์นี้)
 *
 *   SHEET=พนักงาน.xlsx ROLE=Sales EXCEPT_DEPARTMENTS="SALES,SALES SUPPORT" npx tsx scripts/assign-role-to-users.mjs          # ดูผลก่อน ไม่เขียนอะไร
 *   SHEET=พนักงาน.xlsx ROLE=Sales EXCEPT_DEPARTMENTS="SALES,SALES SUPPORT" APPLY=1 npx tsx scripts/assign-role-to-users.mjs  # ตั้งจริง
 *
 * env:
 *   SHEET               ไฟล์รายชื่อ (รูปแบบเดียวกับ create-users-from-sheet.mjs) — หาชื่อผู้ใช้จากไฟล์นี้
 *   ROLE                ชื่อบทบาทในตัว (Sales, Senior Sales, Closer, …) — ค่าเริ่มต้น Sales
 *   DEPARTMENTS         เอาเฉพาะแผนกในรายการ (คั่นด้วย ,) — ไม่ใส่ = ทุกแผนก
 *   EXCEPT_DEPARTMENTS  ไม่เอาแผนกในรายการ (คั่นด้วย ,)
 *   APPLY=1             ตั้งจริง (ไม่ใส่ = dry run)
 *   FORCE=1             เขียนทับแม้บัญชีนั้นมีสิทธิ์อยู่แล้ว (ค่าเริ่มต้น: ข้ามคนที่มีสิทธิ์ฟังก์ชันอยู่แล้ว)
 *   BOOKING_API_URL, BOOKING_USER/BOOKING_PASSWORD | BOOKING_TOKEN   เหมือน create-users-from-sheet.mjs
 *
 * ต้องรันด้วย tsx เพราะอ่านนิยามบทบาทจากโค้ดหน้าเว็บ (src/services/userPermission.ts) โดยตรง จะได้ตรงกับที่ปุ่มบทบาทในหน้าเว็บให้
 * ตั้งสิทธิ์ฟังก์ชันตามบทบาท และขอบเขตโครงการ = ทุกโครงการ (เหมือนตอนสร้างบัญชีพร้อมบทบาท) — ไม่แตะรหัสผ่านและธงอื่น
 * ปลอดภัยที่จะรันซ้ำ: คนที่มีสิทธิ์แล้วถูกข้าม
 */
import { readXlsxRows } from "./lib/xlsx.mjs";
import { usersFromRows, pickByDepartment } from "./lib/userSheet.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";
import { promptMissingCredentials } from "./lib/promptCredentials.mjs";
import { PERMISSION_TEMPLATES, READ_ONLY_FUNCTION, SINGLE_DEVICE_FUNCTION } from "../src/services/userPermission";

const FLAGS = new Set([READ_ONLY_FUNCTION, SINGLE_DEVICE_FUNCTION]); // ธง ไม่ใช่สิทธิ์ใช้งาน

const env = (k, d = "") => (process.env[k] ?? d).trim();
const list = (k) => env(k).split(",").map((x) => x.trim()).filter(Boolean);
const SHEET = env("SHEET");
const ROLE = env("ROLE", "Sales");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const FORCE = ["1", "true", "yes"].includes(env("FORCE").toLowerCase());
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");

if (!SHEET) { console.error("ต้องระบุ SHEET=<ไฟล์ .xlsx>"); process.exit(2); }
const tpl = Object.hasOwn(PERMISSION_TEMPLATES, ROLE) ? PERMISSION_TEMPLATES[ROLE] : undefined;
if (!tpl) { console.error(`ไม่รู้จักบทบาท "${ROLE}" — ที่มี: ${Object.keys(PERMISSION_TEMPLATES).join(", ")}`); process.exit(2); }
if (Object.entries(tpl.functions).some(([k, v]) => v && k.startsWith("admin."))) {
  console.error(`บทบาท "${ROLE}" มีฟังก์ชัน Administration — สคริปต์นี้ไม่ตั้งให้ ตั้งในหน้า User Permissions โดย Admin`); process.exit(2);
}

let parsed;
try { parsed = usersFromRows(readXlsxRows(SHEET)); }
catch (e) { console.error(`อ่าน ${SHEET} ไม่ได้: ${e?.code === "ENOENT" ? "ไม่พบไฟล์นี้" : (e?.message ?? e)}`); process.exit(2); }
const targets = pickByDepartment(parsed.users, list("DEPARTMENTS"), list("EXCEPT_DEPARTMENTS"));
if (!targets.length) { console.error("ไม่มีรายชื่อที่ตรงเงื่อนไขแผนก"); process.exit(2); }

console.log(`บทบาท ${ROLE} → ${targets.length} คน (จาก ${parsed.users.length} คนในไฟล์):`);
for (const u of targets) console.log(`  ${u.username.padEnd(20)} ${u.displayName}  [${u.department}]${u.ambiguous ? "   ? ชื่อมากกว่าสองคำ ตรวจชื่อผู้ใช้" : ""}`);
if (!APPLY) { console.log("\nDRY RUN: ยังไม่ตั้งอะไร — ถ้ารายชื่อถูกต้อง รันซ้ำพร้อม APPLY=1"); process.exit(0); }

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

let done = 0, skipped = 0, missing = 0, failed = 0;
for (const u of targets) {
  if (!have.has(u.username)) { console.log(`ไม่พบบัญชี ${u.username} (ยังไม่ได้สร้าง?)`); missing++; continue; }
  const cur = await call(`/api/users/${encodeURIComponent(u.username)}/permissions`, {}, token);
  if (!cur.ok) { console.error(`ล้มเหลว ${u.username}: อ่านสิทธิ์เดิมไม่ได้ (${cur.status}) ${cur.body?.error ?? ""}`); failed++; continue; }
  const fns = cur.body?.data?.functions ?? {};
  const hasAny = Object.entries(fns).some(([k, v]) => v === true && !FLAGS.has(k));
  if (hasAny && !FORCE) { console.log(`ข้าม ${u.username} (มีสิทธิ์อยู่แล้ว ไม่แตะ)`); skipped++; continue; }
  const keepProjects = cur.body?.data?.projects ?? {};
  // รักษาธงพิเศษที่ตั้งไว้เดิม (เช่น ล็อกอินได้ทีละเครื่อง) ไม่ให้หายตอนตั้งบทบาท
  const functions = { ...tpl.functions, ...Object.fromEntries(Object.entries(fns).filter(([k, v]) => v === true && FLAGS.has(k))) };
  const r = await call(`/api/users/${encodeURIComponent(u.username)}/permissions`, { method: "PUT", body: JSON.stringify({ projects: keepProjects, functions }) }, token);
  if (r.ok) { console.log(`ตั้ง ${u.username} → ${ROLE}`); done++; }
  else { console.error(`ล้มเหลว ${u.username}: ${r.status} ${r.body?.error ?? ""}`); failed++; }
}
console.log(`\nเสร็จ: ตั้งบทบาท ${done}, ข้าม ${skipped}, ไม่พบบัญชี ${missing}, ล้มเหลว ${failed}`);
if (failed || missing) process.exit(1);
