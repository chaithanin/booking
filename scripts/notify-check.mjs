#!/usr/bin/env node
/**
 * ตรวจข้อมูลโครงการตามเวลา แล้วแจ้งเข้า LINE เมื่อมีข้อไม่ผ่าน
 *
 *   LINE_TOKEN=… PROJECTS="Project LOVEIT" node scripts/notify-check.mjs
 *
 * **อ่านอย่างเดียว ไม่เขียนอะไรในระบบจอง** เรียกปลายทางเดียวกับปุ่ม "ตรวจข้อมูล" ในหน้าเว็บ
 *
 * ส่งเฉพาะตอนมีปัญหา — ถ้าส่งทุกสัปดาห์ไม่ว่าผลจะเป็นยังไง คนจะเลิกอ่านภายในเดือนเดียว
 * แล้วรอบที่มีปัญหาจริงก็จะถูกกวาดผ่านไปด้วย
 *
 * ตั้งเป็น Cloud Run Job + Cloud Scheduler แบบเดียวกับ mango-room-sync (ดู docs/data-check.md)
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   LINE_TOKEN                       Channel access token ของ LINE Messaging API
 *   LINE_TO                          userId / groupId ปลายทาง · ไม่ใส่ = broadcast ให้ทุกคนที่เพิ่มบอท
 *   PROJECTS="A,B"                   โครงการที่จะตรวจ (ไม่ใส่ = ทุกโครงการ)
 *   ALWAYS=1                         ส่งแม้ผ่านครบ ไว้ทดสอบว่าต่อ LINE ติดไหม
 *   DRY_RUN=1                        แสดงข้อความบนจอ ไม่ส่งจริง
 */
import { formatCheckMessage } from "./lib/checkMessage.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const LINE_TOKEN = env("LINE_TOKEN");
const LINE_TO = env("LINE_TO");
const PROJECTS = env("PROJECTS").split(",").map((s) => s.trim()).filter(Boolean);
const ALWAYS = env("ALWAYS") === "1";
const DRY_RUN = env("DRY_RUN") === "1";

const log = (...a) => console.log(new Date().toISOString(), ...a);

const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}
if (!LINE_TOKEN && !DRY_RUN) {
  console.error("ต้องมี LINE_TOKEN (Channel access token ของ LINE Messaging API) หรือใส่ DRY_RUN=1 เพื่อดูข้อความเฉยๆ");
  process.exit(2);
}

async function call(path, init = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ไม่ใช่ JSON */ }
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} → ${res.status} ${body?.error ?? text.slice(0, 200)}`);
  return body;
}

/** ส่งข้อความเข้า LINE — ระบุปลายทางก็ push ไม่ระบุก็ broadcast ให้ทุกคนที่เพิ่มบอทไว้ */
async function sendLine(text) {
  const path = LINE_TO ? "push" : "broadcast";
  const res = await fetch(`https://api.line.me/v2/bot/message/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${LINE_TOKEN}` },
    body: JSON.stringify({ ...(LINE_TO ? { to: LINE_TO } : {}), messages: [{ type: "text", text }] }),
  });
  if (!res.ok) {
    // ข้อความ error ของ LINE บอกสาเหตุชัด (โทเค็นหมดอายุ / ปลายทางไม่ถูกต้อง / เกินโควตาเดือนนี้)
    throw new Error(`LINE ${path} → ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
}

try {
  let token = BOOKING_TOKEN;
  if (!token) {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }

  const all = (await call("/api/admin/projects", {}, token))?.data ?? [];
  const wanted = PROJECTS.length
    ? all.filter((p) => PROJECTS.some((w) => w.toLowerCase() === String(p.name ?? "").trim().toLowerCase()))
    : all;
  if (!wanted.length) {
    console.error(`ไม่พบโครงการที่ระบุ — ที่มีอยู่: ${all.map((p) => p.name).join(" · ")}`);
    process.exit(1);
  }

  const results = [];
  for (const p of wanted) {
    const r = (await call(`/api/admin/projects/${encodeURIComponent(p.id)}/check`, {}, token))?.data;
    if (r) results.push(r);
  }
  log(`ตรวจแล้ว ${results.length} โครงการ · มีปัญหา ${results.filter((r) => r.problems > 0).length} โครงการ`);
  for (const r of results) log(`  ${r.project}: ${r.problems ? `ยังไม่ผ่าน ${r.problems} ข้อ` : "ผ่านครบ"}`);

  const message = formatCheckMessage(results, { always: ALWAYS });
  if (!message) {
    log("ผ่านครบทุกโครงการ จึงไม่ส่งอะไร");
    process.exit(0);
  }

  if (DRY_RUN) {
    console.log("\n--- ข้อความที่จะส่ง (DRY_RUN) ---\n" + message);
    process.exit(0);
  }
  await sendLine(message);
  log(`ส่งเข้า LINE แล้ว (${LINE_TO ? "push" : "broadcast"})`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
