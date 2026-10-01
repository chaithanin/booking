#!/usr/bin/env node
/**
 * รวมชื่อประเภทห้องที่สะกดต่างกันให้เป็นค่ามาตรฐานเดียว
 *
 *   BOOKING_USER=… BOOKING_PASSWORD=… node scripts/normalize-room-types.mjs          # ดูแผน ไม่เขียน
 *   BOOKING_USER=… BOOKING_PASSWORD=… APPLY=1 node scripts/normalize-room-types.mjs  # เขียนจริง
 *
 * **ไม่เขียนอะไรจนกว่าจะใส่ APPLY=1** — รันเปล่าคือดูแผนเท่านั้น
 *
 * แก้เฉพาะช่อง Type ของห้อง ไม่แตะอะไรอื่นเลย ผ่าน PATCH /api/admin/rooms/:id
 * จึงได้ audit log และการตรวจแก้ทับกัน (version) ตามปกติของระบบ
 * ไม่แตะตาราง RoomType ใน Project Management (ชื่อแบบห้องมี unique constraint ต่อโครงการ)
 *
 * ค่ามาตรฐานคิดจากทุกโครงการรวมกัน ถ้าบางโครงการตั้งใจสะกดต่างจากที่อื่น ให้รันทีละโครงการ
 * ด้วย PROJECTS=… แผนที่พิมพ์ออกมาบอกโครงการของทุกห้องที่จะแก้ จึงเห็นได้ก่อนว่ามีการรวมข้ามโครงการ
 *
 * env:
 *   BOOKING_API_URL           ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_USER, BOOKING_PASSWORD   บัญชีที่มีสิทธิ์ room.view และ room.edit
 *   APPLY=1                   เขียนจริง (ไม่ใส่ = ดูแผนเท่านั้น)
 *   PROJECTS="Project LOVEIT" จำกัดโครงการ (คั่นด้วย comma)
 *   OVERRIDES="STUDIO=Studio" กำหนดค่ามาตรฐานเองสำหรับกลุ่มที่กำกวม (คั่นด้วย comma)
 *   ALIASES=none              ปิดการแปลงชื่อคนละภาษา (ค่าเริ่มต้นใช้ตารางที่ผู้ดูแลยืนยันไว้)
 *   MAX_CHANGES=100           ถ้าแผนจะแก้มากกว่านี้ให้หยุดไว้ก่อน (0 = ไม่จำกัด)
 *   REPORT=path.json          เขียนแผนเป็นไฟล์
 */
import { writeFileSync } from "node:fs";
import { TYPE_ALIASES, planTypeNormalization, squashType } from "./lib/roomTypes.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const PROJECTS = env("PROJECTS") ? env("PROJECTS").split(",").map((s) => s.trim()).filter(Boolean) : null;
const MAX_CHANGES = Number(env("MAX_CHANGES", "100"));
const REPORT = env("REPORT");
/**
 * ALIASES=none ปิดการแปลงชื่อคนละภาษา · ไม่ใส่ = ใช้ตารางที่ผู้ดูแลระบบยืนยันไว้
 * เพิ่มรายการเองได้ด้วย ALIASES="สตูดิโอพลัส=Studio Plus" (ทับตารางเดิมทั้งชุด)
 */
const ALIASES = env("ALIASES").toLowerCase() === "none" ? {}
  : env("ALIASES") ? Object.fromEntries(env("ALIASES").split(",").map((s) => s.trim()).filter(Boolean).map((pair) => {
      const i = pair.indexOf("=");
      if (i < 1) throw new Error(`ALIASES ต้องเป็นรูปแบบ "<ชื่อเดิม>=<ชื่อปลายทาง>" — ได้ "${pair}"`);
      return [squashType(pair.slice(0, i)), pair.slice(i + 1).trim()];
    }))
  : TYPE_ALIASES;

const OVERRIDES = Object.fromEntries(
  env("OVERRIDES").split(",").map((s) => s.trim()).filter(Boolean).map((pair) => {
    const i = pair.indexOf("=");
    if (i < 1) throw new Error(`OVERRIDES ต้องเป็นรูปแบบ "<กลุ่ม>=<ค่ามาตรฐาน>" — ได้ "${pair}"`);
    return [squashType(pair.slice(0, i)), pair.slice(i + 1).trim()];
  }),
);

const log = (...a) => console.log(new Date().toISOString(), ...a);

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

  // ดึงห้องทั้งหมดแบบแบ่งหน้า — ต้องใช้ /api/admin/rooms/list เพราะต้องได้ id และ version
  // ตัดห้องซ้ำด้วย id เพราะถ้า PROJECTS ที่ส่งมาคาบเกี่ยวกัน ห้องเดียวกันจะถูกดึงมาหลายรอบ
  // แล้วจะได้แผนแก้ห้องเดิมซ้ำ ซึ่งรอบที่สองจะชน 409 เพราะ version ขยับไปแล้ว
  const byId = new Map();
  const projectList = PROJECTS ?? [""];
  for (const project of projectList) {
    for (let page = 1; ; page++) {
      const qs = new URLSearchParams({ page: String(page), limit: "500", ...(project ? { project } : {}) });
      const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
      const batch = res?.data ?? [];
      for (const r of batch) if (r?.id) byId.set(r.id, r);
      if (page >= (res?.pages ?? 1) || batch.length === 0) break;
    }
  }
  const rooms = [...byId.values()];
  log(`โหลดห้องมา ${rooms.length} ห้อง${PROJECTS ? ` (เฉพาะ ${PROJECTS.join(", ")})` : ""}`);

  const plan = planTypeNormalization(rooms, { overrides: OVERRIDES, aliases: ALIASES });

  log(`ประเภทห้องที่ใช้อยู่ ${plan.allTypes.length} แบบ:`);
  for (const [t, n] of plan.allTypes) log(`    "${t}" = ${n}`);

  if (plan.groups.length) {
    log(`กลุ่มที่สะกดต่างกันและรวมได้ ${plan.groups.length} กลุ่ม:`);
    for (const g of plan.groups) {
      log(`    ${g.spellings.map(([s, n]) => `"${s}"=${n}`).join(" · ")} → "${g.canonical}" (${g.source === "override" ? "สั่งเอง" : "เสียงข้างมาก"})`);
    }
  } else {
    log("ไม่มีกลุ่มที่สะกดต่างกันแล้วรวมได้");
  }

  if (plan.ambiguous.length) {
    log(`⚠ กำกวม ${plan.ambiguous.length} กลุ่ม — ใช้เท่ากัน ไม่แก้ให้ ต้องเลือกเองด้วย OVERRIDES:`);
    for (const a of plan.ambiguous) {
      log(`    ${a.spellings.map(([s, n]) => `"${s}"=${n}`).join(" · ")}  →  OVERRIDES="${a.squash}=<ค่าที่ต้องการ>"`);
    }
  }

  // โชว์ตารางแมปที่ใช้อยู่ทุกครั้ง ให้เห็นว่าการเปลี่ยนภาษามาจากคำสั่งอะไร ไม่ใช่สคริปต์เดา
  const aliasPairs = Object.entries(ALIASES);
  if (aliasPairs.length) {
    log(`ตารางแมปชื่อคนละภาษาที่ใช้ (ผู้ดูแลระบบกำหนด) ${aliasPairs.length} รายการ:`);
    for (const [from, to] of aliasPairs) log(`    "${from}" → "${to}"`);
  } else {
    log("ไม่ใช้ตารางแมปชื่อคนละภาษา (ALIASES=none)");
  }

  const byReason = { alias: plan.changes.filter((c) => c.reason === "alias"), spelling: plan.changes.filter((c) => c.reason === "spelling") };
  log(`สรุป: จะแก้ ${plan.changes.length} ห้อง (เปลี่ยนภาษา ${byReason.alias.length}, สะกดต่างกัน ${byReason.spelling.length}), ไม่เปลี่ยน ${plan.unchanged} ห้อง`);

  // การเปลี่ยนภาษามีจำนวนมากและเหมือนกันทุกห้อง สรุปเป็นกลุ่มพอ ส่วนสะกดต่างกันพิมพ์ครบทุกห้อง
  if (byReason.alias.length) {
    const grouped = new Map();
    for (const c of byReason.alias) {
      const k = `"${c.from}" → "${c.to}"`;
      grouped.set(k, (grouped.get(k) ?? 0) + 1);
    }
    log("  เปลี่ยนภาษา:");
    for (const [k, n] of [...grouped.entries()].sort((a, b) => b[1] - a[1])) log(`    ${k} = ${n} ห้อง`);
  }
  if (byReason.spelling.length) {
    log("  สะกดต่างกัน:");
    for (const c of byReason.spelling) log(`    ${c.project} / ${c.building} / ${c.room}: "${c.from}" → "${c.to}"`);
  }

  if (REPORT) {
    writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), apply: APPLY, projects: PROJECTS, overrides: OVERRIDES, aliases: ALIASES, ...plan }, null, 2));
    log(`report: ${REPORT}`);
  }

  if (!plan.changes.length) { log("ไม่มีอะไรต้องแก้ จบ"); process.exit(0); }

  if (MAX_CHANGES > 0 && plan.changes.length > MAX_CHANGES) {
    log(`⛔ แผนจะแก้ ${plan.changes.length} ห้อง มากกว่า MAX_CHANGES=${MAX_CHANGES} — หยุดไว้ก่อน ตรวจแผนแล้วตั้ง MAX_CHANGES ใหม่ถ้ายืนยัน`);
    process.exit(1);
  }

  if (!APPLY) { log("โหมดดูแผน ไม่ได้เขียนอะไร — ใส่ APPLY=1 เมื่อตรวจแผนแล้วยืนยัน"); process.exit(0); }

  let ok = 0;
  const failed = [];
  for (const c of plan.changes) {
    try {
      await call(`/api/admin/rooms/${encodeURIComponent(c.id)}`, { method: "PATCH", body: JSON.stringify({ Type: c.to, version: c.version }) }, token);
      ok++;
    } catch (e) {
      // 409 = มีคนแก้ห้องนี้ไปแล้วหลังเราอ่านมา ข้ามไว้ ไม่เขียนทับของเขา
      failed.push({ ...c, error: e.status === 409 ? "มีคนแก้ห้องนี้ไปแล้ว (409) — รันใหม่อีกรอบ" : String(e.message).slice(0, 160) });
    }
  }
  log(`เขียนแล้ว: สำเร็จ ${ok} ห้อง, ไม่สำเร็จ ${failed.length} ห้อง`);
  for (const f of failed) log(`    ⚠ ${f.project} / ${f.building} / ${f.room}: ${f.error}`);
  process.exit(failed.length ? 1 : 0);
} catch (e) {
  console.error("ล้มเหลว:", e?.message || e);
  process.exit(1);
}
