#!/usr/bin/env node
/**
 * ซิงก์ห้องจาก Mango RE → Booking (Mango เป็นต้นทางความจริง)
 *
 *   MANGO_USER=… MANGO_PASS=… BOOKING_USER=… BOOKING_PASSWORD=… node scripts/sync-mango-rooms.mjs
 *
 * ค่าเริ่มต้นอัปเดต **เฉพาะสถานะ** ของห้องที่มีอยู่แล้วใน Booking (เปิดราคา/พื้นที่/layout เพิ่มได้ด้วย FIELDS)
 *   - ไม่สร้างห้องใหม่ (โหมด import "update") ห้องที่ Mango มีแต่ Booking ไม่มี → รายงานอย่างเดียว
 *   - ไม่แตะข้อมูลลูกค้า เบอร์โทร เซลส์ เอเจนซี่ โควตา ขนาด ราคา วิว ทิศ รูป
 *   - ห้องที่ Booking กำลังจองอยู่ (Pending / Waiting Payment / Reserved / Booked) แล้ว Mango บอกต่าง
 *     จะถูกอัปเดตตาม Mango ตามกติกาที่ตกลงไว้ และถูกบันทึกไว้ในส่วน "ทับการจอง" ของรายงานทุกครั้ง
 *
 * env:
 *   MANGO_USER, MANGO_PASS                 บัญชี Mango (ควรเป็น service account อ่านอย่างเดียว)
 *   MANGO_BASE_URL, MANGO_MAINCODE         ค่าเริ่มต้น production.re / MG1
 *   BOOKING_API_URL                        ค่าเริ่มต้น https://booking.chaithanin.com
 *   BOOKING_USER, BOOKING_PASSWORD         บัญชี Booking ที่มีสิทธิ์ room.import_export
 *   BOOKING_TOKEN                          ใช้โทเค็นที่ล็อกอินไว้แล้วแทนรหัสผ่าน (ถ้าใส่ จะข้ามการล็อกอิน)
 *                                          ** บัญชีที่ไม่ได้ใส่มา สคริปต์จะถามตอนรัน (รหัสผ่านไม่แสดงขณะพิมพ์) —
 *                                             รันจากหน้าจอไม่ต้อง export อะไรเลยก็ได้ งานอัตโนมัติยังต้องใส่ตัวแปรเหมือนเดิม
 *                                          เอามาจาก DevTools › Console: localStorage.getItem("app_token")
 *   DRY_RUN=1                              ดูผลอย่างเดียว ไม่เขียน (แนะนำสำหรับรอบแรก)
 *   PROJECTS="OLYMPUS,Project LOVEIT"      จำกัดโครงการ (ชื่อฝั่ง Booking)
 *   FIELDS="price,status,layout,size"      เลือกสิ่งที่ซิงก์ (ค่าเริ่มต้น: status เท่านั้น)
 *   PRICE_MODE=quota|ratio|tc|all          Booking แยกราคา TC/FQ/TQ — เลือกว่าจะเอาคอลัมน์ไหนของ Mango ไปลงช่องไหน:
 *                                            quota (ค่าเริ่มต้น ตั้งแต่ 17 พ.ย. 2026) asking_price2 → TC และ TQ · asking_price → FQ
 *                                              ห้องที่ Mango ไม่มี asking_price2 จะไม่แตะ TC/TQ และรายงานไว้
 *                                            สามโหมดเดิม เอา asking_price ไปลง TC (ผิดความหมาย — ใช้เมื่อจำเป็นเท่านั้น):
 *                                            ratio คงสัดส่วนโควตาเดิม (FQ ใหม่ = ราคาใหม่ × FQ เดิม ÷ TC เดิม)
 *                                            tc เขียนเฉพาะราคาหลัก+TC ไม่แตะ FQ/TQ
 *                                            all เขียนราคาเดียวกันทุกโควตา (ส่วนต่างโควตาหายไป)
 *   PRICE_SCOPE=available|all              ห้องที่รับราคาจาก Mango — available (ค่าเริ่มต้น) เฉพาะห้องที่ยังว่าง
 *                                          ห้องที่ขาย/จองแล้วคงราคาเดิมและถูกรายงานไว้ · all = ทุกห้อง
 *   THAI_PRICE_COLUMN=asking_price2|bottom_price   คอลัมน์ของใบราคาที่เป็นราคาโควตาไทย (TC/TQ) — ต่างกันตามโครงการ:
 *                                          asking_price2 (ค่าเริ่มต้น) LOVEIT · bottom_price Marina Golden Bay
 *   PRICE_SHEET=path.xlsx                  ใบราคาที่ export จากหน้า Project Unit Price ของ Mango — แหล่งเดียวของราคาโควตาไทย
 *                                          (ราคาโควตาไทย) เพราะชุดข้อมูลที่ดึงสดมีแค่ asking_price · ไม่ใส่ = เทียบได้เฉพาะ FQ
 *   REPORT=path.json                       เขียนรายงานละเอียดเป็นไฟล์
 *   MAX_CONFLICTS=50                       ถ้าจะทับการจองมากกว่านี้ ให้หยุดไว้ก่อน (กันข้อมูลเพี้ยน) 0 = ไม่จำกัด
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { analyzeUnits, indexMapStatuses, mangoRowsToBooking, mapDataRows, projectCodesFor } from "./lib/mangoProbe.mjs";
import { DEFAULT_PRICE_MODE, DEFAULT_PRICE_SCOPE, PRICE_MODES, PRICE_SCOPES, SYNCABLE_FIELDS, applyMapStatuses, planRoomSync, formatOneSidedRooms, splitUnmatched, summarizePlan } from "./lib/mangoSync.mjs";
import { credentialProblem } from "./lib/bookingAuth.mjs";
import { promptMissingCredentials } from "./lib/promptCredentials.mjs";
import { DEFAULT_THAI_PRICE_COLUMN, THAI_PRICE_COLUMNS, overlayPriceSheet, priceSheetRecords } from "./lib/mangoPriceSheet.mjs";
import { readXlsxRows } from "./lib/xlsx.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
// อ่านใบราคาก่อนถามรหัสผ่านและก่อนล็อกอิน Mango — ชื่อไฟล์ผิดหรือไฟล์ผิดชนิดต้องรู้ทันที
// ไม่ใช่หลังจากพิมพ์รหัสผ่านสองชุดและล็อกอินไปแล้ว (เคยเกิด: รันด้วยชื่อไฟล์ตัวอย่างจากคู่มือ)
const PRICE_SHEET = env("PRICE_SHEET");
// คอลัมน์ราคาไทยพิมพ์ผิดต้องหยุด ไม่ใช่ถอยไปใช้ค่าเริ่มต้นเงียบๆ — ไม่งั้นจะเขียนราคาจากคอลัมน์ที่ไม่ได้ตั้งใจ
const THAI_COL = (env("THAI_PRICE_COLUMN") || DEFAULT_THAI_PRICE_COLUMN).toLowerCase();
if (!THAI_PRICE_COLUMNS.includes(THAI_COL)) {
  console.error(`THAI_PRICE_COLUMN=${env("THAI_PRICE_COLUMN")} ไม่รองรับ — ใช้ได้: ${THAI_PRICE_COLUMNS.join(", ")}`);
  process.exit(2);
}
if (env("THAI_PRICE_COLUMN") && !PRICE_SHEET) {
  console.error("THAI_PRICE_COLUMN ใช้ได้เมื่อใส่ PRICE_SHEET ด้วยเท่านั้น — ข้อมูลที่ดึงสดจาก Mango ไม่มีคอลัมน์ราคาไทย");
  process.exit(2);
}
let priceSheetRows = null;
if (PRICE_SHEET) {
  try {
    priceSheetRows = priceSheetRecords(readXlsxRows(PRICE_SHEET), { thaiColumn: THAI_COL });
  } catch (e) {
    const why = e?.code === "ENOENT" ? "ไม่พบไฟล์นี้ — อัปโหลดเข้า Cloud Shell แล้วหรือยัง และชื่อไฟล์ตรงไหม (ดูด้วย ls -lt ~/*.xlsx)" : (e?.message ?? String(e));
    console.error(`PRICE_SHEET=${PRICE_SHEET}\n${why}`);
    process.exit(2);
  }
}
// ค่าที่ไม่ได้ให้มาทาง environment จะถูกถามตอนรัน (เฉพาะเมื่อรันจากหน้าจอ) — รหัสผ่านไม่แสดงขณะพิมพ์
const creds = await promptMissingCredentials({
  mangoUser: env("MANGO_USER"), mangoPass: env("MANGO_PASS"), bookingUser: env("BOOKING_USER"), bookingPassword: env("BOOKING_PASSWORD"), bookingToken: env("BOOKING_TOKEN"),
});
const MANGO_USER = creds.mangoUser;
const MANGO_PASS = creds.mangoPass;
const BOOKING_USER = creds.bookingUser;
const BOOKING_PASSWORD = creds.bookingPassword;
const BOOKING_TOKEN = creds.bookingToken;
const BOOKING = env("BOOKING_API_URL", "https://booking.chaithanin.com").replace(/\/$/, "");
const DRY = ["1", "true", "yes"].includes(env("DRY_RUN").toLowerCase());
const PROJECTS = env("PROJECTS") ? env("PROJECTS").split(",").map((s) => s.trim()).filter(Boolean) : null;
/**
 * ค่าเริ่มต้น **ซิงก์สถานะเท่านั้น** ตามที่ผู้ดูแลระบบกำหนด (5 ต.ค. 2026)
 *   - ไม่แตะพื้นที่ เพราะพื้นที่ของ Mango มีสองค่าที่ไม่ตรงกันเอง
 *     `land_space_final` ของ mapeditor/mapdata (ที่ซิงก์นี้อ่าน) กับ `land_space` ของชุดธุรกรรม (ที่ไฟล์ราคาใช้)
 *     เช่น LOVEIT A115 mapdata บอก 52 ชุดธุรกรรมบอก 50 — ซิงก์จึงเขียนทับพื้นที่ที่นำเข้ามาทุกรอบ
 *     พื้นที่ยังใช้คำนวณสัดส่วนโควตาต่างชาติ 49% ด้วย การเขียนทับไปมาจึงกระทบตัวเลขนั้น
 *     ตอนนี้พื้นที่เป็นของฝั่ง Booking (นำเข้าเอง) จนกว่าข้อมูล Mango สองชุดจะตรงกัน
 *   - ไม่แตะราคา จึงไม่กระทบราคาแยกตามโควตา (TC/FQ/TQ) ที่ตั้งไว้ในแต่ละโครงการ
 *   - ไม่แตะ layout (ประเภท/ชั้น/อาคาร) เพราะ dry run พบว่าจะเปลี่ยน LOVEIT ยกโครงการ 722 ห้อง
 *     ซึ่งเป็นเรื่องรูปแบบข้อมูลไม่ตรงกัน ไม่ใช่ข้อมูลผิด
 * เปิดเพิ่มเป็นรายรอบได้ด้วย FIELDS=status,size หรือ FIELDS=status,size,price,layout
 */
const DEFAULT_FIELDS = ["status"];
const FIELDS = env("FIELDS") ? env("FIELDS").split(",").map((s) => s.trim().toLowerCase()).filter((f) => SYNCABLE_FIELDS.includes(f)) : DEFAULT_FIELDS;
const PRICE_MODE = PRICE_MODES.includes(env("PRICE_MODE").toLowerCase()) ? env("PRICE_MODE").toLowerCase() : DEFAULT_PRICE_MODE;
const PRICE_SCOPE = PRICE_SCOPES.includes(env("PRICE_SCOPE").toLowerCase()) ? env("PRICE_SCOPE").toLowerCase() : DEFAULT_PRICE_SCOPE;
const REPORT = env("REPORT");
const MAX_CONFLICTS = Number(env("MAX_CONFLICTS", "50"));
/** ใช้ mapeditor/mapdata เป็นตัวตัดสินสถานะ (ปิดด้วย MAP_STATUS=0) — ชุดธุรกรรมไม่มี Holding */
const USE_MAP_STATUS = !["0", "false", "no"].includes(env("MAP_STATUS").toLowerCase());

const missing = [["MANGO_USER", MANGO_USER], ["MANGO_PASS", MANGO_PASS]].filter(([, v]) => !v).map(([k]) => k);
if (missing.length) { console.error(`Missing env: ${missing.join(", ")}`); process.exit(2); }

// โทเค็นหรือรหัสผ่านก็ได้ อย่างใดอย่างหนึ่ง — สคริปต์อื่นในรีโปรับโทเค็นกันหมดแล้ว
// ตัวนี้ยังบังคับรหัสผ่านอยู่ที่เดียว ซึ่งใช้ไม่ได้เมื่อบัญชีล็อกอินผ่านหน้าเว็บอย่างเดียว
const credProblem = credentialProblem({ token: BOOKING_TOKEN, user: BOOKING_USER, password: BOOKING_PASSWORD });
if (credProblem) { console.error(credProblem); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);

async function bookingCall(path, opts = {}, token) {
  const res = await fetch(`${BOOKING}${path}`, {
    ...opts,
    headers: { Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text.slice(0, 200) }; }
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} → ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body;
}

try {
  // 1. Mango
  const mango = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: MANGO_USER, password: MANGO_PASS, maincode: env("MANGO_MAINCODE") || undefined });
  const auth = await mango.login();
  log(`Mango: logged in (${auth.method}, ${auth.maincode})`);
  const datasets = await mango.fetchDatasets();
  // ใบราคา (ไฟล์ export) เติม asking_price2 ที่ API ไม่ส่งมา — อ่านไฟล์ในเครื่อง ไม่ยิง Mango เพิ่ม
  let priceSheet = null;
  if (priceSheetRows) {
    const overlay = overlayPriceSheet(datasets.pricelist, priceSheetRows);
    datasets.pricelist = overlay.pricelist;
    priceSheet = overlay.stats;
    log(`ใบราคา ${PRICE_SHEET}: ${priceSheet.sheetRows} แถว มี ${THAI_COL} ${priceSheet.withThaiPrice} ห้อง · เติมให้ข้อมูลสด ${priceSheet.applied} ห้อง${priceSheet.added ? ` · เพิ่มแถวที่ข้อมูลสดไม่มี ${priceSheet.added} ห้อง` : ""}`);
    if (priceSheet.withThaiPrice > 0 && priceSheet.applied === 0) {
      // ไม่มียูนิตในใบราคาตรงกับข้อมูลสดของบริษัทนี้เลย = ผิดไฟล์ (โครงการ/บริษัทอื่น หรือไฟล์เก่า) — ไม่ปล่อยให้ไปเทียบต่อ
      console.error(`✖ ใบราคา ${PRICE_SHEET} ไม่ตรงกับข้อมูล Mango ของบริษัท ${auth.maincode} เลยสักห้อง (0 จาก ${priceSheet.withThaiPrice}) — น่าจะเป็นไฟล์ของโครงการอื่นหรือไฟล์เก่า ใช้ไฟล์ล่าสุดที่ export จากโครงการนี้ แล้วรันใหม่`);
      process.exit(2);
    }
    if (priceSheet.askingMismatch.length) {
      // ใบราคาเป็นภาพ ณ วันที่ export — asking_price ไม่ตรงกับของสด แปลว่า Mango แก้ราคาหลังจากนั้น ราคาไทยในไฟล์อาจเก่าไปด้วย
      log(`  ⚠ asking_price ในใบราคาไม่ตรงกับ Mango ตอนนี้ ${priceSheet.askingMismatch.length} ห้อง — ใบราคาอาจเก่า export ใหม่ก่อนรันจริง: ${priceSheet.askingMismatch.slice(0, 30).map((r) => `${r.area}${r.room}`).join(", ")}${priceSheet.askingMismatch.length > 30 ? " …" : ""}`);
    }
  }
  const study = analyzeUnits(datasets);
  log(`Mango: ${study.summary.roomRows} units in ${study.summary.projectRows} projects / ${study.summary.buildingRows} buildings`);
  const { rows: mangoRowsRaw, skipped } = mangoRowsToBooking(study.preview, { onlyProjects: PROJECTS });
  if (skipped.unmappedProject) log(`⚠ Mango: ${skipped.unmappedProject} rows have a project name that is not in MANGO_PROJECT_MAP`);
  log(`Mango: ${mangoRowsRaw.length} rows mapped to Booking projects${PROJECTS ? ` (limited to ${PROJECTS.join(", ")})` : ""}`);

  // 1b. สถานะจากหน้าผังโครงการ — แหล่งเดียวที่มี Holding (All_Transaction_Data ไม่มี)
  let mangoRows = mangoRowsRaw;
  let mapInfo = null;
  /** ชื่ออาคารที่ mapdata ใช้จริง — เก็บออกมานอกบล็อกเพื่อใช้ในรายงานหลังโหลดห้องจาก Booking */
  let mapBuildings = [];
  if (USE_MAP_STATUS) {
    // ดึงผังเฉพาะโครงการที่ขอมา — ดึงทุกโครงการแล้วรวมกันทำให้ยอดนับสถานะเป็นของทั้ง Mango
    // และห้องรหัสซ้ำข้ามโครงการหยิบสถานะของอีกโครงการมาใส่ได้
    const picked = projectCodesFor(study.rooms, PROJECTS);
    if (picked.unknown.length) {
      log(`⚠ ไม่พบโครงการใน Mango: ${picked.unknown.join(", ")}`);
      log(`   ชื่อโครงการที่ Mango มี: ${picked.available.join(" · ") || "(ไม่มี)"}`);
    }
    if (PROJECTS && !picked.matched.length) throw new Error("ไม่มีโครงการที่ขอมาตรงกับ Mango สักรายการ — หยุดไว้ก่อน ไม่งั้นจะรายงานว่า \"ตรงกันหมด\" ทั้งที่ไม่ได้เทียบอะไรเลย");
    const codes = picked.codes;
    const merged = { byBuildingCode: new Map(), byCode: new Map(), sizeByBuildingCode: new Map(), sizeByCode: new Map(), buildings: [], tally: {}, rows: 0 };
    for (const code of codes) {
      try {
        const rows = mapDataRows(await mango.fetchMapData(code));
        const idx = indexMapStatuses(rows);
        for (const [k, v] of idx.byBuildingCode) merged.byBuildingCode.set(k, v);
        for (const [k, v] of idx.byCode) if (!merged.byCode.has(k)) merged.byCode.set(k, v);
        for (const [k, v] of idx.sizeByBuildingCode) merged.sizeByBuildingCode.set(k, v);
        for (const [k, v] of idx.sizeByCode) if (!merged.sizeByCode.has(k)) merged.sizeByCode.set(k, v);
        for (const b of idx.buildings ?? []) if (!merged.buildings.includes(b)) merged.buildings.push(b);
        for (const [k, v] of Object.entries(idx.tally)) merged.tally[k] = (merged.tally[k] || 0) + v;
        merged.rows += idx.rows;
        log(`Mango map ${code}: ${idx.rows} units (unit=${idx.unitKey ?? "?"}, status=${idx.statusKey ?? "?"}, building=${idx.buildingKey ?? "?"}, size=${idx.sizeKey ?? "?"})`);
      } catch (e) {
        log(`⚠ Mango map ${code}: อ่านไม่ได้ (${String(e?.message || e).slice(0, 120)}) — ใช้สถานะจากชุดธุรกรรมแทน`);
      }
    }
    if (merged.rows) {
      mapInfo = applyMapStatuses(mangoRowsRaw, merged);
      mapBuildings = merged.buildings;
      mangoRows = mapInfo.rows;
      log(`Mango map: ${merged.rows} units, matched ${mapInfo.matched}, unmatched ${mapInfo.unmatched}, status corrected ${mapInfo.changedStatus.length}, size available ${mapInfo.sizeFilled}`);
      log(`  สถานะที่ Mango ส่งมา${PROJECTS ? ` (${picked.matched.join(", ")})` : ""}: ${Object.entries(merged.tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(", ") || "(ไม่มี)"}`);
      if (Object.keys(mapInfo.unknownStatuses).length) {
        log(`  ⚠ สถานะที่ยังไม่รู้จัก ${Object.entries(mapInfo.unknownStatuses).map(([k, v]) => `"${k}"=${v}`).join(", ")} — ${mapInfo.skipped.length} ห้องจะไม่ถูกซิงก์สถานะ (ไม่เดา) เพิ่มค่าเหล่านี้ลง MANGO_MAP_STATUS เมื่อยืนยันความหมายแล้ว`);
      }
    } else {
      log("⚠ Mango map: ไม่ได้ข้อมูลเลย — ใช้สถานะจากชุดธุรกรรมแทน (ห้อง Holding จะกลายเป็น Available)");
    }
  }

  // 2. Booking
  let token = BOOKING_TOKEN;
  if (token) log("ใช้ BOOKING_TOKEN ที่ให้มา ไม่ได้ล็อกอินใหม่");
  else {
    const login = await bookingCall("/api/auth/login", { method: "POST", body: JSON.stringify({ username: BOOKING_USER, password: BOOKING_PASSWORD }) });
    token = login?.token;
    if (!token) throw new Error("Booking login returned no token");
  }
  const rooms = (await bookingCall("/api/rooms", {}, token))?.data ?? [];
  log(`Booking: ${rooms.length} rooms loaded`);

  // รายงานห้องที่ mapdata ไม่มี — ต้องทำหลังโหลดห้องจาก Booking เพราะ Type (ล็อบบี้/ห้องขาย) อยู่ฝั่งนั้น
  if (mapInfo?.unmatchedRows?.length) {
    const { sellable, lobby } = splitUnmatched(mapInfo.unmatchedRows, rooms);
    // ล็อบบี้ไม่เปิดขาย Mango ไม่วางบนแปลนเป็นเรื่องปกติ — นับรวมบรรทัดเดียว ไม่ไล่เลขห้องทุกรอบ
    if (lobby.length) log(`  ล็อบบี้/ไม่เปิดขาย ${lobby.length} ห้องไม่มีใน mapdata — ปกติ ไม่ต้องแก้`);
    if (sellable.length) {
      // ยูนิตขายได้ที่หายจากแปลน = ช่องว่างข้อมูลจริง พิมพ์ครบทุกห้องเพื่อเอาไปไล่เทียบฝั่ง Mango
      const byBuilding = new Map();
      for (const u of sellable) {
        const k = `${u.project}/${u.building || "?"}`;
        if (!byBuilding.has(k)) byBuilding.set(k, []);
        byBuilding.get(k).push(u.room);
      }
      const groups = [...byBuilding.entries()].sort((a, b) => b[1].length - a[1].length);
      log(`  ⚠ ยูนิตขายได้ที่ไม่พบใน mapdata ${sellable.length} ห้อง (ใช้สถานะจากชุดธุรกรรมแทน ซึ่งไม่มี Holding): ${groups.map(([k, v]) => `${k}=${v.length}`).join(", ")}`);
      for (const [k, list] of groups) {
        log(`    ${k} (${list.length}): ${list.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).join(", ")}`);
      }
      // ชื่ออาคารที่ mapdata ใช้จริง — ไว้เทียบด้วยตาว่าสะกดต่างจากฝั่งชุดธุรกรรมตรงไหน
      log(`    ชื่ออาคารใน mapdata: ${mapBuildings.sort().join(", ") || "(ไม่มี)"}`);
    }
  }

  // 3. แผนการอัปเดต
  const plan = planRoomSync(mangoRows, rooms, { fields: FIELDS, priceMode: PRICE_MODE, priceScope: PRICE_SCOPE });
  const s = summarizePlan(plan);
  log(`Plan (fields: ${FIELDS.join(", ")}, price mode: ${PRICE_MODE}): update ${s.update}, unchanged ${s.unchanged}, overwrite active bookings ${s.conflicts}, stale customer data ${s.staleCustomer}, only in Mango ${s.missingInBooking}, only in Booking ${s.missingInMango}`);
  // รายชื่อห้องที่มีข้างเดียว — เดิม log มีแค่จำนวน ทำให้ตามไม่ได้ว่าคือห้องไหน (ไม่แตะ ไม่สร้าง ไม่ลบ แค่รายงาน)
  if (plan.missingInBooking.length) {
    log("  ห้องที่มีแต่ใน Mango (Booking ไม่มี — ไม่สร้างให้ ต้องเพิ่มเอง):");
    for (const l of formatOneSidedRooms(plan.missingInBooking)) log(`    ${l}`);
  }
  if (plan.missingInMango.length) {
    log("  ห้องที่มีแต่ใน Booking (Mango ไม่มี — ไม่ลบให้ อาจสะกดต่าง/เป็นห้องที่ Mango ตัดออก):");
    for (const l of formatOneSidedRooms(plan.missingInMango)) log(`    ${l}`);
  }
  // ห้องที่ถูกปิดไว้ (ถูกกลืนไปกับห้องรวมแล้ว) — ไม่รับค่าจาก Mango เลย ไม่งั้นจะกลับมากดจองได้
  if (plan.skippedInactive.length) {
    const reopen = plan.skippedInactive.filter((r) => r.mangoStatus === "Available");
    log(`  🔒 ห้องที่ปิดไว้ ${plan.skippedInactive.length} ห้อง ไม่ถูกแตะ${reopen.length ? ` (ในนั้น ${reopen.length} ห้อง Mango บอกว่าว่าง — ถ้าไม่กันไว้จะกลับมากดจองได้)` : ""}`);
    for (const r of plan.skippedInactive) log(`      ${r.room}: Booking ${r.status} · Mango ${r.mangoStatus || "?"}`);
  }
  for (const [project, b] of Object.entries(plan.byProject)) log(`  ${project}: ${b.updates} rooms (price ${b.price}, status ${b.status}, size ${b.size}, layout ${b.layout})`);
  // ไม่เขียนชื่อลูกค้าลง log — Cloud Logging เก็บไว้ยาวและใครมีสิทธิ์ดู log ก็เห็นหมด
  // บอกแค่เลขที่จองก็พอให้ตามเรื่องต่อได้ ถ้าไม่มีเลขที่จองบอกแค่ว่ามีข้อมูลลูกค้าอยู่
  for (const c of plan.conflicts.slice(0, 20)) {
    const ref = c.bookingId ? ` [${c.bookingId}]` : c.customer ? " [มีข้อมูลลูกค้า ไม่มีเลขที่จอง]" : "";
    log(`  ⚠ overwrite ${c.project}/${c.building}/${c.room}: ${c.bookingStatus} → ${c.mangoStatus}${ref}`);
  }
  if (plan.conflicts.length > 20) log(`  … and ${plan.conflicts.length - 20} more (see the report file)`);
  if (FIELDS.includes("price")) {
    if (PRICE_SCOPE === "all") log("  ราคา: PRICE_SCOPE=all — เขียนราคาทุกห้อง รวมห้องที่ขาย/จองแล้ว");
    else {
      const byStatus = {};
      for (const r of plan.priceSkippedNotAvailable) byStatus[r.status || "?"] = (byStatus[r.status || "?"] || 0) + 1;
      const detail = Object.entries(byStatus).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ");
      log(`  ราคา: แก้เฉพาะห้องว่าง — ข้าม ${plan.priceSkippedNotAvailable.length} ห้องที่ราคาต่างแต่ขาย/จองแล้ว${detail ? ` (${detail})` : ""} คงราคาเดิมไว้ ดูรายการในรายงาน`);
    }
  }
  if (FIELDS.includes("price") && PRICE_MODE === "quota") {
    // บอกให้เห็นว่า Mango ส่งราคามาครบสองคอลัมน์จริงไหม — ถ้า asking_price2 เป็น 0 ห้อง แปลว่าชุดข้อมูลไม่มีคอลัมน์นี้ อย่าเพิ่งเขียน
    const has = (v) => Number(String(v ?? "").replace(/[^0-9.-]/g, "")) > 0;
    log(`  ราคาจาก Mango: asking_price (FQ) ${mangoRows.filter((r) => has(r.Price)).length} ห้อง · ${THAI_COL} (TC/TQ) ${mangoRows.filter((r) => has(r.ThaiPrice)).length} ห้อง จาก ${mangoRows.length} ห้อง`);
    const chg = (k) => plan.updates.filter((u) => u.changed[k]).length;
    log(`  ราคาที่ต่าง: TC ${chg("price")} ห้อง · TQ ${chg("priceTQ")} ห้อง · FQ ${chg("priceFQ")} ห้อง`);
    if (plan.missingThaiPrice.length) {
      if (!PRICE_SHEET) log("  ℹ ข้อมูลที่ดึงสดจาก Mango ไม่มีราคาโควตาไทย — ใส่ PRICE_SHEET=<ไฟล์ใบราคา .xlsx ที่ export จากหน้า Project Unit Price> เพื่อเทียบ TC/TQ");
      log(`  ⚠ ${plan.missingThaiPrice.length} ห้องมี asking_price แต่ไม่มี ${THAI_COL} — ไม่แตะ TC/TQ ของห้องเหล่านี้: ${plan.missingThaiPrice.slice(0, 30).map((r) => r.room).join(", ")}${plan.missingThaiPrice.length > 30 ? " …" : ""}`);
    }
  }
  if (plan.foreignBelowThai.length) {
    log(`  ⚠ ${plan.foreignBelowThai.length} ห้อง Mango ตั้งราคาต่างชาติ (asking_price) ต่ำกว่าราคาไทย (${THAI_COL}) — ตรวจใบราคาใน Mango ก่อนรันจริง: ${plan.foreignBelowThai.slice(0, 30).map((r) => r.room).join(", ")}${plan.foreignBelowThai.length > 30 ? " …" : ""}`);
  }
  if (plan.quotaPriceDrift.length) log(`  ℹ ${plan.quotaPriceDrift.length} rooms have quota prices (FQ/TQ) different from TC; PRICE_MODE=${PRICE_MODE} leaves them as they are — use PRICE_MODE=ratio to keep the quota premium`);
  if (plan.staleCustomer.length) log(`  ℹ ${plan.staleCustomer.length} rooms become Available but still hold customer data in Booking (this sync never touches customer fields — clear them in Room Management if needed)`);

  if (REPORT) {
    writeFileSync(REPORT, JSON.stringify({ generatedAt: new Date().toISOString(), dryRun: DRY, fields: FIELDS, priceMode: PRICE_MODE, priceScope: PRICE_SCOPE, thaiPriceColumn: PRICE_SHEET ? THAI_COL : null, projects: PROJECTS, summary: s,
      skippedInactive: plan.skippedInactive,
      mapStatus: mapInfo ? { matched: mapInfo.matched, unmatched: mapInfo.unmatched, unmatchedRows: mapInfo.unmatchedRows, corrected: mapInfo.changedStatus.length, sizeFilled: mapInfo.sizeFilled, unknownStatuses: mapInfo.unknownStatuses, skipped: mapInfo.skipped } : null, byProject: plan.byProject, conflicts: plan.conflicts, staleCustomer: plan.staleCustomer, quotaPriceDrift: plan.quotaPriceDrift, priceSheet, priceSkippedNotAvailable: plan.priceSkippedNotAvailable, missingThaiPrice: plan.missingThaiPrice, foreignBelowThai: plan.foreignBelowThai, missingInBooking: plan.missingInBooking, missingInMango: plan.missingInMango, updates: plan.updates.map((u) => ({ project: u.project, building: u.building, room: u.room, changed: u.changed })) }, null, 2));
    log(`report: ${REPORT}`);
  }

  if (!plan.updates.length) { log("Nothing to update."); process.exit(0); }
  if (MAX_CONFLICTS > 0 && plan.conflicts.length > MAX_CONFLICTS) {
    console.error(`หยุดไว้ก่อน: จะทับการจองที่ยังใช้งานอยู่ ${plan.conflicts.length} ห้อง (เกิน MAX_CONFLICTS=${MAX_CONFLICTS}) — ตรวจรายงานก่อน แล้วรันซ้ำด้วย MAX_CONFLICTS ที่สูงขึ้นหรือ 0`);
    process.exit(1);
  }
  if (DRY) { log("DRY_RUN: ไม่เขียนอะไรลง Booking"); process.exit(0); }

  // 4. เขียนกลับด้วย import โหมด update (ไม่สร้างห้องใหม่)
  const res = await bookingCall("/api/admin/rooms/import", { method: "POST", body: JSON.stringify({ rooms: plan.updates.map((u) => u.row), mode: "update" }) }, token);
  log(`Done: updated ${res.updated}, skipped ${res.skipped}, total ${res.total}`);
  if (res.skipped) log(`⚠ ${res.skipped} rows were skipped (room not found in Booking)`);
} catch (e) {
  console.error(`sync-mango-rooms failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
