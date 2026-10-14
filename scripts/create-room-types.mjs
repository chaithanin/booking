#!/usr/bin/env node
/**
 * สร้าง "แบบห้อง" (Room Types) ของโครงการใน Project Management จากห้องจริงในฐานข้อมูล
 *
 *   BOOKING_USER=… BOOKING_PASSWORD=… node scripts/create-room-types.mjs           # ดูแผน ไม่เขียน
 *   BOOKING_USER=… BOOKING_PASSWORD=… APPLY=1 node scripts/create-room-types.mjs   # สร้างจริง
 *
 * **ไม่เขียนอะไรจนกว่าจะใส่ APPLY=1** — รันเปล่าคือดูแผนเท่านั้น
 *
 * อ่านประเภทห้องจาก Room.type ของห้องจริง แล้วสรุปเป็นแบบห้อง ไม่ได้เดาชื่อแบบขึ้นมาเอง
 *   - ขนาด (sqm) และราคา ใช้ค่าที่พบบ่อยที่สุดในกลุ่ม ไม่ใช่ค่าเฉลี่ย
 *     เพราะค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง เช่น 26 กับ 50 ได้ 38 ซึ่งไม่มีห้องขนาดนั้น
 *   - จำนวนห้องนอน ถอดจากชื่อแบบ (Studio → 0, 2 Bedroom → 2) ชื่อที่ถอดไม่ได้ส่ง 0 และเตือนให้ไปกรอกเอง
 *   - **จำนวนห้องน้ำส่ง 0 ทุกแบบ** เพราะฐานข้อมูลห้องไม่มีข้อมูลนี้เลย ไม่เดาจากจำนวนห้องนอน
 *   - ข้ามล็อบบี้และห้องที่ยังไม่ตั้งประเภท
 *
 * ไม่แตะห้องเลยแม้แต่ห้องเดียว — เขียนแค่ตาราง RoomType ผ่าน POST /api/admin/projects/:id/room-types
 * แบบที่มีชื่อนั้นอยู่แล้วจะถูกข้าม (API ตอบ 409) ไม่ทับของเดิม
 *
 * env:
 *   BOOKING_API_URL                  ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_USER, BOOKING_PASSWORD   บัญชีที่มีสิทธิ์ room.view และ project.manage
 *   PROJECT="Project LOVEIT"         ชื่อโครงการ (ค่าเริ่มต้น Project LOVEIT)
 *   APPLY=1                          สร้างจริง (ไม่ใส่ = ดูแผนเท่านั้น)
 *   MAX_TYPES=30                     ถ้าแผนจะสร้างมากกว่านี้ให้หยุดไว้ก่อน (0 = ไม่จำกัด)
 *   REPORT=path.json                 เขียนแผนเป็นไฟล์
 */
import { writeFileSync } from "node:fs";
import { planRoomTypes, toRoomTypeBody } from "./lib/roomTypePlan.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT", "Project LOVEIT");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const MAX_TYPES = Number(env("MAX_TYPES", "30"));
const REPORT = env("REPORT");

const log = (...a) => console.log(new Date().toISOString(), ...a);
const baht = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-US"));

const missing = [["BOOKING_USER", BOOKING_USER], ["BOOKING_PASSWORD", BOOKING_PASSWORD]].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error(`Missing env: ${missing.join(", ")}`); process.exit(2); }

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
    err.body = body;
    throw err;
  }
  return body;
}

try {
  const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
  const token = login?.token;
  if (!token) throw new Error("Booking login returned no token");

  // หาโครงการ — เทียบชื่อแบบไม่สนตัวพิมพ์ใหญ่เล็ก เพราะชื่อในฐานข้อมูลสะกดไม่คงที่
  const projects = (await call("/api/admin/projects", {}, token))?.data ?? [];
  const project = projects.find((p) => String(p.name ?? "").trim().toLowerCase() === PROJECT.trim().toLowerCase());
  if (!project) {
    console.error(`ไม่พบโครงการ "${PROJECT}" — ที่มีอยู่: ${projects.map((p) => p.name).join(" · ")}`);
    process.exit(1);
  }
  log(`โครงการ ${project.name} (id ${project.id})`);

  // แบบห้องที่มีอยู่แล้ว ไม่สร้างซ้ำ
  const detail = (await call(`/api/admin/projects/${project.id}`, {}, token))?.data ?? {};
  const existing = new Set((detail.roomTypes ?? []).map((t) => String(t.name ?? "").trim().toLowerCase()));
  if (existing.size) log(`มีแบบห้องอยู่แล้ว ${existing.size} แบบ: ${[...existing].join(" · ")}`);

  // ดึงห้องทั้งหมดของโครงการแบบแบ่งหน้า
  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: project.name });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  const rooms = [...byId.values()];
  log(`โหลดห้องมา ${rooms.length} ห้อง`);
  if (!rooms.length) { console.error("ไม่มีห้องในโครงการนี้ — ยังสร้างแบบห้องจากข้อมูลจริงไม่ได้"); process.exit(1); }

  const { types, skipped } = planRoomTypes(rooms);
  log(`พบประเภทห้อง ${types.length} แบบ · ข้ามล็อบบี้ ${skipped.nonSellable} ห้อง · ข้ามห้องที่ยังไม่ตั้งประเภท ${skipped.noType} ห้อง`);

  const todo = types.filter((t) => !existing.has(t.name.trim().toLowerCase()));
  const already = types.length - todo.length;

  console.log("\nแผนที่จะสร้าง");
  console.log("ชื่อแบบ".padEnd(24), "ห้อง".padStart(5), "ขนาด".padStart(8), "ช่วงขนาด".padStart(14), "ราคา".padStart(12), "นอน".padStart(5), "น้ำ".padStart(5));
  for (const t of types) {
    const mark = existing.has(t.name.trim().toLowerCase()) ? " (มีแล้ว ข้าม)" : "";
    const sr = t.sqmRange && t.sqmRange.min !== t.sqmRange.max ? `${t.sqmRange.min}–${t.sqmRange.max}` : "";
    console.log(
      t.name.padEnd(24), String(t.rooms).padStart(5), String(t.sqm ?? "—").padStart(8), sr.padStart(14),
      baht(t.standardPrice).padStart(12), String(t.bedrooms ?? "?").padStart(5), "?".padStart(5), mark,
    );
  }

  const warn = [];
  for (const t of types) {
    if (t.bedrooms === null) warn.push(`"${t.name}" ถอดจำนวนห้องนอนจากชื่อไม่ได้ → ส่ง 0 ไปก่อน ต้องแก้เองในหน้า Project Management`);
    if (t.sqm === null) warn.push(`"${t.name}" ไม่มีห้องไหนมีขนาดเลย → ส่ง 0`);
    if (t.standardPrice === null) warn.push(`"${t.name}" ไม่มีห้องไหนมีราคาเลย → ส่ง 0`);
    if (t.sqmRange && t.sqmRange.max - t.sqmRange.min > 5) warn.push(`"${t.name}" ขนาดห้องต่างกันถึง ${t.sqmRange.min}–${t.sqmRange.max} ตร.ม. — อาจเป็นหลายแบบที่ใช้ชื่อเดียวกัน ควรตรวจก่อน`);
    if (t.missingPrice) warn.push(`"${t.name}" มี ${t.missingPrice}/${t.rooms} ห้องที่ยังไม่มีราคา`);
    if (t.missingSize) warn.push(`"${t.name}" มี ${t.missingSize}/${t.rooms} ห้องที่ยังไม่มีขนาด`);
  }
  console.log("\n⚠ จำนวนห้องน้ำ: ฐานข้อมูลห้องไม่มีข้อมูลนี้ จึงส่ง 0 ทุกแบบ ต้องกรอกเองในหน้า Project Management");
  for (const w of warn) console.log("⚠", w);

  if (REPORT) {
    writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), project: project.name, apply: APPLY, skipped, types }, null, 2));
    log(`report: ${REPORT}`);
  }

  console.log("");
  if (!todo.length) { log(`ไม่มีอะไรต้องสร้าง (มีอยู่แล้วครบ ${already} แบบ)`); process.exit(0); }
  if (MAX_TYPES > 0 && todo.length > MAX_TYPES) {
    console.error(`หยุดไว้ก่อน: จะสร้าง ${todo.length} แบบ (เกิน MAX_TYPES=${MAX_TYPES}) — ตรวจแผนก่อน แล้วรันซ้ำด้วย MAX_TYPES ที่สูงขึ้นหรือ 0`);
    process.exit(1);
  }
  if (!APPLY) { log(`จะสร้าง ${todo.length} แบบ (ข้าม ${already} แบบที่มีอยู่แล้ว) — ใส่ APPLY=1 เพื่อสร้างจริง`); process.exit(0); }

  let created = 0;
  let skippedDup = 0;
  for (const [i, t] of todo.entries()) {
    const body = toRoomTypeBody(t, (detail.roomTypes?.length ?? 0) + i);
    try {
      await call(`/api/admin/projects/${project.id}/room-types`, { method: "POST", body: JSON.stringify(body) }, token);
      created++;
      log(`สร้าง "${t.name}" (${t.rooms} ห้อง, ${t.sqm ?? 0} ตร.ม., ${baht(t.standardPrice)} บาท)`);
    } catch (e) {
      // 409 = มีชื่อนี้อยู่แล้ว (อาจมีคนสร้างคั่นระหว่างที่สคริปต์ทำงาน) ไม่ใช่ข้อผิดพลาดที่ต้องหยุด
      if (e.status === 409) { skippedDup++; log(`ข้าม "${t.name}" — มีอยู่แล้ว`); continue; }
      throw e;
    }
  }
  log(`เสร็จ: สร้าง ${created} แบบ · ข้ามที่มีอยู่แล้ว ${already + skippedDup} แบบ`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
