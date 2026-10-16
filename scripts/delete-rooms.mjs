#!/usr/bin/env node
/**
 * ลบห้องที่สร้างมาเปล่าๆ ออกจากโครงการ (เช่น ห้องที่เกิดจากกด Generate units ด้วย prefix ผิด)
 *
 *   # ดูรายการก่อน ไม่ลบอะไร
 *   BOOKING_TOKEN=… PROJECT="Project LOVEIT" PATTERN='^0\\d{3}$' node scripts/delete-rooms.mjs
 *
 *   # ลบจริง ต้องใส่ทั้ง APPLY=1 และพิมพ์ชื่อโครงการใน CONFIRM ให้ตรง
 *   BOOKING_TOKEN=… PROJECT="Project LOVEIT" PATTERN='^0\\d{3}$' APPLY=1 CONFIRM="Project LOVEIT" node scripts/delete-rooms.mjs
 *
 * **ลบไม่ได้ย้อนกลับ** สคริปต์จึงกันไว้หลายชั้น
 *   1. ไม่ใส่ APPLY=1 = ดูอย่างเดียว ไม่เขียนอะไร
 *   2. ต้องพิมพ์ชื่อโครงการใน CONFIRM ให้ตรง กันกดผิดโครงการ
 *   3. **ห้องที่มีข้อมูลจะไม่ถูกลบไม่ว่ากรณีใด** — สถานะไม่ว่าง มีลูกค้า/เบอร์/เซลล์/ใบจอง
 *      หรือมีราคา จะถูกข้ามและขึ้นรายการให้เห็น ไม่มีตัวเลือก force ในสคริปต์นี้
 *   4. เกิน MAX_DELETE (ค่าเริ่มต้น 50 ห้อง) จะหยุด ให้ตรวจก่อนว่าเลือกถูกจริง
 *
 * env:
 *   BOOKING_API_URL                  ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_TOKEN                    โทเค็นจาก localStorage app_token (หรือใช้ BOOKING_USER/PASSWORD)
 *   BOOKING_USER, BOOKING_PASSWORD   บัญชีที่มีสิทธิ์ room.view และ room.delete
 *   PROJECT="Project LOVEIT"         ชื่อโครงการ (บังคับ)
 *   CODES="0101,0102"                เลขห้องที่จะลบ คั่นด้วยจุลภาค
 *   PATTERN='^0\\d{3}$'               หรือเลือกด้วยรูปแบบ (regex, ไม่สนตัวพิมพ์)
 *   APPLY=1 CONFIRM="<ชื่อโครงการ>"   ลบจริง
 *   MAX_DELETE=50                    เพดานกันเลือกพลาด (0 = ไม่จำกัด)
 */
import { planDeletion, parsePattern } from "./lib/deleteRooms.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT");
const CODES = env("CODES").split(",").map((s) => s.trim()).filter(Boolean);
const PATTERN_RAW = env("PATTERN");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const CONFIRM = env("CONFIRM");
const MAX_DELETE = Number(env("MAX_DELETE", "50"));

const log = (...a) => console.log(new Date().toISOString(), ...a);
const baht = (n) => Number(n || 0).toLocaleString("en-US");

if (!PROJECT) { console.error("ต้องระบุ PROJECT เช่น PROJECT=\"Project LOVEIT\""); process.exit(2); }
if (!CODES.length && !PATTERN_RAW) { console.error("ต้องระบุ CODES หรือ PATTERN อย่างน้อยหนึ่งอย่าง"); process.exit(2); }
const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}
const pattern = PATTERN_RAW ? parsePattern(PATTERN_RAW) : null;
if (PATTERN_RAW && !pattern) { console.error(`PATTERN ไม่ถูกต้อง: ${PATTERN_RAW}`); process.exit(2); }

async function call(path, init = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!res.ok) {
    const err = new Error(`${init.method ?? "GET"} ${path} → ${res.status} ${body?.error ?? text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

try {
  let token = BOOKING_TOKEN;
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  else {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }

  // ดึงห้องทั้งหมดของโครงการแบบแบ่งหน้า
  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: PROJECT });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  const rooms = [...byId.values()];
  log(`โครงการ ${PROJECT} — โหลดห้องมา ${rooms.length} ห้อง`);
  if (!rooms.length) { console.error("ไม่พบห้องของโครงการนี้ — ตรวจชื่อโครงการอีกครั้ง"); process.exit(1); }

  const { matched, deletable, protectedRooms } = planDeletion(rooms, { codes: CODES, pattern });
  if (!matched.length) {
    log("ไม่มีห้องไหนตรงเงื่อนไข — ไม่มีอะไรต้องทำ");
    process.exit(0);
  }

  console.log(`\nห้องที่ตรงเงื่อนไข ${matched.length} ห้อง`);
  console.log("เลขห้อง".padEnd(12), "ตึก".padEnd(6), "ชั้น".padEnd(6), "สถานะ".padEnd(16), "ราคา".padStart(12), " ผล");
  for (const r of matched) {
    const keep = protectedRooms.includes(r);
    console.log(
      String(r.Room).padEnd(12), String(r.Building ?? "").padEnd(6), String(r.Floor ?? "").padEnd(6),
      String(r.Status ?? "").padEnd(16), baht(r.PriceTC || r.Price).padStart(12),
      keep ? " ⛔ ไม่ลบ (มีข้อมูล)" : " ลบได้",
    );
  }

  console.log("");
  log(`ลบได้ ${deletable.length} ห้อง · ข้ามเพราะมีข้อมูล ${protectedRooms.length} ห้อง`);
  if (protectedRooms.length) {
    console.log("⚠ ห้องที่มีข้อมูลจะไม่ถูกลบโดยสคริปต์นี้ ถ้าจำเป็นต้องลบจริงๆ ให้ไปลบทีละห้องในหน้าเว็บ");
  }
  if (!deletable.length) process.exit(0);

  if (MAX_DELETE > 0 && deletable.length > MAX_DELETE) {
    console.error(`\nหยุดไว้ก่อน: จะลบ ${deletable.length} ห้อง (เกิน MAX_DELETE=${MAX_DELETE}) — ตรวจรายการข้างบนว่าเลือกถูกจริง แล้วรันซ้ำด้วย MAX_DELETE ที่สูงขึ้น`);
    process.exit(1);
  }
  if (!APPLY) {
    console.log(`\nนี่คือการดูรายการเท่านั้น ยังไม่ได้ลบอะไร`);
    console.log(`ลบจริงด้วย:  APPLY=1 CONFIRM="${PROJECT}" (ใส่เพิ่มจากคำสั่งเดิม)`);
    process.exit(0);
  }
  if (CONFIRM.trim().toLowerCase() !== PROJECT.trim().toLowerCase()) {
    console.error(`\nCONFIRM ไม่ตรงกับชื่อโครงการ — ต้องใส่ CONFIRM="${PROJECT}" เพื่อยืนยันว่าลบถูกโครงการ`);
    process.exit(1);
  }

  let deleted = 0;
  const failed = [];
  for (const r of deletable) {
    try {
      await call(`/api/admin/rooms/${encodeURIComponent(r.id)}`, { method: "DELETE" }, token);
      deleted++;
      log(`ลบ ${r.Building ?? ""}${r.Room}`);
    } catch (e) {
      failed.push(`${r.Room}: ${e.message}`);
    }
  }
  log(`เสร็จ: ลบ ${deleted} ห้อง · ข้ามเพราะมีข้อมูล ${protectedRooms.length} ห้อง${failed.length ? ` · ล้มเหลว ${failed.length} ห้อง` : ""}`);
  for (const f of failed) console.error("  ✖", f);
  if (failed.length) process.exit(1);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
