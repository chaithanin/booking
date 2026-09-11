/**
 * ไคลเอนต์ Mango RE (อ่านอย่างเดียว) — ใช้ร่วมกันระหว่าง mango-re-probe.mjs และ sync-mango-rooms.mjs
 * จัดการ cookie session, redirect, การ login แบบหน้า Vue (authentication/login_do) และแบบฟอร์ม ASP.NET
 */
import { CookieJar, parseCompanies, parseLoginForm, resolveActionUrl, unwrap, usesLoginDo } from "./mangoProbe.mjs";

export const MANGO_DEFAULT_BASE = "https://chaithanin.mangoanywhere.com/production.re";

/**
 * @param {{ baseUrl?: string, user: string, password: string, maincode?: string, timeoutMs?: number, userAgent?: string }} opts
 */
export function createMangoClient(opts) {
  const BASE = (opts.baseUrl || MANGO_DEFAULT_BASE).replace(/\/$/, "");
  const USER = opts.user;
  const PASS = opts.password;
  const MAINCODE = opts.maincode || "MG1";
  const TIMEOUT = opts.timeoutMs || 120000;
  const UA = opts.userAgent || "Mozilla/5.0 (compatible; Booking-Mango/1.0)";
  const jar = new CookieJar();

  /** fetch ที่ส่ง/เก็บ cookie เอง และตาม redirect เอง (เพื่อเก็บ cookie จาก 302 ด้วย) */
  async function request(url, reqOpts = {}, hops = 0) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), TIMEOUT);
    try {
      const res = await fetch(url, {
        ...reqOpts, redirect: "manual", signal: ctrl.signal,
        headers: { "User-Agent": UA, Accept: "application/json, text/html, */*", "X-Requested-With": "XMLHttpRequest", ...(jar.size ? { Cookie: jar.header() } : {}), ...(reqOpts.headers || {}) },
      });
      jar.absorb(res.headers.getSetCookie ? res.headers.getSetCookie() : []);
      if ([301, 302, 303, 307, 308].includes(res.status) && hops < 5) {
        const loc = res.headers.get("location");
        if (loc) return request(new URL(loc, url).toString(), { method: "GET" }, hops + 1);
      }
      return res;
    } finally { clearTimeout(t); }
  }

  /** ข้อความดิบของคำขอ GET ล่าสุด (ไว้ดูตอน endpoint ตอบ 0 แถวแล้วไม่รู้ว่าเพราะอะไร) */
  let lastRaw = { path: "", url: "", status: 0, contentType: "", body: "" };
  const lastResponse = () => lastRaw;

  async function getJson(path, params = {}, headers = {}) {
    const url = new URL(`${BASE}/${path.replace(/^\//, "")}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const res = await request(url.toString(), { headers });
    const text = await res.text();
    const ct = res.headers.get("content-type") || "";
    lastRaw = { path, url: url.toString(), status: res.status, contentType: ct, body: text };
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

  /** ดึง unit master + ก้อนข้อมูลธุรกรรม (ใช้ชุดเดียวกับ probe) */
  async function fetchDatasets(projectFilter = "") {
    const datasets = {};
    const data = await getJson("RE/MasterX/ProjectData_ProjectModal", { show_zero_unit: "Y", show_unit: "Y", text: "", skip: 0, take: "" });
    let units = [];
    if (Array.isArray(data)) {
      const nested = data.flatMap((p) => (Array.isArray(p?.units) ? p.units.map((u) => ({ __project: p.pre_event2 ?? p.maincode ?? p.name, ...u })) : []));
      units = nested.length ? nested : data;
    } else if (data && typeof data === "object") {
      const arrays = Object.entries(data).filter(([, v]) => Array.isArray(v)).sort((a, b) => b[1].length - a[1].length);
      units = arrays.length ? arrays[0][1] : [];
    }
    datasets.units = units;
    const bundle = await getJson("re/reportx/All_Transaction_Data", { pre_event2_arr: projectFilter });
    if (bundle && typeof bundle === "object") for (const [k, v] of Object.entries(bundle)) if (Array.isArray(v)) datasets[k] = v;
    return datasets;
  }

  /**
   * ธุรกรรมล่าสุดต่อยูนิต (หน้าจอ rex_trn_sale/trn_sale_020100_show_units ใช้ endpoint นี้)
   * เป็นแหล่งเดียวที่มีสถานะ "Holding" ซึ่ง All_Transaction_Data ไม่มี
   * @param {string} preEvent2 รหัสโครงการ เช่น 2026001
   */
  async function fetchLastTransaction(preEvent2, preEvent = "") {
    // หน้าเว็บที่เรียก endpoint นี้อยู่ในโมดูล REWEB และส่ง Referer ของหน้ารายการยูนิตมาด้วย
    if (!jar.has("re_module")) jar.set("re_module", "REWEB");
    const referer = `${BASE}/rex_trn_sale/trn_sale_020100_show_units?pre_event2=${encodeURIComponent(preEvent2)}`;
    return getJson("Api/Public/LastTransaction", { maincode: MAINCODE, pre_event2: preEvent2, pre_event: preEvent }, { Referer: referer });
  }

  /**
   * ข้อมูลยูนิตของหน้าผังโครงการ (mapeditor/mapdata) — แหล่งที่หน้ารายการยูนิตใช้จริง
   * เป็นแหล่งเดียวที่มีสถานะ Holding ซึ่ง All_Transaction_Data ไม่มี
   * @param {string} preEvent2 รหัสโครงการ เช่น 2026001
   * @param {{status?: string, area?: string, floor?: boolean|string}} opts
   *   status ค่าว่าง = ทุกสถานะ (หน้าเว็บส่ง A ตอนเปิดแท็บว่าง)
   *   area   ค่าว่าง = ทุกอาคาร
   *   floor  true = แยกตามชั้น
   */
  async function fetchMapData(preEvent2, opts = {}) {
    if (!jar.has("re_module")) jar.set("re_module", "REWEB");
    const referer = `${BASE}/rex_trn_sale/trn_sale_020100_show_units?pre_event2=${encodeURIComponent(preEvent2)}`;
    return getJson("mapeditor/mapdata", {
      pre_event2: preEvent2,
      status: opts.status ?? "",
      area: opts.area ?? "",
      floor: opts.floor === undefined ? "true" : String(opts.floor),
    }, { Referer: referer });
  }

  /** รายชื่อโครงการพร้อมรหัส pre_event2 (ไว้หาว่ารหัสของโครงการที่ต้องการคืออะไร) */
  async function listProjects() {
    const data = await getJson("RE/MasterX/ProjectData_ProjectModal", { show_zero_unit: "Y", show_unit: "N", text: "", skip: 0, take: "" });
    const rows = Array.isArray(data) ? data : Object.values(data || {}).find((v) => Array.isArray(v)) || [];
    const seen = new Map();
    for (const r of rows) {
      const code = String(r?.pre_event2 ?? "").trim();
      if (!code || seen.has(code)) continue;
      seen.set(code, { code, name: String(r?.pre_des ?? "").trim() });
    }
    return [...seen.values()];
  }

  return { base: BASE, maincode: MAINCODE, jar, request, getJson, checkAuth, login, fetchDatasets, fetchLastTransaction, fetchMapData, listProjects, lastResponse };
}
