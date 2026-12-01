/**
 * ส่วนที่ไม่ต้องต่อเน็ตของตัวตรวจสอบ Mango RE (scripts/mango-re-probe.mjs) — แยกไว้ให้เขียนเทสได้
 *   - parseLoginForm / resolveActionUrl : อ่านฟอร์ม login ของ ASP.NET (ชื่อ field ไม่คงที่ + __RequestVerificationToken)
 *   - CookieJar                          : เก็บ session cookie ให้ fetch (Node ไม่มี cookie jar ในตัว)
 *   - unwrap                             : แกะ envelope {success, error, data}
 *   - BOOKING_FIELDS + coverage          : เทียบว่าข้อมูลที่ Booking ต้องใช้ หาได้จากชุดข้อมูลไหน/ฟิลด์ไหนของ Mango
 *   - mask                               : ปิดบังชื่อลูกค้า/เบอร์โทรในตัวอย่างที่บันทึกลงรายงาน
 */

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return m ? (m[1] ?? m[2] ?? m[3] ?? "") : undefined;
};
const decode = (s) => String(s).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** อ่านฟอร์ม login: action, ค่า input ทุกตัว (รวม hidden), และชื่อ field ของ user/password */
export function parseLoginForm(html) {
  const forms = [...String(html).matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  const form = forms.find((f) => /type\s*=\s*["']?password/i.test(f)) || forms[0];
  if (!form) return null;
  const open = form.match(/<form\b[^>]*>/i)[0];
  const fields = {};
  let userField = null;
  let passField = null;
  for (const tag of form.match(/<(?:input|select)\b[^>]*>/gi) || []) {
    const name = attr(tag, "name");
    if (!name) continue;
    const type = (attr(tag, "type") || "text").toLowerCase();
    if (type === "submit" || type === "button" || type === "image") continue;
    if (type === "password") passField = passField || name;
    else if ((type === "text" || type === "email") && !userField) userField = name;
    else if (type === "checkbox" && attr(tag, "checked") === undefined) continue;
    fields[name] = decode(attr(tag, "value") ?? "");
  }
  return { action: decode(attr(open, "action") ?? ""), method: (attr(open, "method") || "post").toUpperCase(), fields, userField, passField };
}

/** URL ปลายทางของฟอร์ม: absolute → ใช้ตามนั้น, ขึ้นต้น "/" → ต่อกับ origin, อื่นๆ → ต่อกับ base */
export function resolveActionUrl(base, action) {
  const b = String(base).replace(/\/$/, "");
  if (!action) return `${b}/Authentication/Login`;
  if (/^https?:\/\//i.test(action)) return action;
  if (action.startsWith("/")) return new URL(b).origin + action;
  return `${b}/${action}`;
}

export class CookieJar {
  constructor() { this.cookies = new Map(); }
  /** รับค่า Set-Cookie (array) จาก response */
  absorb(setCookies) {
    for (const line of setCookies || []) {
      const first = String(line).split(";")[0];
      const i = first.indexOf("=");
      if (i <= 0) continue;
      const name = first.slice(0, i).trim();
      const value = first.slice(i + 1).trim();
      if (/;\s*max-age=0\b/i.test(line) || /expires=Thu, 01 Jan 1970/i.test(line)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  /** ตั้ง cookie เองสำหรับค่าที่เซิร์ฟเวอร์ไม่ได้ส่งมาแต่หน้าเว็บมี (เช่น re_module=REWEB) */
  set(name, value) { this.cookies.set(String(name), String(value)); }
  has(name) { return this.cookies.has(String(name)); }
  header() { return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "); }
  get size() { return this.cookies.size; }
}

/** แกะ {success, error, data}; ถ้าไม่ใช่ envelope คืน body ตามเดิม */
export function unwrap(body, path = "") {
  if (body && typeof body === "object" && !Array.isArray(body) && "success" in body) {
    if (!body.success) throw new Error(`${path} error: ${JSON.stringify(body.error ?? null).slice(0, 300)}`);
    return body.data;
  }
  return body;
}

/**
 * ฟิลด์ที่ Booking ต้องใช้ (คอลัมน์นำเข้าห้อง) → แหล่งที่คาดว่าจะหาได้ใน Mango
 *   sources: [dataset, field] ที่รู้ชื่อแน่แล้ว (จาก Mango_RE_API_findings.md)
 *   guess:   regex ค้นหาชื่อฟิลด์ในทุก dataset เมื่อไม่รู้ชื่อแน่ (unit master ยังไม่เคยเปิดดู)
 *   required: ขาดไม่ได้สำหรับการนำเข้าห้อง
 */
export const BOOKING_FIELDS = [
  { field: "Project", required: true, sources: [["projects", "name"], ["projects", "pre_event2"], ["transaction", "pre_event2"]], guess: /^(project|proj|pre_event2)/i },
  { field: "Room", required: true, sources: [["rooms", "room"], ["units", "room"], ["pricelist", "pre_event"], ["transaction", "pre_event"], ["units", "pre_event"]], guess: /^(unit|room|pre_event$|unit_?(no|code|name))/i },
  { field: "Building", required: true, sources: [["rooms", "building"], ["units", "area_code"], ["units", "area_name"]], guess: /(building|tower|bldg|block)/i },
  { field: "Floor", required: true, sources: [["rooms", "floor"]], guess: /floor|storey|level/i },
  { field: "Type", required: false, sources: [["rooms", "type"], ["units", "unit_style_name"]], guess: /(unit_?type|room_?type|model|type_?name|^type$)/i },
  { field: "Size", required: false, sources: [["rooms", "size"]], guess: /(area|size|sqm|sq_?m|usable)/i },
  { field: "View", required: false, sources: [], guess: /view/i },
  { field: "Direction", required: false, sources: [], guess: /(direction|facing|orient)/i },
  { field: "Price", required: true, sources: [["rooms", "price"], ["pricelist", "asking_price"], ["transaction", "amount"], ["transaction", "netamount"]], guess: /(price|amount)/i },
  { field: "Quota", required: false, sources: [], guess: /(quota|nation|foreign|thai|ownership)/i },
  { field: "Status", required: true, sources: [["rooms", "status"], ["transaction", "book_status"], ["transaction", "contract_status"], ["transaction", "transfer_status"], ["transaction", "cancel_status"], ["units", "status"]], guess: /status/i },
  { field: "Customer", required: false, sources: [["transaction", "customer_name"]], guess: /(customer|buyer|cust)/i },
  { field: "Mobile", required: false, sources: [], guess: /(mobile|phone|tel)/i },
  { field: "Sale", required: false, sources: [["transaction", "salename"], ["transaction", "salecode"]], guess: /(sale(s)?_?(name|code|man|person)|^sale)/i },
  { field: "Agency", required: false, sources: [], guess: /(agent|agency|broker|referr)/i },
  { field: "BookingID", required: false, sources: [["transaction", "book_number"], ["transaction", "docno"]], guess: /(book_?(no|number|id)|docno)/i },
  { field: "BookingTime", required: false, sources: [["transaction", "book_date"]], guess: /book_?date/i },
  { field: "Note", required: false, sources: [], guess: /(remark|note|comment)/i },
  { field: "Image", required: false, sources: [], guess: /(image|photo|picture|img)/i },
];

const isEmpty = (v) => v === null || v === undefined || String(v).trim() === "";

/** อัตราฟิลด์ที่มีค่า (0–1) */
export function fillRate(rows, field) {
  if (!rows?.length) return 0;
  let n = 0;
  for (const r of rows) if (!isEmpty(r?.[field])) n++;
  return n / rows.length;
}

/** ชื่อฟิลด์ทั้งหมดของ dataset (รวมจากทุกแถว ไม่ใช่แค่แถวแรก) */
export function fieldNames(rows, limit = 500) {
  const keys = new Set();
  for (const r of (rows || []).slice(0, limit)) if (r && typeof r === "object") for (const k of Object.keys(r)) keys.add(k);
  return [...keys];
}

/**
 * ตรวจว่าแต่ละฟิลด์ที่ Booking ต้องใช้ หาได้จากไหน
 * @param datasets {name: rows[]}  เช่น {projects, units, transaction, pricelist, ...}
 * @returns [{field, required, found: [{dataset, field, fill}], status: "ok"|"partial"|"missing"}]
 */
export function coverage(datasets) {
  const out = [];
  for (const spec of BOOKING_FIELDS) {
    const found = [];
    const seen = new Set();
    const push = (ds, f, how) => {
      const rows = datasets[ds];
      if (!Array.isArray(rows) || !rows.length) return;
      const key = `${ds}.${f}`;
      if (seen.has(key) || !fieldNames(rows).includes(f)) return;
      seen.add(key);
      found.push({ dataset: ds, field: f, fill: Number(fillRate(rows, f).toFixed(3)), how });
    };
    for (const [ds, f] of spec.sources) push(ds, f, "known");
    for (const [ds, rows] of Object.entries(datasets)) for (const f of fieldNames(rows)) if (spec.guess.test(f)) push(ds, f, "guess");
    const best = Math.max(0, ...found.map((f) => f.fill));
    out.push({ field: spec.field, required: spec.required, found, status: best >= 0.5 ? "ok" : best > 0 ? "partial" : "missing" });
  }
  return out;
}

/** ปิดบังข้อมูลส่วนบุคคลในตัวอย่างที่บันทึกลงรายงาน (ชื่อลูกค้า/เบอร์โทร/อีเมล/เลขบัตร) */
export function mask(value, key = "") {
  const k = String(key).toLowerCase();
  const s = String(value ?? "");
  if (!s) return s;
  if (/(customer|buyer|cust|contact)/.test(k) && /name/.test(k)) return s.length <= 2 ? "**" : `${s.slice(0, 1)}${"*".repeat(Math.min(6, s.length - 1))}`;
  if (/(mobile|phone|tel|email|mail|id_?card|citizen|passport|address|line_?id)/.test(k)) return s.length <= 4 ? "****" : `${"*".repeat(s.length - 4)}${s.slice(-4)}`;
  return s;
}

export function maskRow(row) {
  const out = {};
  for (const [k, v] of Object.entries(row || {})) out[k] = mask(v, k);
  return out;
}

/**
 * แปลงสถานะธุรกรรมของ Mango เป็นสถานะห้องของ Booking
 * ลำดับขั้นใน Mango: ว่าง → Holding → จองล่วงหน้า → ใบจอง → สัญญา → ดาวน์ → โอน
 *
 * **กติกาที่ผู้ดูแลระบบกำหนด (6 ต.ค. 2026): ว่างเท่านั้นคือว่าง ที่เหลือขึ้น "ขายแล้ว" ทั้งหมด**
 *   ยกเลิก                              → Available (ห้องกลับมาว่างจริง)
 *   โอน / ดาวน์ / สัญญา / ใบจอง / Holding → Booked (สถานะกลาง SOLD — ขายแล้ว)
 *   อื่นๆ                                → Available
 *
 * ใช้กติกาเดียวกับ MANGO_MAP_STATUS ของ mapeditor/mapdata — ไม่งั้นห้องที่ mapdata ไม่มี
 * (เช่น LOVEIT ตึก D ห้อง xx16) จะขึ้น "จองแล้ว" ขณะที่ห้องอื่นขึ้น "ขายแล้ว" ทั้งที่สถานะเดียวกัน
 */
export function proposeBookingStatus(tx) {
  const yes = (v) => v === true || v === 1 || /^(y|yes|true|1|t)$/i.test(String(v ?? "").trim());
  if (yes(tx?.cancel_status)) return "Available";
  if (yes(tx?.transfer_status)) return "Booked";
  if (yes(tx?.down_status)) return "Booked";
  if (yes(tx?.contract_status)) return "Booked";
  if (yes(tx?.book_status)) return "Booked";
  if (yes(tx?.hold_status) || yes(tx?.holding_status) || yes(tx?.hold_flag)) return "Booked";
  return "Available";
}

/** ชื่อคอลัมน์ที่อาจเป็น "รหัสยูนิต" ใน Api/Public/LastTransaction (เรียงตามความน่าเชื่อถือ) */
export const LAST_TX_UNIT_KEYS = ["unit_code", "unitcode", "unit_no", "unitno", "refcode", "ref_code", "unit_name", "unitname", "room", "room_no", "unit"];

/** ชื่อคอลัมน์ที่อาจเป็น "สถานะเป็นข้อความ" ใน Api/Public/LastTransaction */
export const LAST_TX_STATUS_KEYS = ["status_name", "statusname", "trn_status", "status_text", "sale_status", "status_desc", "last_status", "status"];

/** คำที่บอกว่าแถวนี้คือ Holding (ทั้งไทยและอังกฤษ ตามที่เห็นในหน้าจอ Mango) */
export const HOLDING_PATTERNS = [/holding/i, /โฮลด/, /ฮลด/, /^hold$/i, /จองชั่วคราว/];

/** เลือกคอลัมน์แรกที่มีค่าจริงในชุดแถว (ใช้เดาชื่อฟิลด์ของ endpoint ที่ยังไม่เคยเห็น schema) */
export function pickKey(rows, candidates, minFill = 0.5) {
  const list = (Array.isArray(rows) ? rows : []).slice(0, 500).filter((r) => r && typeof r === "object");
  if (!list.length) return null;
  const realName = new Map();
  for (const r of list) for (const k of Object.keys(r)) if (!realName.has(k.toLowerCase())) realName.set(k.toLowerCase(), k);
  const fillOf = (key) => list.filter((r) => String(r?.[key] ?? "").trim() !== "").length / list.length;
  let best = null;
  for (const c of candidates) {
    const real = realName.get(String(c).toLowerCase());
    if (!real) continue;
    const fill = fillOf(real);
    if (fill === 0) continue;
    // คอลัมน์ที่มีค่าเกือบทุกแถวคือตัวจริง — คอลัมน์ที่มีค่าแค่แถวเดียว (เช่น unitcode ที่เก็บหน่วยวัด) ต้องไม่ถูกเลือก
    if (fill >= minFill) return real;
    if (!best || fill > best.fill) best = { real, fill };
  }
  return best?.real ?? null;
}

/** ทำให้ payload ของ LastTransaction เป็น array ของแถว ไม่ว่าจะห่อมาแบบไหน */
export function lastTransactionRows(payload) {
  const body = unwrap(payload, "Api/Public/LastTransaction");
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object") {
    const arrays = Object.values(body).filter((v) => Array.isArray(v)).sort((a, b) => b.length - a.length);
    if (arrays.length) return arrays[0];
  }
  return [];
}

/**
 * ทำดัชนีธุรกรรมล่าสุดต่อยูนิต และบอกว่ายูนิตไหนอยู่สถานะ Holding
 * คืน { unitKey, statusKey, byUnit: Map<string, row>, holding: Set<string>, statuses: Record<string, number> }
 * รหัสยูนิตถูก normalize (ตัดช่องว่าง/ขีด และเป็นตัวพิมพ์ใหญ่) เพื่อให้จับคู่กับรหัสห้องของ Booking ได้
 */
export function indexLastTransaction(payload) {
  const rows = lastTransactionRows(payload);
  const unitKey = pickKey(rows, LAST_TX_UNIT_KEYS);
  const statusKey = pickKey(rows, LAST_TX_STATUS_KEYS);
  const norm = (v) => String(v ?? "").trim().toUpperCase().replace(/[\s_-]+/g, "");
  const byUnit = new Map();
  const holding = new Set();
  const statuses = {};
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const code = unitKey ? norm(r[unitKey]) : "";
    if (code && !byUnit.has(code)) byUnit.set(code, r);
    const label = statusKey ? String(r[statusKey] ?? "").trim() : "";
    if (label) statuses[label] = (statuses[label] || 0) + 1;
    const isHolding = HOLDING_PATTERNS.some((re) => re.test(label))
      || r.hold_status === true || r.hold_status === 1 || /^(y|yes|true|1|t)$/i.test(String(r.hold_status ?? "").trim());
    if (isHolding && code) holding.add(code);
  }
  return { unitKey, statusKey, byUnit, holding, statuses, rows: rows.length };
}

/**
 * ทำให้คำตอบของ mapeditor/mapdata เป็น array ของแถวยูนิต
 * โครงสร้างอาจซ้อนกัน (floor=true ทำให้ข้อมูลถูกจัดกลุ่มตามชั้น) จึงไล่เก็บทุกระดับ
 * แล้วเลือกชุดที่มีคอลัมน์หน้าตาเหมือนยูนิตและมีแถวมากที่สุด
 */
export function mapDataRows(payload) {
  const body = unwrap(payload, "mapeditor/mapdata");
  const looksLikeUnit = (row) => row && typeof row === "object" && !Array.isArray(row)
    && Object.keys(row).some((k) => /^(room|unit|unit_code|unitcode|unit_no|refcode|pre_event)$/i.test(k));
  const groups = [];
  const walk = (node, depth = 0) => {
    if (depth > 6 || !node) return;
    if (Array.isArray(node)) {
      const objects = node.filter((r) => r && typeof r === "object" && !Array.isArray(r));
      if (objects.length && objects.some(looksLikeUnit)) groups.push(objects.filter(looksLikeUnit));
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node === "object") for (const v of Object.values(node)) walk(v, depth + 1);
  };
  walk(body);
  if (!groups.length) {
    if (Array.isArray(body)) return body.filter((r) => r && typeof r === "object");
    return [];
  }
  // รวมทุกกลุ่มแล้วตัดแถวซ้ำด้วยการเทียบทั้งอ็อบเจกต์ (ชุดซ้อนกันจะให้แถวเดียวกัน)
  const seen = new Set();
  const out = [];
  for (const g of groups) for (const r of g) {
    const key = JSON.stringify(r);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/** ชื่อคอลัมน์ที่อาจเป็น "อาคาร" ในข้อมูลของ Mango (mapdata ใช้ area / area_name) */
export const MAP_BUILDING_KEYS = ["area", "area_code", "area_name", "building", "building_code", "block", "tower"];

/** ชื่อคอลัมน์ที่อาจเป็น "รหัสห้อง" ใน mapdata — room มาก่อน refcode เพราะ refcode เป็นรหัสอ้างอิงรายยูนิต ไม่ใช่เลขห้อง */
export const MAP_UNIT_KEYS = ["room", "unit_number", "unit_no", "unit_code", "unitcode", "refcode"];

/** ชื่อคอลัมน์ที่อาจเป็น "สถานะ" ใน mapdata — unitstatus คือตัวจริงที่ยืนยันแล้ว */
export const MAP_STATUS_KEYS = ["unitstatus", "unit_status", "status_name", "statusname", "sale_status", "status"];

/** ชื่อคอลัมน์ที่อาจเป็น "พื้นที่" ใน mapdata — land_space_final คือพื้นที่สุดท้ายที่ใช้ทำสัญญา */
export const MAP_SIZE_KEYS = ["land_space_final", "land_space", "unit_area", "area_size", "size"];

/**
 * ทำดัชนีสถานะและพื้นที่รายยูนิตจาก mapeditor/mapdata
 * เดาชื่อคอลัมน์เองเพราะ schema ยังไม่คงที่ แล้วคืนดัชนีสองชั้น
 *   byBuildingCode: "อาคาร::รหัสห้อง" → สถานะดิบ (แม่นกว่า ใช้ก่อน)
 *   byCode:         "รหัสห้อง" → สถานะดิบ (เฉพาะรหัสที่ไม่ซ้ำข้ามอาคาร)
 * @param {Array} rows แถวจาก mapDataRows()
 */
export function indexMapStatuses(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const unitKey = pickKey(list, MAP_UNIT_KEYS);
  const statusKey = pickKey(list, MAP_STATUS_KEYS);
  const buildingKey = pickKey(list, MAP_BUILDING_KEYS);
  const sizeKey = pickKey(list, MAP_SIZE_KEYS);
  const code = (v) => String(v ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^[A-Z]+/, "");
  const num = (v) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return isNaN(n) || n <= 0 ? null : n; };
  const byBuildingCode = new Map();
  const sizeByBuildingCode = new Map();
  const counts = new Map();
  const sizeCounts = new Map();
  const tally = {};
  for (const r of list) {
    if (!r || typeof r !== "object" || !unitKey) continue;
    const c = code(r[unitKey]);
    if (!c) continue;
    const raw = statusKey ? String(r[statusKey] ?? "").trim() : "";
    if (raw) tally[raw] = (tally[raw] || 0) + 1;
    const size = sizeKey ? num(r[sizeKey]) : null;
    const b = buildingKey ? String(r[buildingKey] ?? "").trim().toUpperCase() : "";
    if (b) {
      byBuildingCode.set(`${b}::${c}`, raw);
      if (size !== null) sizeByBuildingCode.set(`${b}::${c}`, size);
    }
    const prev = counts.get(c);
    counts.set(c, prev ? { raw: prev.raw, n: prev.n + 1 } : { raw, n: 1 });
    const prevSize = sizeCounts.get(c);
    sizeCounts.set(c, prevSize ? { size: prevSize.size, n: prevSize.n + 1 } : { size, n: 1 });
  }
  const byCode = new Map();
  for (const [c, v] of counts) if (v.n === 1) byCode.set(c, v.raw);
  const sizeByCode = new Map();
  for (const [c, v] of sizeCounts) if (v.n === 1 && v.size !== null) sizeByCode.set(c, v.size);
  // ชื่ออาคารที่ mapdata ใช้จริง — เอาไว้เทียบกับชื่อฝั่งชุดธุรกรรมที่อาจสะกดต่างกัน
  const buildings = [...new Set([...byBuildingCode.keys()].map((k) => k.split("::")[0]).filter(Boolean))];
  return { unitKey, statusKey, buildingKey, sizeKey, byBuildingCode, byCode, sizeByBuildingCode, sizeByCode, buildings, tally, rows: list.length };
}

/**
 * สรุปคอลัมน์ของชุดข้อมูล: คอลัมน์ไหนมีค่าไม่กี่แบบ (เช่นรหัสสถานะ) และแต่ละแบบมีกี่แถว
 * ใช้หาว่าคอลัมน์ไหนคือสถานะ และรหัสสถานะของ Mango มีอะไรบ้าง
 */
export function summarizeColumns(rows, maxDistinct = 15) {
  const list = Array.isArray(rows) ? rows : [];
  const cols = [...new Set(list.flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
  return cols.map((col) => {
    const tally = new Map();
    const distinctValues = new Set();
    let filled = 0;
    for (const r of list) {
      const raw = r?.[col];
      const v = raw === null || raw === undefined ? "" : String(raw).trim();
      if (v !== "") filled++;
      distinctValues.add(v);
      if (distinctValues.size <= maxDistinct) tally.set(v || "(ว่าง)", (tally.get(v || "(ว่าง)") || 0) + 1);
    }
    const distinct = distinctValues.size;
    return {
      column: col,
      filled,
      fillRate: list.length ? Math.round((filled / list.length) * 100) : 0,
      distinct,
      values: distinct <= maxDistinct ? Object.fromEntries([...tally].sort((a, b) => b[1] - a[1])) : null,
    };
  });
}

/** รายชื่อบริษัท (maincode/mainname) ที่ฝังอยู่ในหน้า login ของ Mango: compData: JSON.parse(`[...]`) */
export function parseCompanies(html) {
  const m = String(html).match(/compData\s*:\s*JSON\.parse\(\s*`([\s\S]*?)`\s*\)/);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[1]);
    return Array.isArray(arr) ? arr.map((c) => ({ maincode: String(c.maincode ?? "").trim(), mainname: String(c.mainname ?? "").trim() })).filter((c) => c.maincode) : [];
  } catch { return []; }
}

/** คำที่บอกว่า endpoint นั้นเขียนข้อมูล — ห้ามยิงทดสอบเด็ดขาด */
export const WRITE_ENDPOINT_PATTERNS = [
  /_do\b/i, /save/i, /update/i, /insert/i, /delete/i, /remove/i, /cancel/i, /create/i,
  /edit/i, /upload/i, /import/i, /submit/i, /approve/i, /confirm/i, /post\b/i, /add\b/i,
  /set_/i, /_set\b/i, /send/i, /pay/i, /void/i, /close/i, /lock/i, /gen_/i, /print/i,
];

/** endpoint นั้นปลอดภัยที่จะลองยิงแบบ GET ไหม (ไม่มีคำที่ส่อว่าเป็นการเขียน) */
export const isReadOnlyEndpoint = (path) => !WRITE_ENDPOINT_PATTERNS.some((re) => re.test(String(path)));

/** สตริงที่มี / แต่ไม่ใช่ endpoint: MIME type, รูปแบบวันที่, หน่วย */
const NOT_AN_ENDPOINT = [
  /^(application|text|image|audio|video|font|multipart|model)\//i,
  /^[dDmMyYhHsSaA/:.\- ]+$/,          // d/m/Y, DD/MM/YYYY, HH:mm
  /^\d+\/\d+$/,                       // 1/2
  /^(n\/a|and\/or|w\/o|km\/h|kg\/m)$/i,
];

/**
 * ดึงรายชื่อ endpoint ที่หน้าเว็บของ Mango เรียก จากโค้ด JS ที่ฝังอยู่ในหน้า (หรือไฟล์ .js ที่หน้านั้นโหลด)
 * จับทั้งรูปแบบ $_post(f, 'path'), $_get('path'), axios.get('path'), url: 'path'
 * และสตริงใดๆ ที่หน้าตาเหมือน path ของ endpoint (มี / และไม่ใช่ไฟล์ static / MIME type / รูปแบบวันที่)
 * @param {string} html เนื้อหาที่จะสแกน
 * @param {string} source ชื่อแหล่งที่มา (ไว้บอกว่าเจอในไฟล์ไหน)
 */
export function extractEndpoints(html, source = "page") {
  const text = String(html || "");
  const found = new Map();
  const add = (raw, how) => {
    const original = String(raw || "").trim();
    let p = original.replace(/^[.~]?\//, "").replace(/^production\.re\//i, "");
    if (!p || p.length > 200) return;
    if (/^(https?:)?\/\//i.test(original) && !/mangoanywhere/i.test(original)) return;   // ปลายทางภายนอก
    if (!p.includes("/")) return;
    if (/\.(js|css|png|jpe?g|gif|svg|ico|woff2?|ttf|map|html?)(\?|$)/i.test(p)) return;
    if (/[\s<>{}$`]/.test(p)) return;                                                    // มีตัวแปรแทรก ใช้ไม่ได้ตรงๆ
    if (NOT_AN_ENDPOINT.some((re) => re.test(p))) return;
    if (!/^[A-Za-z][\w.\-]*(\/[\w.\-]+)+$/.test(p)) return;
    if (!/[_A-Z]/.test(p.split("/").pop())) return;   // ส่วนท้ายของ endpoint จริงมักมี _ หรือตัวพิมพ์ใหญ่
    const key = p.toLowerCase();
    if (!found.has(key)) found.set(key, { path: p, how, source, readOnly: isReadOnlyEndpoint(p) });
  };

  for (const m of text.matchAll(/\$_post\s*\([^,]+,\s*['"`]([^'"`]+)['"`]/g)) add(m[1], "$_post");
  for (const m of text.matchAll(/\$_get\s*\(\s*['"`]([^'"`]+)['"`]/g)) add(m[1], "$_get");
  for (const m of text.matchAll(/axios\s*\.\s*(get|post)\s*\(\s*['"`]([^'"`]+)['"`]/g)) add(m[2], `axios.${m[1]}`);
  for (const m of text.matchAll(/\burl\s*:\s*['"`]([^'"`]+)['"`]/g)) add(m[1], "url:");
  for (const m of text.matchAll(/['"`]([A-Za-z][\w.\-]*(?:\/[\w.\-]+)+)['"`]/g)) add(m[1], "string");

  return [...found.values()].sort((a, b) => Number(b.readOnly) - Number(a.readOnly) || a.path.localeCompare(b.path));
}

/**
 * ค้นหาแบบหลวม: เบาะแสของ endpoint ที่ตัวจับแบบเข้มมองไม่เห็น
 * เช่น URL ที่ประกอบจากการต่อสตริง ("rex_trn_sale_data/" + action) ซึ่งพบมากใน bundle ที่ถูก minify
 * คืน { prefixes, dataPaths } — prefixes คือสตริงที่ลงท้ายด้วย / (ชื่อ controller)
 * dataPaths คือทุก path ที่อยู่ใต้ controller ที่ลงท้ายด้วย _data ตามแบบแผนของ Mango
 */
export function extractEndpointHints(text) {
  const body = String(text || "");
  const prefixes = new Set();
  const dataPaths = new Set();
  for (const m of body.matchAll(/['"`]([A-Za-z][\w.\-]*(?:\/[\w.\-]+)*\/)['"`]/g)) {
    const p = m[1];
    if (p.length < 4 || p.length > 120) continue;
    if (/^(https?:)?\/\//i.test(p)) continue;
    if (/^(application|text|image|audio|video|font|multipart|model)\//i.test(p)) continue;
    prefixes.add(p);
  }
  for (const m of body.matchAll(/([A-Za-z][\w]*_data)\/([\w]*)/g)) dataPaths.add(m[2] ? `${m[1]}/${m[2]}` : `${m[1]}/`);
  return { prefixes: [...prefixes].sort(), dataPaths: [...dataPaths].sort() };
}

/**
 * หาสตริงทุกตัวที่มีคำที่กำหนดอยู่ข้างใน — ใช้ค้นด้วยรหัสหน้าจอ (เช่น 020100)
 * เพราะชื่อ action ของหน้านั้นมักมีรหัสเดียวกันฝังอยู่
 */
export function findStringsContaining(text, needle, limit = 60) {
  const n = String(needle || "").trim();
  if (!n) return [];
  const out = new Set();
  for (const m of String(text || "").matchAll(/['"`]([^'"`\n]{3,120})['"`]/g)) {
    if (m[1].toLowerCase().includes(n.toLowerCase())) out.add(m[1]);
    if (out.size >= limit) break;
  }
  return [...out].sort();
}

/** ไลบรารีของบุคคลที่สาม — ไม่มี endpoint ของ Mango อยู่ในนั้น ข้ามไปเพื่อไม่ให้กินโควตาการสแกน */
export const VENDOR_SCRIPT_PATTERNS = [
  /jquery/i, /\bvue(\.min)?\.js/i, /lodash/i, /moment/i, /axios/i, /bootstrap/i, /toastr/i,
  /decimal/i, /datetimepicker/i, /datepicker/i, /json-viewer/i, /jslinq/i, /jquery-confirm/i,
  /popper/i, /chart(\.min)?\.js/i, /select2/i, /sweetalert/i, /polyfill/i, /babel/i, /core-js/i,
];

export const isVendorScript = (src) => VENDOR_SCRIPT_PATTERNS.some((re) => re.test(String(src)));

/**
 * path ของไฟล์ .js ที่หน้านั้นโหลด (ไว้ตามไปสแกนต่อ) — ข้าม CDN ภายนอก
 * เรียงไฟล์ของแอปเองขึ้นก่อนไลบรารี และดันไฟล์ที่ชื่อเกี่ยวข้องกับหน้านั้นขึ้นบนสุด
 * @param {string} html
 * @param {string} page path ของหน้า ใช้หาไฟล์ที่ชื่อใกล้เคียงกัน
 */
export function extractScriptSrcs(html, page = "") {
  const out = [];
  for (const m of String(html || "").matchAll(/<script[^>]+src\s*=\s*["']([^"']+)["']/gi)) {
    const src = m[1].trim();
    if (/^(https?:)?\/\//i.test(src) && !/mangoanywhere/i.test(src)) continue;
    if (!/\.js(\?|$)/i.test(src)) continue;
    out.push(src);
  }
  const words = String(page).split(/[^A-Za-z0-9]+/).filter((w) => w.length >= 4).map((w) => w.toLowerCase());
  const rank = (src) => {
    const low = src.toLowerCase();
    if (words.some((w) => low.includes(w))) return 0;   // ไฟล์ของหน้านี้เอง
    if (!isVendorScript(src)) return 1;                 // ไฟล์ของแอป
    return 2;                                           // ไลบรารี
  };
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b));
}

/**
 * หาข้อมูลที่ฝังมากับหน้าเว็บโดยตรง — หน้า Mango หลายหน้าส่งข้อมูลมาในรูป
 * name: JSON.parse(`[...]`) หรือ var name = [{...}] แทนที่จะยิง AJAX
 * คืนรายการ { name, rows, columns, data } เรียงจากชุดที่มีแถวมากสุด
 */
export function extractEmbeddedJson(html) {
  const text = String(html || "");
  const out = [];
  const seen = new Set();
  const push = (name, raw) => {
    const trimmed = String(raw || "").trim();
    if (trimmed.length < 2 || trimmed.length > 8_000_000) return;
    if (!/^[[{]/.test(trimmed)) return;
    if (seen.has(trimmed)) return;
    seen.add(trimmed);
    let parsed;
    try { parsed = JSON.parse(trimmed); } catch { return; }
    const arr = Array.isArray(parsed) ? parsed : null;
    if (!arr || !arr.length) return;
    const columns = [...new Set(arr.slice(0, 50).flatMap((r) => (r && typeof r === "object" ? Object.keys(r) : [])))];
    if (!columns.length) return;
    out.push({ name, rows: arr.length, columns, data: arr });
  };

  for (const m of text.matchAll(/([\w$]+)\s*:\s*JSON\.parse\(\s*`([\s\S]*?)`\s*\)/g)) push(m[1], m[2]);
  for (const m of text.matchAll(/([\w$]+)\s*=\s*JSON\.parse\(\s*`([\s\S]*?)`\s*\)/g)) push(m[1], m[2]);
  for (const m of text.matchAll(/([\w$]+)\s*[:=]\s*(\[\s*\{[\s\S]{20,}?\}\s*\])\s*[,;\n]/g)) push(m[1], m[2]);

  return out.sort((a, b) => b.rows - a.rows);
}

/** หน้า login เป็นแบบ Vue ที่ยิง authentication/login_do (ไม่ใช่ฟอร์ม ASP.NET) หรือไม่ */
export const usesLoginDo = (html) => /login_do/i.test(String(html));


/** CSV ง่ายๆ (คั่นด้วย , และครอบด้วย " เมื่อจำเป็น) */
export function toCsv(rows) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  const esc = (v) => { const s = v === null || v === undefined ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

const tally = (values, limit = 12) => {
  const c = new Map();
  for (const v of values) { const k = String(v ?? "").trim() || "(ว่าง)"; c.set(k, (c.get(k) || 0) + 1); }
  return Object.fromEntries([...c].sort((a, b) => b[1] - a[1]).slice(0, limit));
};
const numOf = (v) => { const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, "")); return isNaN(n) ? 0 : n; };

/**
 * เจาะข้อมูล unit master ของ Mango (ProjectData_ProjectModal):
 *   projrunno "0" = แถวโครงการ, แถวที่ room ว่างและ area_name เป็นอาคาร = แถวอาคาร, ที่เหลือ = ห้อง
 *   Building ← area_code/area_name, Floor ← เลขห้อง (101 → 1), สถานะ ← ธุรกรรมล่าสุดของยูนิต
 *   ราคา ← pricelist (จับคู่ pre_event) ซึ่งมีสองคอลัมน์ที่ใช้ — ผู้ดูแลระบบยืนยันความหมาย 17 พ.ย. 2026
 *       asking_price  = ราคาโควตาต่างชาติ (FQ)
 *       asking_price2 = ราคาโควตาไทย (TC และ TQ)
 *     (คอลัมน์ bottom_price = asking_price × 0.95 เป็นราคาต่ำสุดที่ขายได้ ไม่ใช่ราคาตั้งขาย — ไม่ใช้)
 * คืน { summary, rooms (แถวห้องที่ derive แล้ว), preview (รูปแบบนำเข้า Booking, ปิดบังชื่อลูกค้า) }
 */
export function analyzeUnits(datasets) {
  const units = datasets.units || [];
  const pricelist = datasets.pricelist || [];
  const tx = datasets.transaction || [];
  const empty = { summary: { totalRows: units.length, projectRows: 0, buildingRows: 0, roomRows: 0 }, rooms: [], preview: [] };
  if (!units.length) return empty;
  const projects = new Map();
  for (const u of units) if (String(u.projrunno ?? "") === "0" || (!String(u.room ?? "").trim() && /main/i.test(String(u.unit_style_name ?? "")))) projects.set(String(u.pre_event2), { code: String(u.pre_event2), name: String(u.pre_des ?? ""), refcode: String(u.refcode ?? ""), rooms: 0 });
  const isProject = (u) => projects.has(String(u.pre_event2)) && projects.get(String(u.pre_event2)).refcode === String(u.refcode ?? "") && String(u.projrunno ?? "") === "0";
  const isBuilding = (u) => !isProject(u) && (!String(u.room ?? "").trim() || String(u.room ?? "").trim().toUpperCase() === String(u.area_code ?? "").trim().toUpperCase());
  const priceBy = new Map();
  const thaiBy = new Map();
  for (const p of pricelist) {
    if (String(p.active ?? "Y").toUpperCase() === "N") continue;
    priceBy.set(String(p.pre_event), numOf(p.asking_price));
    // ไม่มีคอลัมน์นี้หรือเป็น 0 = ไม่รู้ราคา ไม่ใช่ราคา 0 บาท จึงไม่ใส่ลงแผนที่
    // thai_price = ค่าที่ overlayPriceSheet() เติมจากคอลัมน์ราคาไทยของใบราคา (asking_price2 หรือ bottom_price ตามโครงการ)
    const thai = numOf(p.thai_price) || numOf(p.asking_price2);
    if (thai > 0) thaiBy.set(String(p.pre_event), thai);
  }
  const txBy = new Map();
  for (const t of tx) {
    if (String(t.active ?? "Y").toUpperCase() === "N") continue;
    const k = String(t.pre_event); const prev = txBy.get(k);
    if (!prev || String(t.book_date ?? "") > String(prev.book_date ?? "")) txBy.set(k, t);
  }
  const buildings = new Map();
  const rooms = [];
  for (const u of units) {
    if (isProject(u)) continue;
    const projectCode = String(u.pre_event2);
    const proj = projects.get(projectCode);
    if (isBuilding(u)) { buildings.set(`${projectCode}::${u.area_code}`, { project: proj?.refcode || projectCode, area_code: String(u.area_code ?? ""), area_name: String(u.area_name ?? ""), rooms: 0 }); continue; }
    const room = String(u.room ?? "").trim();
    // ห้องรวม "215-216" → ใช้รหัสแรกหาชั้น (ไม่งั้นเลขติดกันจะกลายเป็นชั้น 2152)
    const first = room.split(/\s*[-\/]\s*/)[0];
    const digits = first.replace(/[^0-9]/g, "");
    const floor = digits.length >= 3 ? parseInt(digits.slice(0, -2), 10) : "";
    const t = txBy.get(String(u.pre_event));
    const status = t ? proposeBookingStatus(t) : "Available";
    const row = {
      project: proj?.name || projectCode, projectCode, refcode: String(u.refcode ?? ""), building: String(u.area_code ?? ""), buildingName: String(u.area_name ?? ""),
      room, floor, type: String(u.unit_style_name ?? ""), unitType: String(u.unit_type_name ?? ""), size: "", pre_event: String(u.pre_event),
      price: priceBy.get(String(u.pre_event)) ?? "", askingPrice2: thaiBy.get(String(u.pre_event)) ?? "", status, activeSale: String(u.active_sale ?? ""),
      customer: t ? String(t.customer_name ?? "") : "", sale: t ? String(t.salename ?? "") : "", bookingId: t ? String(t.book_number ?? t.docno ?? "") : "", bookingDate: t ? String(t.book_date ?? "").slice(0, 10) : "",
      netAmount: t ? numOf(t.netamount) : "",
    };
    rooms.push(row);
    if (proj) proj.rooms++;
    const b = buildings.get(`${projectCode}::${u.area_code}`); if (b) b.rooms++;
  }
  // นับอาคารจากแถวห้องจริง (บางอาคารไม่มีแถวประกาศของตัวเองใน unit master)
  const buildingTally = new Map();
  for (const r of rooms) {
    // refcode ของแถวห้องไม่ซ้ำกัน (เป็นรหัสรายยูนิต) จึงต้องจัดกลุ่มด้วยรหัสโครงการ + รหัสอาคาร
    const key = `${r.projectCode}::${r.building}`;
    const b = buildingTally.get(key) || { project: r.projectCode, area_code: r.building, area_name: r.buildingName, rooms: 0 };
    b.rooms++;
    buildingTally.set(key, b);
  }
  const summary = {
    totalRows: units.length, projectRows: projects.size, buildingRows: buildingTally.size, roomRows: rooms.length,
    projects: [...projects.values()], buildings: [...buildingTally.values()],
    roomPatternsByProject: Object.fromEntries([...projects.values()].map((p) => [p.refcode || p.code, tally(rooms.filter((r) => r.projectCode === p.code).map((r) => r.room.replace(/[0-9]/g, "9").replace(/[A-Za-z]/g, "A")), 6)])),
    unitTypes: tally(rooms.map((r) => r.unitType)), unitStyles: tally(rooms.map((r) => r.type)),
    roomPatterns: tally(rooms.map((r) => r.room.replace(/[0-9]/g, "9").replace(/[A-Za-z]/g, "A"))),
    roomsWithPrice: rooms.filter((r) => r.price !== "" && r.price > 0).length,
    roomsWithAskingPrice2: rooms.filter((r) => r.askingPrice2 !== "" && r.askingPrice2 > 0).length,
    roomsWithTransaction: rooms.filter((r) => r.bookingId).length,
    statusCounts: tally(rooms.map((r) => r.status)),
    activeSale: tally(rooms.map((r) => r.activeSale)),
  };
  const preview = rooms.map((r) => ({
    Project: r.project, Building: r.building, Floor: r.floor, Room: r.room, Type: r.type, "Unit Type": r.unitType, Price: r.price, "Asking Price 2": r.askingPrice2, Status: r.status,
    Customer: mask(r.customer, "customer_name"), Sale: r.sale, "Booking ID": r.bookingId, "Booking Date": r.bookingDate, "Net Amount": r.netAmount, "Active Sale": r.activeSale, "Mango pre_event": r.pre_event,
  }));
  return { summary, rooms, preview };
}

/* ------------------------------------------------------------------ */
/* Mango → Booking mapping                                             */
/* ------------------------------------------------------------------ */

/** ชื่อโครงการใน Mango → ชื่อที่ใช้ใน Booking (เทียบแบบไม่สนตัวพิมพ์/ช่องว่างท้าย) */
export const MANGO_PROJECT_MAP = {
  "olympus city garden": "OLYMPUS",
  "love it wongamat beach pattaya - d": "Project LOVEIT",
  "lumina luxury pool villa": "Project LUMINA",
  // อยู่คนละบริษัทใน Mango — ต้องล็อกอินด้วย MANGO_MAINCODE=MG3
  // (บริษัท มาริน่า โกลเด้น เบย์ วิคทอเรีย จำกัด) ไม่งั้นไม่เห็นโครงการนี้เลย
  //
  // Mango เรียกโครงการสั้น ๆ ว่า "Marina Golden Bay" — คำว่า Victoria อยู่ที่ชื่อบริษัท
  // ไม่ใช่ชื่อโครงการ ส่วนฝั่ง Booking ใช้ชื่อเต็มว่า MARINA GOLDEN BAY VICTORIA
  //
  // ข้อจำกัดที่ต้องรู้: ตารางนี้เทียบด้วย "ชื่อโครงการ" อย่างเดียว ไม่ได้ดูว่าล็อกอิน
  // บริษัทไหนอยู่ ถ้าวันหนึ่งเอา MG5 (เอลย่า) หรือ MG6 (เจนีวา) เข้าระบบด้วย แล้ว
  // โครงการของบริษัทนั้นก็ชื่อ "Marina Golden Bay" เหมือนกัน ตารางนี้จะแยกไม่ออก
  // และจะตีว่าเป็นวิคทอเรียทั้งหมด — ถึงตอนนั้นต้องทำกุญแจเป็น maincode + ชื่อ
  "marina golden bay": "MARINA GOLDEN BAY VICTORIA",
  "marina golden bay victoria": "MARINA GOLDEN BAY VICTORIA",
  // อยู่บริษัท MG2 (ซัน ไลท์ 9) — ต้องล็อกอินด้วย MANGO_MAINCODE=MG2
  //
  // Mango ต่อท้ายชื่อโครงการด้วยชื่อตึกหนึ่งตึก ("-Diamond") แต่โครงการเดียวนี้
  // ครอบคลุมทุกตึก เหมือนที่ LOVEIT ชื่อ "... - D" แล้วมีครบทั้ง A/B/C/D
  // ฝั่ง Booking เก็บชื่อโครงการสั้นๆ ว่า "HARMONIA" (normalizeImportRow ใน server/lib/rooms.ts)
  "harmonia city garden pattaya -diamond": "HARMONIA",
  "harmonia city garden pattaya - diamond": "HARMONIA",
  "harmonia city garden pattaya": "HARMONIA",
  "harmonia city garden": "HARMONIA",
};

/** ชื่ออาคารใน Mango → ชื่อที่ใช้ใน Booking (วิลล่า Lumina รวมเป็นอาคารเดียว) */
export const MANGO_BUILDING_MAP = {
  BARCELONA: "BARCELON",
  BLISSLOVE: "LUMINA",
  COSMICA: "LUMINA",
  AUPHORIA: "LUMINA",
  // Marina (MG3): Mango เรียกตึกว่า VICTORIA ส่วน Booking เก็บเป็น MGB
  // เลขห้องตรงกันทุกห้อง ต่างแค่ชื่อตึก ซึ่งอยู่ในกุญแจจับคู่ ก่อนหน้านี้จึง
  // จับคู่ได้ 18 ห้องจาก ~700 และรายงานออกมาเหมือนข้อมูลสองฝั่งไม่เกี่ยวกันเลย
  VICTORIA: "MGB",
};

/** แบบห้องภาษาไทยของ Mango → ชื่อประเภทที่ Booking ใช้ */
export const MANGO_TYPE_MAP = {
  "1 ห้องนอน": "1 Bedroom",
  "1 สตูดิโอ": "Studio",
  "2 ห้องนอน": "2 Bedroom",
  "3 ห้องนอน": "3 Bedroom",
  Lobby: "Lobby",
  "Type1 (Auphoria Villa)": "Auphoria Villa",
  "Type2 (Bliss Love Villa)": "Bliss Love Villa",
  "Type3 (Cosmica Villa)": "Cosmica Villa",
};

const mapName = (map, value, key = String(value ?? "").trim()) => map[key] ?? map[key.toLowerCase()] ?? map[key.toUpperCase()] ?? key;

/**
 * ชื่อโครงการฝั่ง Booking ของชื่อดิบที่ Mango ส่งมา
 *
 * ชื่อที่ไม่มีในตารางแปลคืน**ชื่อเดิม** ไม่ใช่ชื่อที่ถูกแปลงเป็นตัวพิมพ์เล็ก — เดิมคืนตัวพิมพ์เล็ก
 * เพราะใช้คีย์ค้นเป็นค่าสำรอง ทำให้โครงการที่ยังไม่ได้ใส่ในตาราง (เช่น Marina) ออกมาเป็น
 * "marina golden bay victoria" แล้วตัวกรองที่เทียบตรงตัวก็หาไม่เจอสักแถว แต่ไม่มีอะไรฟ้อง
 */
export const bookingProjectOf = (raw) => {
  const name = String(raw ?? "").trim();
  return MANGO_PROJECT_MAP[name] ?? MANGO_PROJECT_MAP[name.toLowerCase()] ?? MANGO_PROJECT_MAP[name.toUpperCase()] ?? MANGO_PROJECT_MAP[projectKey(name)] ?? name;
};

/**
 * เทียบชื่อโครงการแบบไม่สนตัวพิมพ์ ช่องว่างซ้ำ และอักขระที่มองไม่เห็น
 *
 * ชื่อที่คัดลอกมาจากหน้าเว็บมักมีช่องว่างไม่ตัดบรรทัด (U+00A0) หรืออักขระความกว้างศูนย์
 * (U+200B–U+200D, U+FEFF) ติดมาด้วย ซึ่งมองด้วยตาไม่เห็นเลย แล้วชื่อสองชื่อที่ดู
 * เหมือนกันทุกตัวอักษรก็ไม่เท่ากัน — เทียบแล้วไม่ตรงโดยไม่มีใครบอกได้ว่าทำไม
 */
const projectKey = (v) =>
  String(v ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
export const sameProjectName = (a, b) => projectKey(a) === projectKey(b);

/**
 * รหัสโครงการใน Mango ที่ตรงกับรายชื่อโครงการฝั่ง Booking
 *
 * เดิมผู้เรียกเอารหัสของ **ทุก** โครงการไปดึงผัง แล้วรวมเป็นก้อนเดียว ทั้งที่ขอมาโครงการเดียว
 * ผลคือสองอย่าง: ยอดนับสถานะที่พิมพ์ออกมาเป็นของทั้ง Mango ไม่ใช่โครงการที่ถาม
 * และดัชนีสำรองที่ใช้รหัสห้องล้วน ๆ ("ใครมาก่อนได้ก่อน") ทำให้ห้องรหัสซ้ำข้ามโครงการ
 * หยิบสถานะของอีกโครงการมาใส่ได้
 *
 * @param {Array} studyRooms  study.rooms จาก analyzeUnits ({ project, projectCode })
 * @param {string[]|null} onlyProjects ชื่อโครงการฝั่ง Booking · null = ทุกโครงการ
 * @returns {{ codes: string[], matched: string[], unknown: string[], available: string[] }}
 *          unknown = ชื่อที่ขอมาแต่ไม่มีใน Mango · available = ชื่อโครงการที่ Mango มีจริง
 */
export function projectCodesFor(studyRooms, onlyProjects = null) {
  const list = Array.isArray(studyRooms) ? studyRooms : [];
  const byName = new Map();
  for (const r of list) {
    const code = String(r?.projectCode ?? "").trim();
    if (!code) continue;
    const name = bookingProjectOf(r?.project);
    if (!byName.has(name)) byName.set(name, new Set());
    byName.get(name).add(code);
  }
  const available = [...byName.keys()].sort();
  if (!onlyProjects?.length) return { codes: [...new Set(list.map((r) => String(r?.projectCode ?? "").trim()).filter(Boolean))], matched: available, unknown: [], available };

  const codes = new Set();
  const matched = [];
  const unknown = [];
  for (const want of onlyProjects) {
    const hit = available.find((name) => sameProjectName(name, want));
    if (!hit) { unknown.push(want); continue; }
    matched.push(hit);
    for (const c of byName.get(hit)) codes.add(c);
  }
  return { codes: [...codes], matched, unknown, available };
}

/**
 * รหัสห้องแบบ Booking: คอนโดใช้เลขห้องตามเดิม (ระบบนำเข้าจะเติมรหัสตึกให้เองเมื่อเลขซ้ำข้ามตึก)
 * วิลล่า Lumina "PLOT 7" → "L7"
 */
export function mangoRoomCode(project, room) {
  const r = String(room ?? "").trim();
  const m = r.match(/^PLOT\s*(\d+)$/i);
  if (m) return `L${m[1]}`;
  return r;
}

/**
 * แปลงแถวจาก analyzeUnits().preview (หรือไฟล์ CSV ที่ probe สร้าง) เป็นแถวนำเข้าของ Booking
 * @param opts.includeCustomer ใส่ชื่อลูกค้า/เซลส์/เลขจองด้วยหรือไม่ (ค่าเริ่มต้น: ไม่ใส่ — ไฟล์จาก probe ปิดบังชื่อไว้)
 * @param opts.onlyProjects จำกัดเฉพาะโครงการ (ชื่อฝั่ง Booking)
 */
export function mangoRowsToBooking(previewRows, opts = {}) {
  const { includeCustomer = false, onlyProjects = null } = opts;
  const out = [];
  const skipped = { unmappedProject: 0, noRoom: 0, otherProject: 0 };
  for (const r of previewRows) {
    const rawProject = String(r.Project ?? r.project ?? "").trim();
    const project = bookingProjectOf(rawProject);
    if (project === rawProject && !Object.values(MANGO_PROJECT_MAP).includes(project)) skipped.unmappedProject++;
    if (onlyProjects?.length && !onlyProjects.some((p) => sameProjectName(p, project))) { skipped.otherProject++; continue; }
    const room = mangoRoomCode(project, r.Room ?? r.room);
    if (!room) { skipped.noRoom++; continue; }
    const building = mapName(MANGO_BUILDING_MAP, r.Building ?? r.building, String(r.Building ?? r.building ?? "").trim().toUpperCase());
    const row = {
      Project: project,
      Building: building,
      Floor: String(r.Floor ?? r.floor ?? ""),
      Room: room,
      Type: mapName(MANGO_TYPE_MAP, r.Type ?? r.type),
      Price: r.Price ?? r.price ?? "",
      // ราคาโควตาไทย (TC/TQ) — ส่วน Price ข้างบนคือ asking_price = ราคาโควตาต่างชาติ (FQ)
      ThaiPrice: r["Asking Price 2"] ?? r.ThaiPrice ?? r.askingPrice2 ?? "",
      Status: r.Status ?? r.status ?? "",
    };
    if (includeCustomer) {
      row.Customer = r.Customer ?? r.customer ?? "";
      row.Sale = r.Sale ?? r.sale ?? "";
      row["Booking ID"] = r["Booking ID"] ?? r.bookingId ?? "";
    }
    out.push(row);
  }
  return { rows: out, skipped };
}
