#!/usr/bin/env node
/**
 * ตรวจสอบว่า Mango RE (chaithanin.mangoanywhere.com/production.re) ให้ข้อมูลที่ระบบ Booking ต้องใช้ครบไหม — อ่านอย่างเดียว (GET เท่านั้น)
 *
 *   MANGO_USER=… MANGO_PASS=… node scripts/mango-re-probe.mjs
 *
 * ตัวเลือก (env):
 *   MANGO_BASE_URL   ค่าเริ่มต้น https://chaithanin.mangoanywhere.com/production.re
 *   MANGO_MAINCODE   รหัสบริษัทที่ login (หน้า login มีให้เลือก MG1–MG6; ค่าเริ่มต้น MG1 = บริษัท ไชยธนินทร์ จำกัด)
 *   MANGO_PROJECTS   รหัสโครงการ (pre_event2) คั่นด้วย , เพื่อจำกัด All_Transaction_Data (ค่าว่าง = ทุกโครงการที่มีสิทธิ์)
 *   OUT              ไฟล์รายงาน JSON (ค่าเริ่มต้น mango-probe-report.json) — ตัวอย่างข้อมูลถูกปิดบังชื่อลูกค้า/เบอร์โทรแล้ว
 *   SAMPLES          จำนวนแถวตัวอย่างต่อชุดข้อมูลในรายงาน (ค่าเริ่มต้น 3, 0 = ไม่เก็บตัวอย่าง)
 *   TIMEOUT_MS       ค่าเริ่มต้น 120000
 *
 * ผลลัพธ์: ตารางว่าแต่ละคอลัมน์นำเข้าห้องของ Booking (Project, Room, Building, Floor, Price, Status, …) หาได้จาก dataset/field ไหนของ Mango
 * และมีค่ากี่ % — exit code 1 ถ้าฟิลด์ที่ขาดไม่ได้หาไม่เจอ, 2 ถ้า login/เรียก endpoint ไม่ได้
 */
import { writeFileSync } from "node:fs";
import { CookieJar, analyzeUnits, coverage, fieldNames, maskRow, parseCompanies, parseLoginForm, proposeBookingStatus, resolveActionUrl, toCsv, unwrap, usesLoginDo } from "./lib/mangoProbe.mjs";

const env = (k, d = "") => (process.env[k] ?? d).trim();
const BASE = env("MANGO_BASE_URL", "https://chaithanin.mangoanywhere.com/production.re").replace(/\/$/, "");
const USER = env("MANGO_USER");
const PASS = env("MANGO_PASS");
const MAINCODE = env("MANGO_MAINCODE", "MG1");
const PROJECTS = env("MANGO_PROJECTS");
const OUT = env("OUT", "mango-probe-report.json");
const SAMPLES = Math.max(0, Number(env("SAMPLES", "3")) || 0);
const TIMEOUT = Number(env("TIMEOUT_MS", "120000")) || 120000;
if (!USER || !PASS) { console.error("Missing env: MANGO_USER / MANGO_PASS (ห้ามฝังในโค้ด — ใส่ผ่าน environment variable)"); process.exit(2); }

const log = (...a) => console.log(new Date().toISOString(), ...a);
const jar = new CookieJar();
const UA = "Mozilla/5.0 (compatible; Booking-MangoProbe/1.0)";

/** fetch ที่ส่ง/เก็บ cookie เอง และตาม redirect เอง (เพื่อเก็บ cookie จาก 302 ด้วย) */
async function request(url, opts = {}, hops = 0) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {
      ...opts, redirect: "manual", signal: ctrl.signal,
      headers: { "User-Agent": UA, Accept: "application/json, text/html, */*", "X-Requested-With": "XMLHttpRequest", ...(jar.size ? { Cookie: jar.header() } : {}), ...(opts.headers || {}) },
    });
    jar.absorb(res.headers.getSetCookie ? res.headers.getSetCookie() : []);
    if ([301, 302, 303, 307, 308].includes(res.status) && hops < 5) {
      const loc = res.headers.get("location");
      if (loc) return request(new URL(loc, url).toString(), { method: "GET" }, hops + 1);
    }
    return res;
  } finally { clearTimeout(t); }
}

async function getJson(path, params = {}) {
  const url = new URL(`${BASE}/${path.replace(/^\//, "")}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await request(url.toString());
  const text = await res.text();
  const ct = res.headers.get("content-type") || "";
  if (!res.ok) throw new Error(`GET ${path} → HTTP ${res.status} ${text.slice(0, 200)}`);
  if (!/json/i.test(ct)) throw new Error(`GET ${path} ไม่ได้ตอบ JSON (${ct || "no content-type"}; session หลุดหรือไม่มีสิทธิ์?) ${text.slice(0, 120).replace(/\s+/g, " ")}`);
  return unwrap(JSON.parse(text), path);
}

/** ตรวจว่า session ใช้ได้: /api/public/AuthStatus ต้องตอบ JSON (ไม่ถูก redirect ไปหน้า login) */
async function checkAuth() {
  const auth = await request(`${BASE}/api/public/AuthStatus`);
  const text = await auth.text();
  const ok = auth.ok && !/login/i.test(auth.url || "") && /json/i.test(auth.headers.get("content-type") || "");
  let status = null; try { status = unwrap(JSON.parse(text)); } catch { /* ไม่ใช่ envelope */ }
  return { ok, status, http: auth.status, text: text.slice(0, 120).replace(/\s+/g, " ") };
}

/**
 * login แบบหน้า Vue ของ Mango: POST authentication/login_do {userid, userpass, maincode}
 * (ไม่ทราบแน่ว่า $_post ส่ง JSON หรือ form-urlencoded → ลอง JSON ก่อน ถ้าไม่ใช่ envelope ค่อยลอง form)
 */
async function loginDo(html) {
  const companies = parseCompanies(html);
  if (companies.length && !companies.some((c) => c.maincode === MAINCODE)) {
    throw new Error(`MANGO_MAINCODE=${MAINCODE} ไม่อยู่ในรายการบริษัทของหน้า login: ${companies.map((c) => `${c.maincode}=${c.mainname}`).join(", ")}`);
  }
  const payload = { userid: USER, userpass: PASS, maincode: MAINCODE };
  const url = `${BASE}/authentication/login_do`;
  const attempts = [
    { kind: "json", body: JSON.stringify(payload), type: "application/json;charset=UTF-8" },
    { kind: "form", body: new URLSearchParams(payload).toString(), type: "application/x-www-form-urlencoded; charset=UTF-8" },
  ];
  let last = "";
  for (const a of attempts) {
    const res = await request(url, { method: "POST", body: a.body, headers: { "Content-Type": a.type, Referer: `${BASE}/Authentication/Login`, Accept: "application/json, text/plain, */*" } });
    const text = await res.text();
    let d = null; try { d = JSON.parse(text); } catch { /* ไม่ใช่ JSON */ }
    if (d && typeof d === "object" && "success" in d) {
      if (d.success) return { method: "login_do", sent: a.kind, companies, expireHours: d.expire_hours ?? null };
      const why = d.error_type === "ChangePassword" ? `รหัสผ่านหมดอายุ ระบบให้เปลี่ยนรหัสผ่านก่อน (${d.error})` : `${d.error ?? "unknown"}${d.error_type ? ` [${d.error_type}]` : ""}`;
      throw new Error(`login_do ปฏิเสธ (${a.kind}): ${why}`);
    }
    last = `${a.kind}: HTTP ${res.status} ${text.slice(0, 120).replace(/\s+/g, " ")}`;
  }
  throw new Error(`login_do ไม่ตอบ envelope {success} — ${last}`);
}

/** login แบบฟอร์ม ASP.NET ดั้งเดิม (เผื่อ deployment อื่นที่ไม่ใช่หน้า Vue) */
async function loginForm(html, loginUrl) {
  const form = parseLoginForm(html);
  if (!form) throw new Error(`ไม่พบ login form ที่ ${loginUrl} — path เปลี่ยน หรือถูก redirect`);
  if (!form.userField || !form.passField) throw new Error(`อ่าน field ของ login form ไม่ออก: ${Object.keys(form.fields).join(", ") || "(ไม่มี input ที่มี name)"}`);
  const body = new URLSearchParams({ ...form.fields, [form.userField]: USER, [form.passField]: PASS });
  await request(resolveActionUrl(BASE, form.action), {
    method: form.method, body, headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: loginUrl, Accept: "text/html,*/*", "X-Requested-With": "" },
  });
  return { method: "form", fields: Object.keys(form.fields), userField: form.userField };
}

async function login() {
  const loginUrl = `${BASE}/Authentication/Login`;
  const page = await request(loginUrl, { headers: { Accept: "text/html,*/*", "X-Requested-With": "" } });
  const html = await page.text();
  if (!page.ok) throw new Error(`GET ${loginUrl} → HTTP ${page.status}`);
  const info = usesLoginDo(html) ? await loginDo(html) : await loginForm(html, loginUrl);
  const auth = await checkAuth();
  if (!auth.ok) throw new Error(`login ผ่านแต่ AuthStatus ยังไม่ยอมรับ session (HTTP ${auth.http}: ${auth.text})`);
  return { ...info, maincode: MAINCODE, cookies: jar.size, authStatus: auth.status };
}

const report = { base: BASE, user: USER.replace(/^(.).*(.)$/, "$1***$2"), startedAt: new Date().toISOString(), steps: [], datasets: {}, coverage: [], samples: {}, statusProposal: null, errors: [] };
const datasets = {};
async function step(name, fn) {
  const t0 = Date.now();
  try {
    const out = await fn();
    const ms = Date.now() - t0;
    report.steps.push({ name, ok: true, ms, ...(out && typeof out === "object" && !Array.isArray(out) ? { info: out } : {}) });
    log(`OK   ${name} (${ms} ms)${out && out.summary ? ` — ${out.summary}` : ""}`);
    return out;
  } catch (e) {
    const ms = Date.now() - t0;
    report.steps.push({ name, ok: false, ms, error: e.message });
    report.errors.push(`${name}: ${e.message}`);
    log(`FAIL ${name} (${ms} ms) — ${e.message}`);
    return null;
  }
}
/** เก็บชุดข้อมูล — ถ้าคำตอบไม่ใช่ array (เช่น {data: [...], total}) จะบันทึกรูปแบบไว้ แล้วใช้ array ที่ใหญ่ที่สุดข้างในแทน */
const record = (name, rows) => {
  let list = Array.isArray(rows) ? rows : [];
  let shape;
  if (!Array.isArray(rows) && rows && typeof rows === "object") {
    const arrays = Object.entries(rows).filter(([, v]) => Array.isArray(v)).sort((a, b) => b[1].length - a[1].length);
    shape = { type: "object", keys: Object.keys(rows).slice(0, 30), arrayKeys: arrays.map(([k, v]) => `${k}[${v.length}]`) };
    if (arrays.length) list = arrays[0][1];
  } else if (!Array.isArray(rows)) shape = { type: typeof rows, value: rows === null ? null : String(rows).slice(0, 200) };
  datasets[name] = list;
  report.datasets[name] = { rows: list.length, fields: fieldNames(list), ...(shape ? { shape } : {}) };
  if (SAMPLES) report.samples[name] = list.slice(0, SAMPLES).map(maskRow);
  return list;
};

// 1. login
const auth = await step("login", login);
if (!auth) { finish(2); }

// 2. โครงการ
await step("projects (RE_Master_data/projectmodal3)", async () => {
  const rows = record("projects", await getJson("RE_Master_data/projectmodal3", { skip: 0, take: 200, show_unit: "false", show_project: "true", check_rights: "true", re_only: "true", show_close: "false", search_text: "" }));
  return { summary: `${rows.length} โครงการ: ${rows.map((p) => `${p.pre_event2 ?? p.maincode ?? "?"} ${p.name ?? ""}`.trim()).join(" | ").slice(0, 300)}`, count: rows.length };
});

// 3. จำนวนยูนิตแยกสถานะ
await step("unit status count (rex_master_center_data/mas_center_unit_status_count)", async () => {
  const rows = record("unit_status_count", await getJson("rex_master_center_data/mas_center_unit_status_count"));
  return { summary: `${rows.length} แถว`, count: rows.length };
});

// 4. โครงการ + ยูนิต (unit master — ตัวเดียวที่น่าจะมี ตึก/ชั้น/ประเภท/ขนาด)
await step("units (RE/MasterX/ProjectData_ProjectModal show_unit=Y)", async () => {
  const data = await getJson("RE/MasterX/ProjectData_ProjectModal", { show_zero_unit: "Y", show_unit: "Y", text: "", skip: 0, take: "" });
  // รูปแบบไม่แน่ชัด: อาจเป็น array ของยูนิต, หรือ {projects, units}, หรือโครงการที่มี units ซ้อนอยู่
  let units = [];
  if (Array.isArray(data)) {
    const nested = data.flatMap((p) => (Array.isArray(p?.units) ? p.units.map((u) => ({ __project: p.pre_event2 ?? p.maincode ?? p.name, ...u })) : Array.isArray(p?.unit) ? p.unit : []));
    units = nested.length ? nested : data;
  } else if (data && typeof data === "object") {
    const arr = Object.entries(data).filter(([, v]) => Array.isArray(v)).sort((a, b) => b[1].length - a[1].length)[0];
    units = arr ? arr[1] : [];
    for (const [k, v] of Object.entries(data)) if (Array.isArray(v) && v !== units) record(`units_${k}`, v);
  }
  record("units", units);
  return { summary: `${units.length} แถว, ฟิลด์: ${fieldNames(units).slice(0, 25).join(", ")}`, count: units.length, shape: Array.isArray(data) ? "array" : typeof data };
});

// 5. ก้อนข้อมูลหลัก
await step("All_Transaction_Data (re/reportx/All_Transaction_Data)", async () => {
  const bundle = await getJson("re/reportx/All_Transaction_Data", { pre_event2_arr: PROJECTS });
  if (!bundle || typeof bundle !== "object") throw new Error("รูปแบบไม่ใช่ object");
  const parts = [];
  for (const [k, v] of Object.entries(bundle)) { if (Array.isArray(v)) { record(k, v); parts.push(`${k}=${v.length}`); } else report.datasets[k] = { value: v }; }
  return { summary: parts.join(", "), keys: Object.keys(bundle) };
});

// 6. แคตตาล็อกรายงาน (เผื่อหา endpoint เพิ่ม)
await step("report catalog (rex_rpt/MenuReportReadList)", async () => {
  const rows = record("report_catalog", await getJson("rex_rpt/MenuReportReadList"));
  return { summary: `${rows.length} รายงาน`, count: rows.length };
});

// 6.5 เจาะข้อมูลระดับยูนิต: แยกแถวโครงการ/อาคาร/ห้อง, ค่าที่ใช้จริงของแต่ละฟิลด์, จับคู่ยูนิต ↔ ราคา ↔ ธุรกรรม
const unitStudy = analyzeUnits(datasets);
report.unitStudy = unitStudy.summary;
if (unitStudy.preview.length) {
  const csvPath = OUT.replace(/\.json$/i, "") + "-units-preview.csv";
  writeFileSync(csvPath, toCsv(unitStudy.preview));
  report.unitStudy.previewFile = csvPath;
  log(`ตัวอย่างห้องในรูปแบบนำเข้า Booking (ปิดบังชื่อลูกค้า): ${csvPath} (${unitStudy.preview.length} แถว)`);
}
if (unitStudy.summary.roomRows) datasets.rooms = unitStudy.rooms; // ให้ coverage เห็นฟิลด์ที่ derive แล้ว (Building/Floor)

// 7. เทียบกับฟิลด์ที่ Booking ต้องใช้
report.coverage = coverage(datasets);
if (datasets.transaction?.length) {
  const counts = {};
  for (const tx of datasets.transaction) { const s = proposeBookingStatus(tx); counts[s] = (counts[s] || 0) + 1; }
  report.statusProposal = { note: "ข้อเสนอการแปลงสถานะ (cancel→Available, transfer→Booked, contract→Waiting Payment, book→Reserved) — ต้องยืนยันความหมายของค่าใน Mango ก่อนใช้จริง", counts };
}
// ห้องที่ไม่มีราคาตั้งขาย / ราคาที่ไม่มีห้อง (ตรวจความสอดคล้องระหว่าง pricelist กับ unit master)
if (datasets.units?.length && datasets.pricelist?.length) {
  const unitKey = fieldNames(datasets.units).find((f) => /^pre_event$|^unit(_?(no|code|name))?$/i.test(f));
  if (unitKey) {
    const units = new Set(datasets.units.map((u) => String(u[unitKey] ?? "").trim()).filter(Boolean));
    const priced = new Set(datasets.pricelist.map((p) => String(p.pre_event ?? "").trim()).filter(Boolean));
    report.consistency = { unitKey, units: units.size, priced: priced.size, unitsWithoutPrice: [...units].filter((u) => !priced.has(u)).length, pricesWithoutUnit: [...priced].filter((u) => !units.has(u)).length };
  }
}

console.log("\nฟิลด์ที่ Booking ต้องใช้ ← แหล่งใน Mango RE");
console.log("Field         Req  Status   Source (fill %)");
for (const c of report.coverage) {
  const src = c.found.slice(0, 3).map((f) => `${f.dataset}.${f.field} ${Math.round(f.fill * 100)}%${f.how === "guess" ? "?" : ""}`).join(", ") || "-";
  console.log(`${c.field.padEnd(13)} ${c.required ? "yes " : "no  "} ${c.status.padEnd(8)} ${src}`);
}
console.log("(? = เดาจากชื่อฟิลด์ ต้องเปิดดูค่าจริงยืนยัน)");
if (report.unitStudy) {
  const u = report.unitStudy;
  console.log(`\nยูนิต: ${u.projectRows} โครงการ, ${u.buildingRows} อาคาร, ${u.roomRows} ห้อง (จาก ${u.totalRows} แถว)`);
  console.log("โครงการ:", (u.projects || []).map((p) => `${p.code} ${p.name} [${p.refcode}] ห้อง ${p.rooms}`).join(" | "));
  console.log("อาคาร:", (u.buildings || []).slice(0, 20).map((b) => `${b.project}/${b.area_code} (${b.area_name}) ${b.rooms}`).join(" | "));
  console.log("ประเภทห้อง (unit_type_name):", JSON.stringify(u.unitTypes));
  console.log("แบบห้อง (unit_style_name):", JSON.stringify(u.unitStyles));
  console.log("รูปแบบเลขห้อง (room):", JSON.stringify(u.roomPatterns));
  console.log("รูปแบบเลขห้องรายโครงการ:", JSON.stringify(u.roomPatternsByProject));
  console.log("จับคู่: มีราคา", u.roomsWithPrice, "/", u.roomRows, "· มีธุรกรรม", u.roomsWithTransaction, "· สถานะ (ข้อเสนอ)", JSON.stringify(u.statusCounts));
}
if (report.statusProposal) console.log("สถานะ (ข้อเสนอ):", JSON.stringify(report.statusProposal.counts));
if (report.consistency) console.log("units vs pricelist:", JSON.stringify(report.consistency));

const missingRequired = report.coverage.filter((c) => c.required && c.status === "missing").map((c) => c.field);
finish(report.errors.length && !datasets.transaction ? 2 : missingRequired.length ? 1 : 0, missingRequired);

function finish(code, missingRequired = []) {
  report.finishedAt = new Date().toISOString();
  report.missingRequired = missingRequired;
  report.exitCode = code;
  writeFileSync(OUT, JSON.stringify(report, null, 2));
  log(`รายงาน: ${OUT}${missingRequired.length ? ` — ฟิลด์จำเป็นที่ยังหาไม่เจอ: ${missingRequired.join(", ")}` : ""}${report.errors.length ? ` — ผิดพลาด ${report.errors.length} ขั้น` : ""}`);
  process.exit(code);
}
