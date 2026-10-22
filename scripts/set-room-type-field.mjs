#!/usr/bin/env node
/**
 * ตั้งจำนวนห้องน้ำ (หรือห้องนอน) ให้แบบห้องทั้งโครงการ
 *
 *   BOOKING_TOKEN=… VALUE=1 node scripts/set-room-type-field.mjs                       # ดูแผน ไม่เขียน
 *   BOOKING_TOKEN=… FIELD=standardPrice FROM_ACTUAL=price node scripts/set-room-type-field.mjs
 *   BOOKING_TOKEN=… VALUE=1 APPLY=1 CONFIRM="Project LOVEIT" node scripts/set-room-type-field.mjs
 *
 * แก้ที่ **แบบห้อง** อย่างเดียว ไม่แตะห้องจริงสักห้อง — ไม่ส่ง applyToRooms ไปกับคำขอ
 * ราคา ขนาด รูป สถานะ ลูกค้า ของห้องจึงไม่ถูกแตะ
 *
 * env:
 *   BOOKING_API_URL · BOOKING_TOKEN (หรือ BOOKING_USER/BOOKING_PASSWORD)
 *   PROJECT="Project LOVEIT"         โครงการที่จะแก้
 *   FIELD=bathrooms                  ช่องที่จะแก้ — bathrooms · bedrooms · standardPrice
 *   VALUE=1                          ค่าที่จะใส่ให้ทุกแบบ
 *   FROM_ACTUAL=price                ดึงจากห้องจริงแทนการระบุเอง (price · priceTC · priceFQ · priceTQ · sqm)
 *                                    เป็นตัวเลขชุดเดียวกับที่หน้า Matrix แสดง
 *   ONLY_EMPTY=1                     เติมเฉพาะแบบที่ช่องนั้นยังว่าง ไม่แตะของที่กรอกไว้แล้ว
 *   FROM_PLAN=1                      ดึงจากแผ่น ROOM LAYOUT PLAN (scripts/data/loveit-room-types.json)
 *                                    ใช้ได้กับ bedrooms และ sqm เฉพาะโครงการที่มีแผ่นในไฟล์
 *   OVERRIDES=/path/to.json          แก้รายแบบ {"C · TYPE 012": 2} ชนะ VALUE และชนะ FROM_PLAN
 *   ONLY_BUILDING=C หรือ "C,D"       ทำเฉพาะตึกที่ระบุ
 *   APPLY=1 CONFIRM="ชื่อโครงการ"     เขียนจริง ต้องพิมพ์ชื่อโครงการให้ตรง
 *   MAX_CHANGES=100                  กันพลาด ถ้าแผนใหญ่เกินนี้จะหยุดไว้ก่อน
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { ACTUAL_SOURCES, planFieldUpdate } from "./lib/roomTypeFields.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const BOOKING_TOKEN = env("BOOKING_TOKEN");
const BOOKING_USER = env("BOOKING_USER");
const BOOKING_PASSWORD = env("BOOKING_PASSWORD");
const PROJECT = env("PROJECT", "Project LOVEIT");
const FIELD = env("FIELD", "bathrooms");
const VALUE = env("VALUE");
const FROM_ACTUAL = env("FROM_ACTUAL");
const ONLY_EMPTY = env("ONLY_EMPTY") === "1";
const OVERRIDES_PATH = env("OVERRIDES");
const FROM_PLAN = env("FROM_PLAN") === "1";
const PLAN_PATH = env("PLAN", resolve(dirname(fileURLToPath(import.meta.url)), "data/loveit-room-types.json"));
/** ช่องที่แผ่นบอกได้ — ราคาไม่อยู่บนแผ่น จึงดึงจากแผ่นไม่ได้ */
const PLAN_FIELDS = ["bedrooms", "sqm"];
const ONLY_BUILDING = env("ONLY_BUILDING").toUpperCase().split(/[,\s]+/).filter(Boolean);
const APPLY = env("APPLY") === "1";
const CONFIRM = env("CONFIRM");
const MAX_CHANGES = Number(env("MAX_CHANGES", "100"));

const log = (...a) => console.log(new Date().toISOString(), ...a);
const label = FIELD === "bathrooms" ? "ห้องน้ำ" : FIELD === "bedrooms" ? "ห้องนอน" : FIELD === "sqm" ? "ขนาด" : "ราคามาตรฐาน";

const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) {
  console.error(credProblem);
  process.exit(2);
}
if (FROM_ACTUAL && !ACTUAL_SOURCES.includes(FROM_ACTUAL)) {
  console.error(`FROM_ACTUAL ต้องเป็น ${ACTUAL_SOURCES.join(" · ")} ไม่ใช่ "${FROM_ACTUAL}"`);
  process.exit(2);
}
if (FROM_PLAN && !PLAN_FIELDS.includes(FIELD)) {
  console.error(`FROM_PLAN ใช้ได้กับ ${PLAN_FIELDS.join(" · ")} เท่านั้น — แผ่นไม่ได้บอก "${FIELD}"`);
  process.exit(2);
}
if (!VALUE && !OVERRIDES_PATH && !FROM_ACTUAL && !FROM_PLAN) {
  console.error("ต้องมี VALUE (ค่าที่จะใส่ให้ทุกแบบ) · FROM_ACTUAL (ดึงจากห้องจริง) · FROM_PLAN (ดึงจากแผ่น) หรือ OVERRIDES (ไฟล์ระบุรายแบบ)");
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

  /**
   * ค่าจากแผ่น ROOM LAYOUT PLAN — ใช้เป็นค่าตั้งต้นรายแบบ ไม่ทับสิ่งที่ระบุมาใน OVERRIDES
   *
   * จำเป็นเพราะชื่อแบบห้องของ LOVEIT เป็น "A · TYPE 009" ซึ่งไม่บอกจำนวนห้องนอน
   * ตัวกรองกับช่องค้นหาของหน้าจองจึงต้องพึ่งเลขในแม่แบบ ถ้าเลขหายไปห้องจะหายไปทั้งก้อน
   */
  if (FROM_PLAN) {
    if (!existsSync(PLAN_PATH)) throw new Error(`ไม่พบแผ่น ${PLAN_PATH}`);
    const sheet = JSON.parse(readFileSync(PLAN_PATH, "utf8"));
    const sheetProject = String(sheet?.project ?? "").trim();
    if (sheetProject.toLowerCase() !== PROJECT.trim().toLowerCase()) {
      throw new Error(`แผ่นนี้เป็นของ "${sheetProject}" ไม่ใช่ "${PROJECT}" — ดึงข้ามโครงการไม่ได้`);
    }
    let taken = 0;
    for (const row of sheet?.types ?? []) {
      const name = `${String(row.building).trim()} · ${String(row.type).trim()}`;
      if (overrides[name] !== undefined) continue;
      if (row[FIELD] === undefined || row[FIELD] === null) continue;
      overrides[name] = row[FIELD];
      taken++;
    }
    log(`อ่านค่า ${FIELD} จากแผ่น ${taken} แบบ`);
  }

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

  const plan = planFieldUpdate(types, FIELD, { value: VALUE === "" ? null : VALUE, overrides, onlyBuilding: ONLY_BUILDING, fromActual: FROM_ACTUAL || undefined, onlyEmpty: ONLY_EMPTY });

  if (plan.unknownOverrides.length) {
    console.error(`\n⚠ ชื่อแบบห้องในไฟล์ OVERRIDES ที่ไม่มีอยู่จริง ${plan.unknownOverrides.length} ชื่อ — น่าจะพิมพ์ผิด แก้ก่อนแล้วค่อยรันใหม่`);
    for (const n of plan.unknownOverrides) console.error(`   ${n}`);
    process.exit(1);
  }

  const money = (n) => Number(n ?? 0).toLocaleString("en-US");
  const isPrice = FIELD === "standardPrice";
  const w = isPrice ? 11 : 6;

  console.log(`\n${label}ที่จะตั้ง`);
  console.log("แบบห้อง".padEnd(18), "ขนาด".padStart(7), "ห้อง".padStart(5), "เดิม".padStart(w), "→", "ใหม่".padStart(w), "  ที่มา");
  for (const c of plan.change) {
    const fmt = (n) => (isPrice ? money(n) : String(n)).padStart(w);
    console.log(
      String(c.type.name).padEnd(18),
      String(c.type.sqm ?? "—").padStart(7),
      String(c.type.units ?? "—").padStart(5),
      fmt(c.from), "→", fmt(c.to),
      " ", c.byOverride ? "ระบุรายแบบ" : c.fromRooms ? `ห้องจริง (${FROM_ACTUAL})` : "ค่ารวม",
    );
  }

  // ราคาของแม่แบบมีช่องเดียว แต่ห้องจริงเก็บแยก TC/FQ/TQ — ถ้าสามโควตาไม่เท่ากัน
  // ตั้งค่าเดียวย่อมไม่ตรงอย่างน้อยหนึ่งโควตา ต้องเห็นก่อนเขียน
  if (isPrice) {
    const split = plan.change.filter((c) => {
      const a = c.type.actual ?? {};
      const vals = [a.priceTC, a.priceFQ, a.priceTQ].filter((v) => Number(v) > 0);
      return new Set(vals).size > 1;
    });
    if (split.length) {
      console.log(`\n⚠ แบบที่ห้องจริงตั้งราคาแยกตามโควตา ${split.length} แบบ — แม่แบบเก็บราคาเดียว จะไม่ตรงบางโควตา`);
      for (const c of split) {
        const a = c.type.actual ?? {};
        console.log(`   ${c.type.name} · TC ${money(a.priceTC)} · FQ ${money(a.priceFQ)} · TQ ${money(a.priceTQ)}`);
      }
      console.log("   (ราคาที่ลูกค้าเห็นมาจากห้องจริง ไม่ใช่แม่แบบ ค่านี้ใช้เป็นค่าตั้งต้นของห้องใหม่เท่านั้น)");
    }
  }

  // แบบ 2 ห้องนอนที่จะได้ห้องน้ำเดียว — ผิดปกติพอที่ต้องเห็นก่อนเขียน ไม่ใช่รู้ตอนลูกค้าทัก
  if (FIELD === "bathrooms") {
    const odd = plan.change.filter((c) => Number(c.type.bedrooms) >= 2 && c.to < 2);
    if (odd.length) {
      console.log(`\n⚠ แบบ 2 ห้องนอนที่จะได้ห้องน้ำ ${odd[0].to} ห้อง — มี ${odd.length} แบบ ตรวจก่อนว่าถูกจริง`);
      for (const c of odd) console.log(`   ${c.type.name} · ${c.type.sqm} ตร.ม. · ${c.type.bedrooms} นอน`);
    }
  }

  const kept = plan.skipped.filter((s) => /มีค่าอยู่แล้ว/.test(s.reason));
  if (kept.length) {
    console.log(`\nไม่แตะ ${kept.length} แบบ เพราะมีค่าอยู่แล้ว (สั่ง ONLY_EMPTY=1 ไว้)`);
    for (const k of kept) console.log(`   ${k.type.name} · ปัจจุบัน ${Number(k.type[FIELD] ?? 0).toLocaleString("en-US")}`);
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
