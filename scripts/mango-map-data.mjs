#!/usr/bin/env node
/**
 * ดึงข้อมูลยูนิตจากหน้าผังโครงการของ Mango (mapeditor/mapdata) — อ่านอย่างเดียว (GET เท่านั้น)
 *
 * นี่คือแหล่งที่หน้ารายการยูนิตใช้จริง และเป็นแหล่งเดียวที่มีสถานะ Holding
 * ซึ่งชุด All_Transaction_Data ไม่มี
 *
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 node scripts/mango-map-data.mjs
 *
 * env:
 *   PROJECT   รหัสโครงการ (pre_event2) — จำเป็น เช่น 2026001 (LOVEIT), 2017001 (Olympus), 2025007 (Lumina)
 *   STATUS    กรองสถานะ (ค่าว่าง = ทุกสถานะ; หน้าเว็บส่ง A ตอนเปิดแท็บว่าง)
 *   AREA      กรองอาคาร (ค่าว่าง = ทุกอาคาร)
 *   FLOOR     true/false แยกตามชั้น (ค่าเริ่มต้น true)
 *   OUT       ไฟล์รายงาน JSON (ค่าเริ่มต้น mango-map-data.json) — ปิดบังชื่อลูกค้า/เบอร์โทรแล้ว
 *   SAMPLES   จำนวนแถวตัวอย่างในไฟล์ (ค่าเริ่มต้น 5)
 *
 * พิมพ์: จำนวนยูนิต, คอลัมน์ทั้งหมดพร้อม % ที่มีค่า, และคอลัมน์ที่มีค่าไม่กี่แบบจะแจกแจงให้
 * (คอลัมน์สถานะจะเห็นได้ทันทีจากตรงนี้ พร้อมรหัสสถานะของ Mango)
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { mapDataRows, maskRow, summarizeColumns } from "./lib/mangoProbe.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const PROJECT = env("PROJECT") || env("MANGO_PROJECTS");
const OUT = env("OUT", "mango-map-data.json");
const SAMPLES = Math.max(0, Number(env("SAMPLES", "5")) || 0);

if (!USER || !PASS) { console.error("ต้องมี MANGO_USER / MANGO_PASS (ใส่ผ่าน environment variable ห้ามฝังในโค้ด)"); process.exit(2); }
if (!PROJECT) { console.error("ต้องมี PROJECT=<pre_event2> เช่น PROJECT=2026001"); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);

try {
  const client = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: USER, password: PASS, maincode: env("MANGO_MAINCODE", "MG1") });
  const info = await client.login();
  log(`login สำเร็จ (${info.method}, maincode=${info.maincode})`);

  const payload = await client.fetchMapData(PROJECT, { status: env("STATUS"), area: env("AREA"), floor: env("FLOOR", "true") });
  const raw = client.lastResponse();
  const rows = mapDataRows(payload);
  log(`ได้ ${rows.length} ยูนิต จากโครงการ ${PROJECT} (HTTP ${raw.status}, ${String(raw.body).length.toLocaleString()} ตัวอักษร)`);

  if (!rows.length) {
    const shape = payload && typeof payload === "object" && !Array.isArray(payload) ? `object keys: ${Object.keys(payload).join(", ")}` : `type: ${Array.isArray(payload) ? "array" : typeof payload}`;
    console.log(`payload หลังแกะ envelope: ${shape}`);
    console.log(`ข้อความดิบ 400 ตัวแรก: ${String(raw.body).slice(0, 400).replace(/\s+/g, " ")}`);
  } else {
    const summary = summarizeColumns(rows);
    console.log("\n── คอลัมน์ทั้งหมด ──");
    for (const c of summary) {
      console.log(`  ${c.column.padEnd(26)} มีค่า ${String(c.fillRate).padStart(3)}%   ค่าไม่ซ้ำ ${String(c.distinct).padStart(5)}`);
    }
    console.log("\n── คอลัมน์ที่มีค่าไม่กี่แบบ (คอลัมน์สถานะน่าจะอยู่ในนี้) ──");
    for (const c of summary.filter((x) => x.values && x.distinct > 1)) {
      console.log(`  ${c.column}:`);
      for (const [k, v] of Object.entries(c.values)) console.log(`      ${String(v).padStart(5)}  ${k}`);
    }
  }

  writeFileSync(OUT, JSON.stringify({
    project: PROJECT, http: raw.status, url: raw.url, rows: rows.length,
    columns: summarizeColumns(rows).map(({ column, fillRate, distinct, values }) => ({ column, fillRate, distinct, values })),
    samples: rows.slice(0, SAMPLES).map(maskRow),
    ...(rows.length ? {} : { rawBody: String(raw.body).slice(0, 4000) }),
  }, null, 2));
  log(`เขียนรายงานแล้ว: ${OUT}`);
} catch (err) {
  console.error("ล้มเหลว:", err?.message || err);
  process.exit(2);
}
