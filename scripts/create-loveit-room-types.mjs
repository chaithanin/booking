#!/usr/bin/env node
/**
 * สร้างแบบห้อง 42 แบบของ Project LOVEIT ตามรายการใน scripts/data/loveit-room-types.json
 *
 *   BOOKING_USER=… BOOKING_PASSWORD=… node scripts/create-loveit-room-types.mjs           # ดูแผน ไม่เขียน
 *   BOOKING_USER=… BOOKING_PASSWORD=… APPLY=1 node scripts/create-loveit-room-types.mjs   # สร้างจริง
 *
 * **ไม่เขียนอะไรจนกว่าจะใส่ APPLY=1** — รันเปล่าคือดูแผนเท่านั้น
 *
 * ต่างจาก scripts/create-room-types.mjs ตรงที่ไฟล์นั้นสรุปแบบห้องจากช่อง Room.type
 * ซึ่งของ LOVEIT มีแค่ 3 ค่า (Studio / 1 Bedroom / 2 Bedroom) ไม่พอจะได้ 42 แบบ
 * ไฟล์นี้จึงใช้รายการที่ผู้ดูแลระบบให้มาเป็นหลัก แล้วไปหาราคามาตรฐานจากห้องจริงเติมให้
 *
 * ไม่แตะห้องเลยแม้แต่ห้องเดียว — เขียนแค่ตาราง RoomType
 * แบบที่มีชื่อนั้นอยู่แล้วจะถูกข้าม (API ตอบ 409) ไม่ทับของเดิม
 *
 * env:
 *   BOOKING_API_URL                  ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_USER, BOOKING_PASSWORD   บัญชีที่มีสิทธิ์ room.view และ project.manage
 *   BOOKING_TOKEN                    ใช้โทเค็นที่ล็อกอินไว้แล้วแทนรหัสผ่าน (ถ้าใส่ จะข้ามการล็อกอิน)
 *                                    เอามาจาก DevTools > Application > Local Storage > app_token
 *   DATA=path.json                   รายการแบบห้อง (ค่าเริ่มต้น scripts/data/loveit-room-types.json)
 *   SIZE_TOLERANCE=2                 ยอมให้ขนาดคลาดได้กี่ ตร.ม. ตอนหาราคา (ค่าเริ่มต้น 0 = ต้องตรงเป๊ะ)
 *                                    ขนาดห้องตึก C/D ในระบบเพี้ยนจากรายการจริง 1–2 ตร.ม.
 *   APPLY=1                          สร้างจริง
 *   REPORT=path.json                 เขียนแผนเป็นไฟล์
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { planLoveitTypes, toRoomTypeBody } from "./lib/loveitTypes.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const DATA = env("DATA", resolve(here, "data/loveit-room-types.json"));
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const SIZE_TOLERANCE = Number(env("SIZE_TOLERANCE", "0"));
const REPORT = env("REPORT");

const log = (...a) => console.log(new Date().toISOString(), ...a);
const baht = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-US"));

// มีโทเค็นแล้วไม่ต้องใช้รหัสผ่าน — สะดวกกว่าเวลาไม่อยากพิมพ์รหัสผ่านบนเครื่องที่ใช้ร่วมกัน
if (!BOOKING_TOKEN) {
  const missing = [["BOOKING_USER", BOOKING_USER], ["BOOKING_PASSWORD", BOOKING_PASSWORD]].filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) { console.error(`Missing env: ${missing.join(", ")} (หรือใส่ BOOKING_TOKEN แทน)`); process.exit(2); }
}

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
  const file = JSON.parse(readFileSync(DATA, "utf8"));
  const rows = file.types ?? [];
  const PROJECT = file.project ?? "Project LOVEIT";
  if (!rows.length) { console.error(`ไม่มีรายการแบบห้องในไฟล์ ${DATA}`); process.exit(1); }

  let token = BOOKING_TOKEN;
  if (token) {
    log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  } else {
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
  log(`โครงการ ${project.name} (id ${project.id})`);

  const detail = (await call(`/api/admin/projects/${project.id}`, {}, token))?.data ?? {};
  const existing = new Set((detail.roomTypes ?? []).map((t) => String(t.name ?? "").trim().toLowerCase()));
  if (existing.size) log(`มีแบบห้องอยู่แล้ว ${existing.size} แบบ`);

  // ดึงห้องจริงมาหาราคามาตรฐานของแต่ละ ตึก+ขนาด
  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: project.name });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  const rooms = [...byId.values()];
  log(`โหลดห้องมา ${rooms.length} ห้อง (ใช้หาราคาเท่านั้น ไม่แก้ไขห้อง)`);

  // ขนาดห้องที่มีอยู่จริงในระบบ แยกตามตึก — ไว้เทียบว่ารายการแบบห้องตรงกับข้อมูลไหม
  const sizesPerBuilding = new Map();
  for (const r of rooms) {
    const b = String(r.Building ?? "").trim().toUpperCase();
    const size = Math.round(Number(r.SizeValue ?? r.Size ?? 0));
    if (!b || !(size > 0)) continue;
    if (!sizesPerBuilding.has(b)) sizesPerBuilding.set(b, new Map());
    const m = sizesPerBuilding.get(b);
    m.set(size, (m.get(size) ?? 0) + 1);
  }
  console.log("\nขนาดห้องที่มีอยู่จริงในระบบ (ขนาด × จำนวนห้อง)");
  for (const [b, m] of [...sizesPerBuilding].sort((x, y) => x[0].localeCompare(y[0]))) {
    console.log(` ตึก ${b}:`, [...m].sort((x, y) => x[0] - y[0]).map(([sz, n]) => `${sz}×${n}`).join("  "));
  }
  const noSize = rooms.filter((r) => !(Number(r.SizeValue ?? r.Size ?? 0) > 0)).length;
  if (noSize) console.log(` (อีก ${noSize} ห้องยังไม่ได้กรอกขนาด)`);

  const types = planLoveitTypes(rows, rooms, { tolerance: SIZE_TOLERANCE });
  if (SIZE_TOLERANCE > 0) log(`หาราคาแบบยอมขนาดคลาดได้ ±${SIZE_TOLERANCE} ตร.ม. (ขนาดที่บันทึกยังใช้ของรายการจริง)`);
  const perBuilding = new Map();
  for (const t of types) perBuilding.set(t.building, (perBuilding.get(t.building) ?? 0) + 1);

  console.log("\nแผนที่จะสร้าง");
  console.log("ชื่อแบบ".padEnd(18), "ขนาด".padStart(7), "นอน".padStart(5), "น้ำ".padStart(5), "ราคา".padStart(13), "ห้องที่ขนาดตรง".padStart(16));
  for (const t of types) {
    const mark = existing.has(t.name.toLowerCase()) ? " (มีแล้ว ข้าม)" : "";
    const shared = t.sharedWith ? ` · ขนาดนี้มี ${t.sharedWith + 1} แบบ` : "";
    const approx = t.matchedSize !== null && t.matchedSize !== t.sqm ? ` · ราคาจากห้องขนาด ${t.matchedSize}` : "";
    console.log(
      t.name.padEnd(18), String(t.sqm).padStart(7), String(t.bedrooms).padStart(5), "0".padStart(5),
      baht(t.standardPrice).padStart(13), String(t.matchedRooms).padStart(16), approx + shared + mark,
    );
  }
  console.log(`\nรวม ${types.length} แบบ · ${[...perBuilding].map(([b, n]) => `${b} ${n}`).join(" · ")}`);

  const approxMatched = types.filter((t) => t.matchedSize !== null && t.matchedSize !== t.sqm);
  const noPrice = types.filter((t) => t.standardPrice === null);
  const noRooms = types.filter((t) => t.matchedRooms === 0);
  console.log("\n⚠ จำนวนห้องน้ำ: ฐานข้อมูลห้องไม่มีข้อมูลนี้ จึงส่ง 0 ทุกแบบ ต้องกรอกเองในหน้า Project Management");
  if (approxMatched.length) {
    console.log(`⚠ ${approxMatched.length} แบบใช้ราคาจากห้องที่ขนาดไม่ตรงเป๊ะ (ในพิสัย ±${SIZE_TOLERANCE}) — ขนาดที่บันทึกยังเป็นของรายการจริง`);
    for (const t of approxMatched) console.log(`   ${t.name}: รายการ ${t.sqm} · ใช้ราคาจากห้องขนาด ${t.matchedSize} (${t.matchedRooms} ห้อง)`);
  }
  if (noRooms.length) {
    console.log(`⚠ ไม่มีห้องจริงที่ขนาดตรงกับ ${noRooms.length} แบบ — ขนาดในรายการไม่ตรงกับที่กรอกไว้ในระบบ`);
    for (const t of noRooms) {
      // ขนาดที่ใกล้ที่สุดในตึกนั้น ไว้ดูว่าเป็นเรื่องปัดเศษ หรือข้อมูลคนละชุดกันจริงๆ
      const m = sizesPerBuilding.get(t.building.toUpperCase());
      const near = m ? [...m.keys()].sort((a, b) => Math.abs(a - t.sqm) - Math.abs(b - t.sqm)).slice(0, 3) : [];
      console.log(`   ${t.name} ต้องการ ${t.sqm} ตร.ม. · ขนาดที่ใกล้ที่สุดในตึก ${t.building}: ${near.length ? near.join(", ") : "ไม่มีข้อมูลขนาดเลย"}`);
    }
  }
  if (noPrice.length) console.log(`⚠ หาราคามาตรฐานไม่ได้ ${noPrice.length} แบบ จึงส่ง 0: ${noPrice.map((t) => t.name).join(" · ")}`);

  if (REPORT) {
    writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), project: project.name, apply: APPLY, types }, null, 2));
    log(`report: ${REPORT}`);
  }

  const todo = types.filter((t) => !existing.has(t.name.toLowerCase()));
  console.log("");
  if (!todo.length) { log("ไม่มีอะไรต้องสร้าง — มีครบอยู่แล้ว"); process.exit(0); }
  if (!APPLY) { log(`จะสร้าง ${todo.length} แบบ (ข้าม ${types.length - todo.length} แบบที่มีอยู่แล้ว) — ใส่ APPLY=1 เพื่อสร้างจริง`); process.exit(0); }

  let created = 0;
  let skippedDup = 0;
  for (const [i, t] of todo.entries()) {
    const body = toRoomTypeBody(t, (detail.roomTypes?.length ?? 0) + i);
    try {
      await call(`/api/admin/projects/${project.id}/room-types`, { method: "POST", body: JSON.stringify(body) }, token);
      created++;
      log(`สร้าง "${t.name}" (${t.sqm} ตร.ม., ${t.bedrooms} นอน, ${baht(t.standardPrice)} บาท)`);
    } catch (e) {
      if (e.status === 409) { skippedDup++; log(`ข้าม "${t.name}" — มีอยู่แล้ว`); continue; }
      throw e;
    }
  }
  log(`เสร็จ: สร้าง ${created} แบบ · ข้ามที่มีอยู่แล้ว ${types.length - todo.length + skippedDup} แบบ`);
} catch (e) {
  console.error(`ล้มเหลว: ${e.message}`);
  process.exit(1);
}
