#!/usr/bin/env node
/**
 * รวมห้องที่ Mango ขายเป็นยูนิตเดียว ให้ฝั่ง Booking เป็นยูนิตเดียวตามนั้น
 *
 *   MANGO_USER=… MANGO_PASS=… MANGO_MAINCODE=MG3 BOOKING_TOKEN=… \
 *     node scripts/merge-mango-rooms.mjs                                   # ดูแผน ไม่เขียน
 *   … APPLY=1 CONFIRM="รวมห้องตาม Mango" node scripts/merge-mango-rooms.mjs # เขียนจริง
 *
 * **ไม่เขียนอะไรจนกว่าจะใส่ APPLY=1 พร้อม CONFIRM** — รันเปล่าคือดูแผนเท่านั้น
 *
 * ทำสองเรื่อง
 *   1. ห้องที่ Mango บันทึกเป็นรหัสรวม (2024-2025, 4501-4502-4503) แต่ Booking ยังแยกขายอยู่
 *      → เปลี่ยนรหัสห้องที่เก็บไว้เป็นรหัสรวม (เห็นเลขห้องเดิมครบทุกห้อง)
 *        เอา **ขนาดและราคาจาก Mango**
 *      → ห้องที่ถูกกลืน "ปิดไว้": สถานะ Reserved + เติมคำว่า NO ACTIVE ในหมายเหตุ
 *        (ดูเหตุผลที่เลือกวิธีนี้ในหัวไฟล์ scripts/lib/mangoMerge.mjs)
 *        ไม่ลบห้องทิ้ง ประวัติยังอยู่ครบและเลิกรวมได้
 *   2. ชื่ออาคารที่สะกดไม่ตรงกับ Mango (Marina: VICTORIA ฝั่ง Booking ↔ MGB)
 *      → แก้ให้ตรง ไม่งั้นห้องกลุ่มนี้จับคู่กับ Mango ไม่ติดตลอดไป
 *
 * เขียนผ่าน PATCH /api/admin/rooms/:id ทีละห้อง จึงได้ประวัติการแก้ (RoomAudit)
 * และการกันแก้ทับกัน (version) ตามปกติของระบบ — ไม่ยิง SQL ตรง
 *
 * ฝั่ง Mango อ่านอย่างเดียวเสมอ สคริปต์นี้ไม่เขียนอะไรกลับไปที่ Mango
 *
 * env:
 *   MANGO_USER, MANGO_PASS           บัญชี Mango (อ่านอย่างเดียว)
 *   MANGO_MAINCODE                   บริษัทใน Mango — **Marina = MG3** (ค่าเริ่มต้นของไลบรารีคือ MG1)
 *   MANGO_BASE_URL                   ค่าเริ่มต้น production.re
 *   BOOKING_API_URL                  ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_TOKEN                    หรือ BOOKING_USER / BOOKING_PASSWORD
 *                                    (บัญชีที่ไม่ได้ใส่มา สคริปต์จะถามตอนรัน รหัสผ่านไม่แสดงขณะพิมพ์)
 *                                    ต้องมีสิทธิ์ room.view, room.edit, room.price_edit, room.status_edit
 *   PROJECT="MARINA GOLDEN BAY VICTORIA"   โครงการเดียวต่อรอบ (ค่าเริ่มต้นนี้)
 *   BUILDING_RENAME="VICTORIA=MGB"   ชื่ออาคารที่ต้องแก้ให้ตรง Mango (none = ไม่แก้)
 *   FIELDS=size,price                ช่องที่รับค่าจาก Mango (ค่าเริ่มต้นทั้งสอง)
 *                                    FIELDS=none = รวมห้องและปิดห้องที่ถูกกลืนอย่างเดียว ไม่แตะขนาด/ราคา
 *   PRICE_MODE=quota|ratio|tc|all    ค่าเริ่มต้น quota: asking_price2 → TC/TQ · asking_price → FQ (กติกาเดียวกับตัวซิงก์)
 *   APPLY=1 CONFIRM="รวมห้องตาม Mango"    เขียนจริง
 *   MAX_UNITS=15 MAX_ROOMS=40        กันพลาด แผนใหญ่กว่านี้หยุดไว้ก่อน (0 = ไม่จำกัด)
 *   REPORT=path.json                 เขียนแผนละเอียดเป็นไฟล์
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { analyzeUnits, indexMapStatuses, mangoRowsToBooking, mapDataRows, projectCodesFor } from "./lib/mangoProbe.mjs";
import { DEFAULT_PRICE_MODE, PRICE_MODES, applyMapStatuses } from "./lib/mangoSync.mjs";
import { credentialProblem, mangoCredentialProblem } from "./lib/bookingAuth.mjs";
import { promptMissingCredentials } from "./lib/promptCredentials.mjs";
import {
  CLOSED_NOTE, CLOSED_STATUS, DEFAULT_MAX_ROOMS, DEFAULT_MAX_UNITS,
  MERGEABLE_FIELDS, SELLABLE_STATUSES, patchOperations, planBuildingRenames, planMergedUnits, planOrphanClosures, summarizeMergePlan,
} from "./lib/mangoMerge.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
// ค่าที่ไม่ได้ให้มาทาง environment จะถูกถามตอนรัน (เฉพาะเมื่อรันจากหน้าจอ) — รหัสผ่านไม่แสดงขณะพิมพ์
const creds = await promptMissingCredentials({
  mangoUser: env("MANGO_USER"), mangoPass: env("MANGO_PASS"), bookingUser: env("BOOKING_USER"), bookingPassword: env("BOOKING_PASSWORD"), bookingToken: env("BOOKING_TOKEN"),
});
const MANGO_USER = creds.mangoUser;
const MANGO_PASS = creds.mangoPass;
const BOOKING_USER = creds.bookingUser;
const BOOKING_PASSWORD = creds.bookingPassword;
const BOOKING_TOKEN = creds.bookingToken;
const MAINCODE = env("MANGO_MAINCODE");
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const PROJECT = env("PROJECT", "MARINA GOLDEN BAY VICTORIA");
const PRICE_MODE = PRICE_MODES.includes(env("PRICE_MODE").toLowerCase()) ? env("PRICE_MODE").toLowerCase() : DEFAULT_PRICE_MODE;
const APPLY = ["1", "true", "yes"].includes(env("APPLY").toLowerCase());
const CONFIRM = env("CONFIRM");
const CONFIRM_PHRASE = "รวมห้องตาม Mango";
const MAX_UNITS = Number(env("MAX_UNITS", String(DEFAULT_MAX_UNITS)));
const MAX_ROOMS = Number(env("MAX_ROOMS", String(DEFAULT_MAX_ROOMS)));
const REPORT = env("REPORT");
/**
 * ช่องที่รับค่าจาก Mango — ค่าเริ่มต้นคือขนาดและราคา
 * FIELDS=none รวมห้องและปิดห้องที่ถูกกลืนอย่างเดียว ไม่แตะขนาด/ราคาเลย
 * ใช้เมื่อต้องรีบปิดช่องขายซ้ำ แต่ยังไม่ได้ตรวจว่าราคาของ Mango ถูกต้อง
 */
const FIELDS = ["none", "0", "no"].includes(env("FIELDS").toLowerCase()) ? []
  : env("FIELDS") ? env("FIELDS").split(",").map((f) => f.trim().toLowerCase()).filter((f) => MERGEABLE_FIELDS.includes(f))
  : MERGEABLE_FIELDS;

/** ปิดห้องที่ถูกกลืนไปก่อนหน้านี้แต่ยังปิดไม่สนิท (รหัสห้องมีคำว่า NO ACTIVE) — ปิดด้วย CLOSE_ORPHANS=0 */
const CLOSE_ORPHANS = !["0", "false", "no"].includes(env("CLOSE_ORPHANS").toLowerCase());
/** ชื่ออาคารที่ต้องแก้ให้ตรงกับ Mango — ค่าเริ่มต้นเป็นเคสของ Marina ปิดด้วย BUILDING_RENAME=none */
function parseBuildingRename(raw) {
  if (raw.toLowerCase() === "none") return {};
  const pairs = (raw || "VICTORIA=MGB").split(",").map((s) => s.trim()).filter(Boolean);
  const out = {};
  for (const pair of pairs) {
    const i = pair.indexOf("=");
    if (i < 1) {
      console.error(`BUILDING_RENAME ต้องเป็นรูปแบบ "<ชื่อเดิม>=<ชื่อใหม่>" คั่นหลายคู่ด้วย comma — ได้ "${pair}"`);
      process.exit(2);
    }
    out[pair.slice(0, i).trim().toUpperCase()] = pair.slice(i + 1).trim().toUpperCase();
  }
  return out;
}
const BUILDING_RENAME = parseBuildingRename(env("BUILDING_RENAME"));

const log = (...a) => console.log(new Date().toISOString(), ...a);
const money = (n) => (n === null || n === undefined ? "—" : Number(n).toLocaleString("en-US"));
const SELLABLE_LABEL = SELLABLE_STATUSES.join(" / ");

const mangoProblem = mangoCredentialProblem({ user: MANGO_USER, password: MANGO_PASS });
if (mangoProblem) { console.error(mangoProblem); process.exit(2); }
const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) { console.error(credProblem); process.exit(2); }
if (!PROJECT) { console.error("ต้องระบุ PROJECT (ชื่อโครงการฝั่ง Booking) — สคริปต์นี้ทำทีละโครงการ"); process.exit(2); }
// Marina อยู่คนละบริษัทใน Mango (MG3) ถ้าเข้าด้วย MG1 จะไม่เจอโครงการเลยแล้วแผนจะว่างเปล่า
if (/marina/i.test(PROJECT) && MAINCODE && MAINCODE.toUpperCase() !== "MG3") {
  log(`⚠ PROJECT เป็น Marina แต่ MANGO_MAINCODE=${MAINCODE} — Marina อยู่บริษัท MG3 (มาริน่า โกลเด้น เบย์ วิคทอเรีย)`);
}

async function call(path, init = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...init,
    headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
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
  // 1. Mango — อ่านอย่างเดียว
  const mango = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: MANGO_USER, password: MANGO_PASS, maincode: MAINCODE || undefined });
  const auth = await mango.login();
  log(`Mango: เข้าระบบแล้ว (${auth.method}, ${auth.maincode})`);
  const study = analyzeUnits(await mango.fetchDatasets());
  const { rows: rawRows } = mangoRowsToBooking(study.preview, { onlyProjects: [PROJECT] });
  log(`Mango: ${rawRows.length} ห้องในโครงการ "${PROJECT}"`);

  const picked = projectCodesFor(study.rooms, [PROJECT]);
  if (!picked.matched.length) {
    log(`ชื่อโครงการที่ Mango บริษัทนี้มี: ${picked.available.join(" · ") || "(ไม่มี)"}`);
    throw new Error(`ไม่พบโครงการ "${PROJECT}" ใน Mango — หยุดไว้ก่อน ไม่งั้นแผนจะว่างเปล่าทั้งที่ยังไม่ได้เทียบอะไร`);
  }

  // ขนาดห้องมีเฉพาะในผังโครงการ (mapeditor/mapdata) ชุดธุรกรรมไม่ส่งมา
  const merged = { byBuildingCode: new Map(), byCode: new Map(), sizeByBuildingCode: new Map(), sizeByCode: new Map(), buildings: [], tally: {}, rows: 0 };
  for (const code of picked.codes) {
    const idx = indexMapStatuses(mapDataRows(await mango.fetchMapData(code)));
    for (const [k, v] of idx.byBuildingCode) merged.byBuildingCode.set(k, v);
    for (const [k, v] of idx.byCode) if (!merged.byCode.has(k)) merged.byCode.set(k, v);
    for (const [k, v] of idx.sizeByBuildingCode) merged.sizeByBuildingCode.set(k, v);
    for (const [k, v] of idx.sizeByCode) if (!merged.sizeByCode.has(k)) merged.sizeByCode.set(k, v);
    for (const b of idx.buildings ?? []) if (!merged.buildings.includes(b)) merged.buildings.push(b);
    merged.rows += idx.rows;
    log(`Mango ผัง ${code}: ${idx.rows} ห้อง (อาคาร: ${(idx.buildings ?? []).join(", ") || "?"})`);
  }
  const mapInfo = merged.rows ? applyMapStatuses(rawRows, merged) : null;
  const mangoRows = mapInfo ? mapInfo.rows : rawRows;
  if (!mapInfo) log("⚠ อ่านผังโครงการไม่ได้ — จะไม่มีขนาดห้องจาก Mango (ราคายังมีจากชุดธุรกรรม)");

  // 2. Booking — ต้องใช้ /api/admin/rooms/list เพราะต้องได้ id และ version
  let token = BOOKING_TOKEN;
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  else {
    const login = await call("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }
  const byId = new Map();
  for (let page = 1; ; page++) {
    const qs = new URLSearchParams({ page: String(page), limit: "500", project: PROJECT });
    const res = await call(`/api/admin/rooms/list?${qs}`, {}, token);
    const batch = res?.data ?? [];
    for (const r of batch) if (r?.id) byId.set(r.id, r);
    if (page >= (res?.pages ?? 1) || batch.length === 0) break;
  }
  const rooms = [...byId.values()];
  log(`Booking: โหลดห้องมา ${rooms.length} ห้อง`);
  if (!rooms.length) throw new Error(`Booking ไม่มีห้องในโครงการ "${PROJECT}" — ตรวจชื่อโครงการให้ตรงกับที่ใช้ในระบบก่อน`);
  const buildingTally = rooms.reduce((acc, r) => { const b = String(r.Building || "(ว่าง)").toUpperCase(); acc[b] = (acc[b] ?? 0) + 1; return acc; }, {});
  log(`  อาคารฝั่ง Booking: ${Object.entries(buildingTally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(", ")}`);
  log(`  อาคารฝั่ง Mango (ในผัง): ${merged.buildings.join(", ") || "(ไม่มี)"}`);

  // 3. แผน — แก้ชื่ออาคารก่อน แล้วจับคู่ห้องรวมบนชื่ออาคารที่แก้แล้ว
  const bld = planBuildingRenames(rooms, BUILDING_RENAME, { project: PROJECT });
  const plan = planMergedUnits(mangoRows, bld.rooms, { project: PROJECT, priceMode: PRICE_MODE, fields: FIELDS });
  const orphans = CLOSE_ORPHANS ? planOrphanClosures(bld.rooms, { project: PROJECT }) : { close: [], alreadyClosed: [] };
  const ops = patchOperations({ buildingChanges: bld.changes, units: plan.units, align: plan.align, orphanClosures: orphans.close });
  const s = summarizeMergePlan(plan);

  log("");
  log(`แผน (โครงการ ${PROJECT}, รับค่าจาก Mango: ${FIELDS.join(" + ") || "ไม่รับเลย (รวมห้องและปิดห้องเท่านั้น)"}${FIELDS.includes("price") ? `, PRICE_MODE=${PRICE_MODE}` : ""})`);
  log(`  เปลี่ยนชื่ออาคาร ${bld.changes.length} ห้อง · รวมเป็นยูนิตเดียว ${s.units} ยูนิต (เปลี่ยนรหัส ${s.rename} ห้อง + ปิด ${s.close} ห้อง)`);
  log(`  ปิดห้องที่ถูกกลืนไปก่อนหน้านี้แต่ยังปิดไม่สนิท ${orphans.close.length} ห้อง (ปิดสนิทอยู่แล้ว ${orphans.alreadyClosed.length} ห้อง)`);
  log(`  ยูนิตที่รวมไว้แล้วแต่ขนาด/ราคายังไม่ตรง Mango ${s.align} ยูนิต · ตรงกันอยู่แล้วทุกอย่าง ${s.alreadyMerged} ยูนิต`);
  log(`  ต้องให้คนตัดสิน ${s.conflicts} ยูนิต · Booking ไม่มีห้องเลย ${s.notInBooking} ยูนิต`);
  log(`  รวมคำสั่งที่จะยิง ${ops.length} ห้อง`);

  if (bld.changes.length) {
    const grouped = bld.changes.reduce((acc, c) => { const k = `${c.from} → ${c.to}`; (acc[k] ||= []).push(c.room); return acc; }, {});
    for (const [k, list] of Object.entries(grouped)) {
      log(`  ชื่ออาคาร ${k} (${list.length} ห้อง): ${list.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).join(", ")}`);
    }
  }

  if (plan.units.length) {
    log("");
    log(`  ห้องที่จะรวม (ขนาด/ราคาเอาจาก Mango · ห้องที่ถูกกลืนตั้งเป็น ${CLOSED_STATUS} + เติม "${CLOSED_NOTE}" ในหมายเหตุ):`);
    for (const u of plan.units) {
      const k = u.keep;
      log(`    ${u.code}  เก็บห้อง ${k.room}${k.heldBooking ? " (ห้องนี้ถือการจองอยู่ จึงเก็บห้องนี้)" : ""} → รหัสใหม่ ${u.code}`);
      log(`        ขนาด ${k.before.size ?? "—"} → ${u.mango.size ?? "ไม่เปลี่ยน (Mango ไม่ส่งมา)"} ตร.ม. · ราคา ${money(k.before.priceTC)} → ${u.mango.price ? money(Math.round(u.mango.price)) : "ไม่เปลี่ยน (Mango ไม่ส่งมา)"} บาท`);
      log(`        ปิดห้อง ${u.close.map((c) => `${c.room} (${c.status} → ${CLOSED_STATUS})`).join(", ") || "(ไม่มี)"}`);
      log(`        สถานะยูนิตนี้ที่ Mango: ${u.mango.status ?? "?"} · แบบห้องที่ Mango: ${u.mango.type ?? "?"} (สคริปต์นี้ไม่แก้แบบห้องและไม่แก้สถานะ)`);
      // ยูนิตที่ขายรวมไปแล้วมักบันทึกเป็นใบจองใบเดียวกระจายอยู่ทุกห้องย่อย — บอกให้เห็นว่าเป็นกรณีนั้น
      if (u.sharedSale) log(`        ℹ ทุกห้องในยูนิตนี้เป็นใบจองเดียวกัน (${u.holders.map((h) => `${h.room}=${h.status}`).join(", ")}) การรวมไม่ทำให้ใบจองหาย`);
      if (u.missingParts.length) log(`        ⚠ Booking ไม่มีห้อง ${u.missingParts.join(", ")} — รวมจากห้องที่มีเท่านั้น`);
    }
  }

  if (plan.align.length) {
    log("");
    log(`  ยูนิตที่รวมไว้แล้ว แต่ขนาด/ราคายังเป็นของห้องเดี่ยว (แก้เฉพาะสองช่องนี้ ไม่แตะอย่างอื่น):`);
    for (const a of plan.align) {
      const sz = a.body.Size === undefined ? "ตรงแล้ว" : `${a.before.size ?? "—"} → ${a.body.Size}`;
      const pr = a.body.PriceTC === undefined ? "ตรงแล้ว" : `${money(a.before.priceTC)} → ${money(a.body.PriceTC)}`;
      log(`    ${a.room}: ขนาด ${sz} ตร.ม. · ราคา ${pr} บาท`);
    }
  }

  if (orphans.close.length) {
    log("");
    log(`  ห้องที่ถูกกลืนไปก่อนหน้านี้แล้ว (รหัสห้องมีคำว่า NO ACTIVE) แต่ยังปิดไม่สนิท ${orphans.close.length} ห้อง:`);
    for (const o of orphans.close) {
      const why = [o.sellable ? `สถานะยังขายได้ (${o.status}) → ${CLOSED_STATUS}` : null, !o.noteMarked ? `หมายเหตุยังไม่มีคำว่า ${CLOSED_NOTE}` : null].filter(Boolean).join(" · ");
      log(`    ${o.room}: ${why}`);
    }
    log(`    เครื่องหมายในรหัสห้องไม่มีโค้ดส่วนไหนอ่าน — หน้าจองดูแต่สถานะ จึงยังกดจองได้ถ้าสถานะเป็น ${SELLABLE_LABEL}`);
  }

  if (plan.conflicts.length) {
    log("");
    log(`  ⛔ ต้องให้คนตัดสินก่อน ${plan.conflicts.length} ยูนิต (สคริปต์ไม่แตะ):`);
    for (const c of plan.conflicts) log(`    ${c.code}: ${c.detail}`);
  }
  if (plan.notInBooking.length) {
    log("");
    log(`  ℹ Mango มีห้องรวมที่ Booking ไม่มีห้องย่อยเลย ${plan.notInBooking.length} ยูนิต (ไม่สร้างห้องใหม่ให้): ${plan.notInBooking.map((n) => n.code).join(", ")}`);
  }
  if (plan.alreadyMerged.length) {
    // แยกให้เห็นว่ายูนิตไหนมีห้องย่อยที่ถูกปิดไว้ข้างๆ — เป็นปลายทางที่สคริปต์นี้เขียนไว้
    // และเป็นการยืนยันกลับว่าห้องที่ถูกกลืนทุกห้องยัง "ปิดสนิท" อยู่จริงในรอบถัดๆ ไป
    const withParts = plan.alreadyMerged.filter((a) => a.closedParts?.length);
    log(`  ℹ รวมไว้และตรงกันทุกอย่างแล้ว ${plan.alreadyMerged.length} ยูนิต: ${plan.alreadyMerged.map((a) => a.room).join(", ")}`);
    if (withParts.length) {
      const rooms = withParts.reduce((n, a) => n + a.closedParts.length, 0);
      log(`    ในนั้น ${withParts.length} ยูนิตมีห้องย่อยที่ปิดไว้ข้างๆ รวม ${rooms} ห้อง (ยืนยันว่ายังปิดสนิท): ${withParts.map((a) => `${a.room}←${a.closedParts.join("+")}`).join(" · ")}`);
    }
  }

  if (REPORT) {
    writeFileSync(REPORT, JSON.stringify({
      generatedAt: new Date().toISOString(), apply: APPLY, project: PROJECT, priceMode: PRICE_MODE, fields: FIELDS,
      buildingRename: BUILDING_RENAME, closedStatus: CLOSED_STATUS, closedNote: CLOSED_NOTE,
      summary: s, buildingChanges: bld.changes, units: plan.units, align: plan.align, conflicts: plan.conflicts,
      orphanClosures: orphans.close, orphanAlreadyClosed: orphans.alreadyClosed,
      alreadyMerged: plan.alreadyMerged, notInBooking: plan.notInBooking,
      operations: ops.map((o) => ({ room: o.label, kinds: o.kinds, body: o.body })),
    }, null, 2));
    log(`report: ${REPORT}`);
  }

  if (!ops.length) { log("ไม่มีอะไรต้องแก้ จบ"); process.exit(0); }

  if (MAX_UNITS > 0 && plan.units.length > MAX_UNITS) {
    console.error(`⛔ แผนจะรวม ${plan.units.length} ยูนิต มากกว่า MAX_UNITS=${MAX_UNITS} — ตรวจแผนก่อน แล้วตั้ง MAX_UNITS ใหม่ถ้ายืนยัน`);
    process.exit(1);
  }
  if (MAX_ROOMS > 0 && ops.length > MAX_ROOMS) {
    console.error(`⛔ แผนจะแก้ ${ops.length} ห้อง มากกว่า MAX_ROOMS=${MAX_ROOMS} — ตรวจแผนก่อน แล้วตั้ง MAX_ROOMS ใหม่ถ้ายืนยัน`);
    process.exit(1);
  }

  if (!APPLY) {
    log("");
    log(`โหมดดูแผน ไม่ได้เขียนอะไร — ถ้าตรวจแล้วยืนยัน ใส่ APPLY=1 CONFIRM="${CONFIRM_PHRASE}"`);
    process.exit(0);
  }
  if (CONFIRM !== CONFIRM_PHRASE) {
    console.error(`APPLY=1 ต้องมาพร้อม CONFIRM="${CONFIRM_PHRASE}" (ได้ "${CONFIRM}")`);
    process.exit(2);
  }

  // 4. เขียน — ปิดห้องที่ถูกกลืนก่อนตามลำดับที่ patchOperations() จัดไว้
  //    (ถ้าเปลี่ยนรหัสก่อนแล้วคำสั่งปิดพลาด จะเหลือห้องที่ยังเปิดขายคู่กับยูนิตรวม = เสี่ยงขายซ้ำ)
  let ok = 0;
  const failed = [];
  for (const op of ops) {
    try {
      await call(`/api/admin/rooms/${encodeURIComponent(op.id)}`, { method: "PATCH", body: JSON.stringify({ ...op.body, version: op.version }) }, token);
      ok++;
      log(`  ✓ ${op.label} [${op.kinds.join("+")}] ${JSON.stringify(op.body)}`);
    } catch (e) {
      const why = e.status === 409 ? "มีคนแก้ห้องนี้ไปแล้ว (409) — รันใหม่อีกรอบ"
        : e.status === 403 ? "ไม่มีสิทธิ์ (403) — บัญชีต้องมี room.edit, room.price_edit และ room.status_edit"
        : String(e.message).slice(0, 200);
      failed.push({ label: op.label, kinds: op.kinds, error: why });
      log(`  ✗ ${op.label} [${op.kinds.join("+")}]: ${why}`);
    }
  }
  log(`เขียนแล้ว: สำเร็จ ${ok} ห้อง, ไม่สำเร็จ ${failed.length} ห้อง`);
  if (failed.length) {
    log("⚠ แผนทำไม่ครบ — ห้องที่ปิดไม่สำเร็จยังเปิดขายอยู่คู่กับยูนิตรวม ให้รันซ้ำอีกรอบ (สคริปต์รันซ้ำได้ ไม่เติมหมายเหตุซ้ำ)");
  }
  process.exit(failed.length ? 1 : 0);
} catch (e) {
  console.error(`merge-mango-rooms ล้มเหลว: ${e?.message || e}`);
  process.exit(1);
}
