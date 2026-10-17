#!/usr/bin/env node
/**
 * ตรวจข้อมูล Project LOVEIT ทั้งโครงการเทียบกับแผ่น ROOM LAYOUT PLAN
 *
 *   BOOKING_TOKEN=… node scripts/check-loveit.mjs
 *
 * **อ่านอย่างเดียว ไม่เขียนอะไรทั้งนั้น**
 *
 * เรียกปลายทาง /api/admin/projects/:id/check ซึ่งเป็นตัวเดียวกับที่ปุ่ม "ตรวจข้อมูล"
 * ในหน้าเว็บเรียก ตรรกะจึงอยู่ที่เดียว ไม่มีสองชุดที่ค่อยๆ ต่างกันไปเอง
 *
 * ออกจากโปรแกรมด้วยรหัส 1 เมื่อมีข้อที่ไม่ผ่าน จะได้เอาไปต่อใน CI หรือ cron ได้
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   PROJECT="Project LOVEIT"         โครงการที่จะตรวจ
 */
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT", "Project LOVEIT");

const log = (...a) => console.log(new Date().toISOString(), ...a);

const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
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

try {
  let token = BOOKING_TOKEN;
  if (!token) {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }

  const projects = (await call("/api/admin/projects", {}, token))?.data ?? [];
  const project = projects.find((p) => String(p.name ?? "").trim().toLowerCase() === PROJECT.trim().toLowerCase());
  if (!project) {
    console.error(`ไม่พบโครงการ "${PROJECT}" — ที่มีอยู่: ${projects.map((p) => p.name).join(" · ")}`);
    process.exit(1);
  }

  const r = (await call(`/api/admin/projects/${encodeURIComponent(project.id)}/check`, {}, token))?.data ?? {};
  const checks = r.checks ?? [];
  log(`${r.project ?? PROJECT} — ห้อง ${r.counted?.rooms ?? 0} ห้อง · แบบห้อง ${r.counted?.types ?? 0} แบบ · แผ่น ${r.counted?.planTypes ?? 0} แบบ`);

  console.log("");
  for (const c of checks) {
    console.log(`${c.ok ? "✓" : "✗"} ${String(c.name).padEnd(34)} ${c.detail}`);
    if (!c.ok) for (const it of c.items ?? []) console.log(`      ${it}`);
  }

  console.log("");
  if (r.problems) {
    log(`ยังไม่ผ่าน ${r.problems} ข้อ จาก ${checks.length} ข้อ`);
    process.exit(1);
  }
  log(`ผ่านครบทั้ง ${checks.length} ข้อ`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
