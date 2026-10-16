#!/usr/bin/env node
/**
 * หาว่าหน้าจอหนึ่งของ Mango เอาข้อมูลมาจากไหน — อ่านอย่างเดียว (GET เท่านั้น)
 *
 * ตรวจสามทาง
 *   1. ข้อมูลที่ฝังมากับหน้าเว็บโดยตรง (JSON.parse(`[...]`) หรือ array literal) — หน้า Mango หลายหน้าทำแบบนี้
 *   2. endpoint ที่โค้ดในหน้าเรียก
 *   3. endpoint ที่อยู่ในไฟล์ .js ที่หน้านั้นโหลด
 *
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 node scripts/mango-discover-endpoints.mjs
 *   MANGO_USER=… MANGO_PASS=… PROJECT=2026001 TRY=1 node scripts/mango-discover-endpoints.mjs
 *
 * env:
 *   PAGE      หน้าที่จะดู (ค่าเริ่มต้น rex_trn_sale/trn_sale_020100_show_units — หน้ารายการยูนิตที่มีแท็บ Holding)
 *   PROJECT   รหัสโครงการ (pre_event2) ที่จะใส่ใน query string
 *   TRY       1 = ลองยิง GET ทุก endpoint ที่ดูเป็นการอ่าน แล้วรายงานว่าได้กี่แถวและมีคอลัมน์อะไร
 *   SCRIPTS       0 = ไม่ต้องตามไปสแกนไฟล์ .js
 *   SCRIPT_LIMIT  จำนวนไฟล์ .js สูงสุดที่จะสแกน (ค่าเริ่มต้น 80 — ไฟล์ของแอปถูกจัดขึ้นก่อนไลบรารี)
 *   PAGE_TOKEN คำที่ใช้ค้นในทุกไฟล์ (ค่าเริ่มต้น: ตัวเลขในชื่อหน้า เช่น 020100)
 *   SAVE_HTML ไฟล์ที่จะเก็บ HTML ของหน้าไว้ดูเอง
 *   OUT       ไฟล์ JSON (ค่าเริ่มต้น mango-endpoints.json)
 *
 * ความปลอดภัย: ยิงเฉพาะ GET และข้าม endpoint ที่ชื่อส่อว่าเป็นการเขียน (save/update/delete/_do/...)
 */
import { writeFileSync } from "node:fs";
import { createMangoClient } from "./lib/mangoClient.mjs";
import { extractEmbeddedJson, extractEndpointHints, extractEndpoints, findStringsContaining, extractScriptSrcs, isVendorScript, maskRow, unwrap } from "./lib/mangoProbe.mjs";
import { mangoCredentialProblem } from "./lib/bookingAuth.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const PAGE = env("PAGE", "rex_trn_sale/trn_sale_020100_show_units");
const PROJECT = env("PROJECT") || env("MANGO_PROJECTS");
const TRY = ["1", "true", "yes"].includes(env("TRY").toLowerCase());
const SCAN_SCRIPTS = !["0", "false", "no"].includes(env("SCRIPTS").toLowerCase());
const SCRIPT_LIMIT = Math.max(1, Number(env("SCRIPT_LIMIT", "80")) || 80);
const SAVE_HTML = env("SAVE_HTML");
const OUT = env("OUT", "mango-endpoints.json");

const mangoProblem = mangoCredentialProblem({ user: USER, password: PASS });
if (mangoProblem) { console.error(mangoProblem); process.exit(2); }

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
  if (/Authentication\/Login/i.test(res.url || "")) console.log("⚠️  ถูกเด้งไปหน้า login — บัญชีอาจไม่มีสิทธิ์เข้าหน้านี้");
  if (SAVE_HTML) { writeFileSync(SAVE_HTML, html); log(`เก็บ HTML ไว้ที่ ${SAVE_HTML}`); }

  const embedded = extractEmbeddedJson(html);   // ไฟล์ .js ที่สแกนทีหลังจะเติมเข้ามาอีก
  const hints = { prefixes: new Set(), dataPaths: new Set(), byToken: new Set() };
  // รหัสหน้าจอ เช่น 020100 — ชื่อ action ของหน้านั้นมักมีรหัสเดียวกันฝังอยู่
  const PAGE_TOKEN = env("PAGE_TOKEN") || (PAGE.match(/\d{4,}/)?.[0] ?? "");
  const collectHints = (text) => {
    const h = extractEndpointHints(text);
    for (const p of h.prefixes) hints.prefixes.add(p);
    for (const d of h.dataPaths) hints.dataPaths.add(d);
    if (PAGE_TOKEN) for (const v of findStringsContaining(text, PAGE_TOKEN)) hints.byToken.add(v);
  };
  collectHints(html);

  /* 2 + 3. endpoint ในหน้าและในไฟล์ .js ที่หน้าโหลด */
  let endpoints = extractEndpoints(html, PAGE);
  const allSrcs = SCAN_SCRIPTS ? extractScriptSrcs(html, PAGE) : [];
  const srcs = allSrcs.slice(0, SCRIPT_LIMIT);
  if (srcs.length) {
    console.log(`\n── สแกนไฟล์ .js ที่หน้านี้โหลด (${srcs.length} จาก ${allSrcs.length} ไฟล์ ไฟล์ของแอปมาก่อนไลบรารี) ──`);
    for (const src of srcs) {
      try {
        const jsUrl = new URL(src, url).toString();
        const r = await client.request(jsUrl, { headers: { Accept: "*/*", "X-Requested-With": "" } });
        const js = await r.text();
        const found = extractEndpoints(js, src);
        const fresh = found.filter((f) => !endpoints.some((e) => e.path.toLowerCase() === f.path.toLowerCase()));
        endpoints = endpoints.concat(fresh);
        collectHints(js);
        const embeddedHere = extractEmbeddedJson(js);
        if (embeddedHere.length) embedded.push(...embeddedHere.map((e) => ({ ...e, name: `${e.name} @ ${src}` })));
        const names = fresh.slice(0, 4).map((f) => f.path).join(", ");
        console.log(`  ${isVendorScript(src) ? "lib " : "แอป"} ${src.slice(0, 70).padEnd(70)} ${String(js.length).padStart(9)} ตัวอักษร  ใหม่ ${fresh.length}${names ? `: ${names}` : ""}`);
      } catch (e) { console.log(`  ${src} — อ่านไม่ได้: ${String(e?.message || e).slice(0, 60)}`); }
    }
  }

  /* เบาะแสจากการค้นหาแบบหลวม — URL ที่ประกอบจากการต่อสตริง */
  const dataPaths = [...hints.dataPaths].filter((d) => !d.endsWith("/"));
  const dataPrefixes = [...hints.prefixes].filter((p) => /_data\/$/.test(p));
  if (dataPaths.length || dataPrefixes.length) {
    console.log(`\n── เบาะแสแบบหลวม (controller ที่ลงท้ายด้วย _data) ──`);
    for (const p of dataPrefixes) console.log(`  prefix  ${p}   (URL ถูกประกอบตอนรัน ชื่อ action อยู่ในตัวแปร)`);
    for (const d of dataPaths) console.log(`  path    ${d}`);
  }
  if (hints.byToken.size) {
    console.log(`\n── สตริงที่มีรหัสหน้าจอ "${PAGE_TOKEN}" อยู่ข้างใน (${hints.byToken.size}) ──`);
    for (const v of [...hints.byToken].sort()) console.log(`  ${v}`);
  }

  /* ข้อมูลที่ฝังมากับหน้าและในไฟล์ .js */
  console.log(`\n── ข้อมูลที่ฝังมากับหน้า (${embedded.length} ชุด) ──`);
  if (!embedded.length) console.log("  ไม่พบ");
  for (const e of embedded.slice(0, 10)) {
    console.log(`  ${e.name.padEnd(24)} ${String(e.rows).padStart(6)} แถว   ${e.columns.slice(0, 12).join(", ")}${e.columns.length > 12 ? " …" : ""}`);
  }
  const unitSet = embedded.find((e) => e.rows > 50 && e.columns.some((c) => /room|unit/i.test(c)));
  if (unitSet) {
    console.log(`\n  ✓ ชุดที่น่าจะเป็นรายการยูนิต: ${unitSet.name} (${unitSet.rows} แถว)`);
    console.log(`    คอลัมน์ทั้งหมด: ${unitSet.columns.join(", ")}`);
    const statusCol = unitSet.columns.find((c) => /status|state|sta_/i.test(c));
    if (statusCol) {
      const tally = new Map();
      for (const r of unitSet.data) { const k = String(r?.[statusCol] ?? "").trim() || "(ว่าง)"; tally.set(k, (tally.get(k) || 0) + 1); }
      console.log(`    นับตามคอลัมน์ ${statusCol}:`);
      for (const [k, v] of [...tally].sort((a, b) => b[1] - a[1])) console.log(`      ${String(v).padStart(5)}  ${k}`);
    }
  }


  endpoints.sort((a, b) => Number(b.readOnly) - Number(a.readOnly) || a.path.localeCompare(b.path));
  const readable = endpoints.filter((e) => e.readOnly);
  console.log(`\n── endpoint ที่พบ ${endpoints.length} รายการ (ดูเป็นการอ่าน ${readable.length}) ──`);
  for (const e of endpoints) console.log(`  ${e.readOnly ? "อ่าน  " : "เขียน "} ${e.path.padEnd(56)} ${e.how} @ ${e.source}`);

  const tried = [];
  if (TRY && readable.length) {
    console.log(`\n── ลองยิงแบบ GET (${readable.length} รายการ) ──`);
    for (const e of readable) {
      const params = { maincode: client.maincode };
      if (PROJECT) { params.pre_event2 = PROJECT; params.pre_event = ""; }
      try {
        const payload = await client.getJson(e.path, params, { Referer: url });
        const d = describe(payload);
        tried.push({ ...e, ok: true, ...d });
        console.log(`  ✓ ${e.path.padEnd(56)} ${String(d.rows).padStart(6)} แถว  ${d.shape}  ${d.columns.slice(0, 8).join(", ")}${d.columns.length > 8 ? " …" : ""}`);
      } catch (err) {
        const why = String(err?.message || err).slice(0, 80).replace(/\s+/g, " ");
        tried.push({ ...e, ok: false, error: why });
        console.log(`  ✗ ${e.path.padEnd(56)} ${why}`);
      }
    }
  }

  const best = tried.filter((t) => t.ok && t.rows > 50).sort((a, b) => b.rows - a.rows);
  console.log("\n── สรุป ──");
  if (unitSet) console.log(`ข้อมูลยูนิตอยู่ในหน้าเว็บเลย: ${unitSet.name} (${unitSet.rows} แถว) — ไม่ต้องหา endpoint`);
  else if (best.length) console.log(`endpoint ที่น่าจะใช่: ${best[0].path} (${best[0].rows} แถว)`);
  else console.log("ยังไม่เจอชุดข้อมูลยูนิต — ลอง SAVE_HTML=page.html แล้วส่งไฟล์มาดู หรือเปลี่ยน PAGE เป็นหน้าอื่น");

  writeFileSync(OUT, JSON.stringify({
    page: PAGE, project: PROJECT,
    hints: { prefixes: [...hints.prefixes], dataPaths: [...hints.dataPaths], byToken: [...hints.byToken] },
    embedded: embedded.map((e) => ({ name: e.name, rows: e.rows, columns: e.columns, samples: e.data.slice(0, 3).map(maskRow) })),
    endpoints, tried,
  }, null, 2));
  log(`เขียนรายงานแล้ว: ${OUT}`);
} catch (err) {
  console.error("ล้มเหลว:", err?.message || err);
  process.exit(2);
}
