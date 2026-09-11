#!/usr/bin/env node
/**
 * หา endpoint ที่หน้าจอหนึ่งของ Mango ใช้ดึงข้อมูล — อ่านอย่างเดียว (GET เท่านั้น)
 *
 * ใช้ตอนที่รู้ว่าหน้าจอไหนมีข้อมูลที่ต้องการ แต่ไม่รู้ว่ามันเรียก endpoint อะไร
 * สคริปต์จะโหลดหน้านั้นมาแล้วอ่านโค้ด JS ในหน้าเพื่อดึงรายชื่อ endpoint ออกมา
 *
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 node scripts/mango-discover-endpoints.mjs
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 TRY=1 node scripts/mango-discover-endpoints.mjs
 *
 * env:
 *   PAGE      หน้าที่จะดู (ค่าเริ่มต้น rex_trn_sale/trn_sale_020100_show_units — หน้ารายการยูนิตที่มีแท็บ Holding)
 *   PROJECT   รหัสโครงการ (pre_event2) ที่จะใส่ใน query string
 *   TRY       1 = ลองยิง GET ทุก endpoint ที่ดูเป็นการอ่าน แล้วรายงานว่าได้กี่แถวและมีคอลัมน์อะไร
 *   OUT       ไฟล์ JSON (ค่าเริ่มต้น mango-endpoints.json)
 *
 * ความปลอดภัย: ยิงเฉพาะ GET และข้าม endpoint ที่ชื่อส่อว่าเป็นการเขียน (save/update/delete/_do/...)
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { extractEndpoints, maskRow, unwrap } from "./lib/mangoProbe.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const PAGE = env("PAGE", "rex_trn_sale/trn_sale_020100_show_units");
const PROJECT = env("PROJECT") || env("MANGO_PROJECTS");
const TRY = ["1", "true", "yes"].includes(env("TRY").toLowerCase());
const OUT = env("OUT", "mango-endpoints.json");

if (!USER || !PASS) { console.error("ต้องมี MANGO_USER / MANGO_PASS (ใส่ผ่าน environment variable ห้ามฝังในโค้ด)"); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);

/** นับแถวและชื่อคอลัมน์ของคำตอบ ไม่ว่ามันจะห่อมาแบบไหน */
function describe(payload) {
  let body = payload;
  try { body = unwrap(payload); } catch { /* envelope บอกว่า error — ดูของเดิม */ }
  if (Array.isArray(body)) {
    const cols = [...new Set(body.slice(0, 50).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
    return { rows: body.length, shape: "array", columns: cols };
  }
  if (body && typeof body === "object") {
    const arrays = Object.entries(body).filter(([, v]) => Array.isArray(v)).sort((a, b) => b[1].length - a[1].length);
    if (arrays.length) {
      const [name, arr] = arrays[0];
      const cols = [...new Set(arr.slice(0, 50).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
      return { rows: arr.length, shape: `object.${name}[]`, columns: cols, otherArrays: arrays.slice(1).map(([k, v]) => `${k}(${v.length})`) };
    }
    return { rows: 0, shape: "object", columns: Object.keys(body) };
  }
  return { rows: 0, shape: typeof body, columns: [] };
}

try {
  const client = createMangoClient({ baseUrl: env("MANGO_BASE_URL") || undefined, user: USER, password: PASS, maincode: env("MANGO_MAINCODE", "MG1") });
  const info = await client.login();
  log(`login สำเร็จ (${info.method}, maincode=${info.maincode})`);

  const url = `${client.base}/${PAGE.replace(/^\//, "")}${PROJECT ? `?pre_event2=${encodeURIComponent(PROJECT)}` : ""}`;
  const res = await client.request(url, { headers: { Accept: "text/html,*/*", "X-Requested-With": "" } });
  const html = await res.text();
  log(`โหลดหน้า ${PAGE} — HTTP ${res.status}, ${html.length.toLocaleString()} ตัวอักษร`);
  if (!res.ok) throw new Error(`โหลดหน้าไม่ได้ (HTTP ${res.status})`);
  if (/Authentication\/Login/i.test(res.url || "") || /login_do/i.test(html)) console.log("⚠️  หน้านี้ดูเหมือนหน้า login — session อาจไม่ผ่านหรือบัญชีไม่มีสิทธิ์เข้าหน้านี้");

  const endpoints = extractEndpoints(html);
  const readable = endpoints.filter((e) => e.readOnly);
  console.log(`\nพบ endpoint ${endpoints.length} รายการ (ที่ดูเป็นการอ่าน ${readable.length})\n`);
  for (const e of endpoints) console.log(`  ${e.readOnly ? "อ่าน  " : "เขียน "} ${e.path.padEnd(60)} ${e.how}`);

  const tried = [];
  if (TRY) {
    console.log(`\n── ลองยิงแบบ GET (${readable.length} รายการ) ──`);
    for (const e of readable) {
      const params = { maincode: client.maincode };
      if (PROJECT) { params.pre_event2 = PROJECT; params.pre_event = ""; }
      try {
        const payload = await client.getJson(e.path, params, { Referer: url });
        const d = describe(payload);
        tried.push({ ...e, ok: true, ...d });
        const cols = d.columns.slice(0, 10).join(", ");
        console.log(`  ✓ ${e.path.padEnd(60)} ${String(d.rows).padStart(6)} แถว  ${d.shape}  ${cols}${d.columns.length > 10 ? " …" : ""}`);
      } catch (err) {
        const why = String(err?.message || err).slice(0, 90).replace(/\s+/g, " ");
        tried.push({ ...e, ok: false, error: why });
        console.log(`  ✗ ${e.path.padEnd(60)} ${why}`);
      }
    }
    const best = tried.filter((t) => t.ok && t.rows > 0).sort((a, b) => b.rows - a.rows);
    if (best.length) {
      console.log(`\nน่าจะเป็นตัวนี้: ${best[0].path} (${best[0].rows} แถว)`);
      console.log(`คอลัมน์: ${best[0].columns.join(", ")}`);
    }
  } else {
    console.log("\nเพิ่ม TRY=1 เพื่อลองยิงทุก endpoint ที่ดูเป็นการอ่าน แล้วดูว่าตัวไหนให้ข้อมูลยูนิต");
  }

  writeFileSync(OUT, JSON.stringify({ page: PAGE, project: PROJECT, endpoints, tried }, null, 2));
  log(`เขียนรายงานแล้ว: ${OUT}`);
} catch (err) {
  console.error("ล้มเหลว:", err?.message || err);
  process.exit(2);
}
