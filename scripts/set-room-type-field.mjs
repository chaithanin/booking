#!/usr/bin/env node
/**
 * ตั้งจำนวนห้องน้ำ (หรือห้องนอน) ให้แบบห้องทั้งโครงการ
 *
 *   BOOKING_TOKEN=… VALUE=1 node scripts/set-room-type-field.mjs                       # ดูแผน ไม่เขียน
 *   BOOKING_TOKEN=… VALUE=1 APPLY=1 CONFIRM="Project LOVEIT" node scripts/set-room-type-field.mjs
 *
 * แก้ที่ **แบบห้อง** อย่างเดียว ไม่แตะห้องจริงสักห้อง — ไม่ส่ง applyToRooms ไปกับคำขอ
 * ราคา ขนาด รูป สถานะ ลูกค้า ของห้องจึงไม่ถูกแตะ
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   PROJECT="Project LOVEIT"         โครงการที่จะแก้
 *   FIELD=bathrooms                  ช่องที่จะแก้ — bathrooms หรือ bedrooms เท่านั้น
 *   VALUE=1                          ค่าที่จะใส่ให้ทุกแบบ
 *   OVERRIDES=/path/to.json          แก้รายแบบ {"C · TYPE 012": 2} ชนะ VALUE
 *   ONLY_BUILDING=C หรือ "C,D"       ทำเฉพาะตึกที่ระบุ
 *   APPLY=1 CONFIRM="ชื่อโครงการ"     เขียนจริง ต้องพิมพ์ชื่อโครงการให้ตรง
 *   MAX_CHANGES=100                  กันพลาด ถ้าแผนใหญ่เกินนี้จะหยุดไว้ก่อน
 */
import { existsSync, readFileSync } from "node:fs";
import { planFieldUpdate } from "./lib/roomTypeFields.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT", "Project LOVEIT");
const FIELD = env("FIELD", "bathrooms");
const VALUE = env("VALUE");
const OVERRIDES_PATH = env("OVERRIDES");
const ONLY_BUILDING = env("ONLY_BUILDING").toUpperCase().split(/[,\s]+/).filter(Boolean);
const APPLY = env("APPLY") === "1";
const CONFIRM = env("CONFIRM");
const MAX_CHANGES = Number(env("MAX_CHANGES", "100"));

const log = (...a) => console.log(new Date().toISOString(), ...a);
const label = FIELD === "bathrooms" ? "ห้องน้ำ" : "ห้องนอน";

const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}
if (!VALUE && !OVERRIDES_PATH) {
  console.error("ต้องมี VALUE (ค่าที่จะใส่ให้ทุกแบบ) หรือ OVERRIDES (ไฟล์ระบุรายแบบ)");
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
  const overrides = OVERRIDES_PATH
    ? (existsSync(OVERRIDES_PATH) ? JSON.parse(readFileSync(OVERRIDES_PATH, "utf8")) : (() => { throw new Error(`ไม่พบไฟล์ ${OVERRIDES_PATH}`); })())
    : {};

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
  log(`โครงการ ${project.name} — แบบห้อง ${types.length} แบบ · จะตั้ง${label}${ONLY_BUILDING.length ? ` (เฉพาะตึก ${ONLY_BUILDING.join(", ")})` : ""}`);

  const plan = planFieldUpdate(types, FIELD, { value: VALUE === "" ? null : VALUE, overrides, onlyBuilding: ONLY_BUILDING });

  if (plan.unknownOverrides.length) {
    console.error(`\n⚠ ชื่อแบบห้องในไฟล์ OVERRIDES ที่ไม่มีอยู่จริง ${plan.unknownOverrides.length} ชื่อ — น่าจะพิมพ์ผิด แก้ก่อนแล้วค่อยรันใหม่`);
    for (const n of plan.unknownOverrides) console.error(`   ${n}`);
    process.exit(1);
  }

  console.log(`\n${label}ที่จะตั้ง`);
  console.log("แบบห้อง".padEnd(18), "ขนาด".padStart(7), "นอน".padStart(5), "เดิม".padStart(6), "→", "ใหม่".padStart(5));
  for (const c of plan.change) {
    console.log(
      String(c.type.name).padEnd(18),
      String(c.type.sqm ?? "—").padStart(7),
      String(c.type.bedrooms ?? "—").padStart(5),
      String(c.from).padStart(6), "→", String(c.to).padStart(5),
      c.byOverride ? " (ระบุรายแบบ)" : "",
    );
  }

  // แบบ 2 ห้องนอนที่จะได้ห้องน้ำเดียว — ผิดปกติพอที่ต้องเห็นก่อนเขียน ไม่ใช่รู้ตอนลูกค้าทัก
  if (FIELD === "bathrooms") {
    const odd = plan.change.filter((c) => Number(c.type.bedrooms) >= 2 && c.to < 2);
    if (odd.length) {
      console.log(`\n⚠ แบบ 2 ห้องนอนที่จะได้ห้องน้ำ ${odd[0].to} ห้อง — มี ${odd.length} แบบ ตรวจก่อนว่าถูกจริง`);
      for (const c of odd) console.log(`   ${c.type.name} · ${c.type.sqm} ตร.ม. · ${c.type.bedrooms} นอน`);
    }
  }

  console.log("");
  log(`จะแก้ ${plan.change.length} แบบ · ตรงอยู่แล้ว ${plan.same.length} แบบ · ข้าม ${plan.skipped.length} แบบ`);
  if (!plan.change.length) process.exit(0);

  if (!APPLY) {
    console.log(`\nยังไม่เขียนอะไร — เขียนจริงด้วย APPLY=1 CONFIRM="${project.name}"`);
    process.exit(0);
  }
  if (CONFIRM !== project.name) {
    console.error(`\nต้องใส่ CONFIRM="${project.name}" ให้ตรงชื่อโครงการ จึงจะเขียนจริง`);
    process.exit(2);
  }
  if (plan.change.length > MAX_CHANGES) {
    console.error(`\nแผนใหญ่เกิน MAX_CHANGES (${plan.change.length} > ${MAX_CHANGES}) หยุดไว้ก่อน`);
    process.exit(2);
  }

  let done = 0;
  for (const c of plan.change) {
    // ส่งเฉพาะช่องเดียว และไม่ส่ง applyToRooms — ห้องจริงจะไม่ถูกแตะ
    await call(`/api/admin/room-types/${c.type.id}`, { method: "PATCH", body: JSON.stringify({ [FIELD]: c.to }) }, token);
    done++;
    if (done % 10 === 0) log(`  แก้แล้ว ${done}/${plan.change.length}`);
  }
  log(`เสร็จ: แก้ ${done} แบบ (ไม่ได้แตะห้องจริงสักห้อง)`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
