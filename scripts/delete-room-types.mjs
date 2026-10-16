#!/usr/bin/env node
/**
 * ลบ "แบบห้อง" ที่ไม่มีห้องไหนใช้แล้ว
 *
 *   BOOKING_TOKEN=… NAMES="Studio,1 Bedroom,2 Bedroom" node scripts/delete-room-types.mjs
 *   BOOKING_TOKEN=… NAMES="Studio,1 Bedroom,2 Bedroom" APPLY=1 CONFIRM="Project LOVEIT" node scripts/delete-room-types.mjs
 *
 * ปลายทางฝั่งเซิร์ฟเวอร์ลบทิ้งทันทีโดยไม่ตรวจอะไรเลย ถ้าลบแบบที่ยังมีห้องผูกอยู่
 * ห้องพวกนั้นจะหลุดจากแม่แบบ ไปโผล่เป็น "ประเภทที่ยังไม่มีแม่แบบ" และหน้าจองจะไม่มี
 * ขนาด/ราคา/รูปมาตรฐานให้แสดง ด่านทั้งหมดจึงอยู่ในสคริปต์นี้
 *
 * **ไม่มีตัวเลือก force โดยตั้งใจ** ถ้าจำเป็นต้องลบแบบที่ยังมีห้องใช้จริงๆ
 * ให้ย้ายห้องไปแบบอื่นก่อน แล้วค่อยลบ
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   PROJECT="Project LOVEIT"         โครงการที่จะลบแบบห้อง
 *   NAMES="Studio,1 Bedroom"         ชื่อแบบที่จะลบ — ไม่ใส่ = ไม่เลือกอะไรเลย
 *   APPLY=1 CONFIRM="ชื่อโครงการ"     ลบจริง ต้องพิมพ์ชื่อโครงการให้ตรง
 *   MAX_DELETE=10                    เกินนี้หยุดไว้ก่อน
 */
import { planTypeDeletion } from "./lib/deleteRoomTypes.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT", "Project LOVEIT");
const NAMES = env("NAMES").split(",").map((s) => s.trim()).filter(Boolean);
const APPLY = env("APPLY") === "1";
const CONFIRM = env("CONFIRM");
const MAX_DELETE = Number(env("MAX_DELETE", "10"));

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
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  else {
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
  log(`โครงการ ${project.name} — แบบห้อง ${types.length} แบบ`);

  if (!NAMES.length) {
    console.log("\nไม่ได้ระบุ NAMES จึงไม่เลือกลบอะไรเลย — แบบห้องที่ไม่มีห้องไหนใช้ตอนนี้:");
    const idle = types.filter((t) => !(Number(t.units ?? 0) > 0));
    if (!idle.length) console.log("   (ไม่มี ทุกแบบมีห้องใช้อยู่)");
    for (const t of idle) console.log(`   ${t.name} · ${t.sqm ?? "—"} ตร.ม.`);
    console.log(`\nเลือกลบด้วย NAMES="ชื่อ,ชื่อ"`);
    process.exit(0);
  }

  const plan = planTypeDeletion(types, NAMES);

  if (plan.notFound.length) {
    console.error(`\n⚠ ไม่พบแบบห้องชื่อนี้ในโครงการ ${plan.notFound.length} ชื่อ — น่าจะพิมพ์ผิด แก้ก่อนแล้วค่อยรันใหม่`);
    for (const n of plan.notFound) console.error(`   ${n}`);
    process.exit(1);
  }

  if (plan.blocked.length) {
    console.log(`\n⛔ ลบไม่ได้ ${plan.blocked.length} แบบ`);
    for (const b of plan.blocked) console.log(`   ${b.type.name} — ${b.reason}`);
  }

  if (plan.remove.length) {
    console.log(`\nจะลบ ${plan.remove.length} แบบ`);
    for (const t of plan.remove) console.log(`   ${t.name} · ${t.sqm ?? "—"} ตร.ม. · ไม่มีห้องไหนใช้`);
  }

  console.log("");
  log(`จะลบ ${plan.remove.length} แบบ · ลบไม่ได้ ${plan.blocked.length} แบบ`);
  if (!plan.remove.length) process.exit(plan.blocked.length ? 1 : 0);

  if (!APPLY) {
    console.log(`\nยังไม่ลบอะไร — ลบจริงด้วย APPLY=1 CONFIRM="${project.name}"`);
    process.exit(0);
  }
  if (CONFIRM !== project.name) {
    console.error(`\nต้องใส่ CONFIRM="${project.name}" ให้ตรงชื่อโครงการ จึงจะลบจริง`);
    process.exit(2);
  }
  if (plan.remove.length > MAX_DELETE) {
    console.error(`\nแผนใหญ่เกิน MAX_DELETE (${plan.remove.length} > ${MAX_DELETE}) หยุดไว้ก่อน`);
    process.exit(2);
  }

  let done = 0;
  for (const t of plan.remove) {
    await call(`/api/admin/room-types/${t.id}`, { method: "DELETE" }, token);
    done++;
    log(`  ลบแล้ว: ${t.name}`);
  }
  log(`เสร็จ: ลบ ${done} แบบ (ไม่ได้แตะห้องจริงสักห้อง)`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
