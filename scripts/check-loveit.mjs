#!/usr/bin/env node
/**
 * ตรวจข้อมูล Project LOVEIT ทั้งโครงการเทียบกับแผ่น ROOM LAYOUT PLAN
 *
 *   BOOKING_TOKEN=… node scripts/check-loveit.mjs
 *
 * **อ่านอย่างเดียว ไม่เขียนอะไรทั้งนั้น**
 *
 * อ่านห้องและแบบห้องกลับมาจากระบบจริง แล้วตรวจทีละข้อ — ไม่ดูผลของคำสั่งที่เพิ่งรัน
 * เพราะเคยมีรอบที่นำเข้าไฟล์แล้วคิดว่าสำเร็จ แต่ห้อง 120 ห้องไม่ได้เปลี่ยนเลย
 * ออกจากโปรแกรมด้วยรหัส 1 เมื่อมีข้อที่ไม่ผ่าน จะได้เอาไปต่อใน CI หรือ cron ได้
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   DATA, SUFFIX_MAP                 ค่าเริ่มต้นชี้ไป scripts/data/ ของโครงการ
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { checkProject } from "./lib/checkProject.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const DATA = env("DATA", resolve(here, "data/loveit-room-types.json"));
const SUFFIX_MAP_PATH = env("SUFFIX_MAP", resolve(here, "data/loveit-unit-suffix-types.json"));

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
  const file = JSON.parse(readFileSync(DATA, "utf8"));
  const PROJECT = file.project ?? "Project LOVEIT";
  const planTypes = file.types ?? [];
  const suffixMap = existsSync(SUFFIX_MAP_PATH) ? JSON.parse(readFileSync(SUFFIX_MAP_PATH, "utf8"))?.map ?? null : null;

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
  const detail = (await call(`/api/admin/projects/${project.id}`, {}, token))?.data ?? {};
  const types = detail.roomTypes ?? [];

  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: PROJECT });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  const rooms = [...byId.values()];
  log(`${PROJECT} — ห้อง ${rooms.length} ห้อง · แบบห้อง ${types.length} แบบ · แผ่น ${planTypes.length} แบบ`);

  const { checks, problems } = checkProject({ rooms, types, planTypes, suffixMap });

  console.log("");
  for (const c of checks) {
    console.log(`${c.ok ? "✓" : "✗"} ${c.name.padEnd(34)} ${c.detail}`);
    if (!c.ok) for (const it of c.items) console.log(`      ${it}`);
  }

  console.log("");
  if (problems) {
    log(`ยังไม่ผ่าน ${problems} ข้อ จาก ${checks.length} ข้อ`);
    process.exit(1);
  }
  log(`ผ่านครบทั้ง ${checks.length} ข้อ`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
