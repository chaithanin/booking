/**
 * ใบราคา LOVEIT (.xlsx: Building · Unit · SQM-Updated · Type of Unit · Unit Location · TQ Price +3% · FQ Price +3%)
 * → แผนแก้ราคา TQ / FQ และขนาดห้องของ Booking
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ (ไม่ยิง network) — ตัว CLI อยู่ที่ scripts/apply-price-list.mjs
 *
 * กติกา (ตกลงกับผู้ดูแลระบบ 18 ธ.ค. 2026)
 *   - TQ → PriceTQ · FQ → PriceFQ · SQM-Updated → Size ไม่แตะ TC / ราคาหลัก / Type / Location
 *   - ราคาเขียนเฉพาะห้องที่ยัง Available (ห้องขาย/จองแล้วคงราคาเดิม เหมือนซิงก์ Mango) — ขนาดเขียนได้ทุกห้อง
 *   - แถวที่ไม่มีราคา (ห้องที่ขายแล้วในใบราคา) ไม่ถูกตีเป็น 0 — ข้ามราคา แต่ยังใช้ขนาดได้
 *   - แถวรหัสห้องรวม ("819-820") ไม่เดาว่าตรงห้องไหน — ข้ามและรายงาน
 *   - เปลี่ยนมากผิดปกติ (ราคา > ±25% · ขนาด > ±20%) ไม่ถูกเขียนเว้นแต่สั่งรับเอง
 */

const txt = (v) => String(v ?? "").trim();
const num = (v) => { const n = parseFloat(txt(v).replace(/[^0-9.-]/g, "")); return Number.isFinite(n) ? n : 0; };
/** เลขห้องเทียบกันแบบไม่สนตัวพิมพ์ ช่องว่าง ขีด */
const squash = (v) => txt(v).toUpperCase().replace(/[\s\-_.]/g, "");

export const LARGE_PRICE_CHANGE = 0.25;
export const LARGE_SIZE_CHANGE = 0.2;

/**
 * แถวดิบของแผ่นงาน → รายการ {line, building, unit, sqm, type, location, tq, fq}
 * หาแถวหัวตารางจากเนื้อหา (ต้องมีคอลัมน์ Unit และ TQ Price) ไม่ผูกกับเลขแถว
 * @throws ถ้าหาหัวตารางไม่เจอ — ไฟล์ผิดชนิดไม่ควรเดินต่อเงียบๆ
 */
export function parsePriceList(rows) {
  const list = rows ?? [];
  const headerAt = list.slice(0, 30).findIndex((r) => {
    const cells = (r ?? []).map((c) => txt(c).toLowerCase());
    return cells.includes("unit") && cells.some((c) => c.startsWith("tq price")) && cells.some((c) => c.startsWith("fq price"));
  });
  if (headerAt < 0) throw new Error("ไม่พบแถวหัวตาราง (ต้องมีคอลัมน์ Unit, TQ Price, FQ Price) — ใช้ไฟล์ใบราคา LOVEIT");
  const header = list[headerAt].map((c) => txt(c).toLowerCase());
  const col = (re) => header.findIndex((c) => re.test(c));
  const C = {
    building: col(/^building$/), unit: col(/^unit$/), sqm: col(/^sqm/), type: col(/^type of unit/),
    location: col(/^unit location/), tq: col(/^tq price/), fq: col(/^fq price/),
  };
  for (const k of ["building", "unit", "tq", "fq"]) if (C[k] < 0) throw new Error(`ไฟล์ไม่มีคอลัมน์ ${k}`);

  const records = [];
  const skipped = [];
  list.slice(headerAt + 1).forEach((r, i) => {
    const line = headerAt + 2 + i;
    const row = r ?? [];
    if (!row.some((c) => txt(c))) return;
    const building = txt(row[C.building]).toUpperCase();
    const unitRaw = txt(row[C.unit]);
    const type = C.type < 0 ? "" : txt(row[C.type]);
    const base = { line, building, unit: unitRaw };
    if (!/^[A-D]$/.test(building)) { skipped.push({ ...base, reason: "ไม่มีตึก/ตึกไม่ถูกต้อง" }); return; }
    if (!unitRaw) { skipped.push({ ...base, reason: "ไม่มีเลขห้อง" }); return; }
    if (!/^\d+$/.test(unitRaw)) { skipped.push({ ...base, reason: "รหัสห้องรวม/ไม่ใช่ตัวเลขล้วน — ไม่เดาว่าตรงห้องไหน", tq: num(row[C.tq]), fq: num(row[C.fq]) }); return; }
    if (/^lobby$/i.test(type)) return; // ล็อบบี้ ไม่ใช่ห้องขาย
    records.push({
      line, building, unit: unitRaw, type, location: C.location < 0 ? "" : txt(row[C.location]),
      sqm: C.sqm < 0 ? 0 : num(row[C.sqm]), tq: Math.round(num(row[C.tq])), fq: Math.round(num(row[C.fq])),
    });
  });
  return { records, skipped };
}

const rel = (from, to) => (from > 0 ? Math.abs(to - from) / from : Infinity);

/**
 * @param records  ผลของ parsePriceList().records
 * @param rooms    ห้องของโครงการจาก Booking (ClientRoom: id, Room, Building, Status, Size, SizeValue, Price, PriceTC, PriceTQ, PriceFQ)
 * @param opts     { priceScope: "available" | "all" (ค่าเริ่มต้น available), sizeScope: "all" | "available" (ค่าเริ่มต้น all) }
 */
export function planPriceList(records, rooms, opts = {}) {
  const priceScope = opts.priceScope === "all" ? "all" : "available";
  const sizeScope = opts.sizeScope === "available" ? "available" : "all";

  const byCode = new Map();
  for (const r of rooms ?? []) {
    const b = squash(r.Building);
    const code = squash(r.Room);
    const keys = new Set([`${b}::${code}`]);
    if (b && code.startsWith(b)) keys.add(`${b}::${code.slice(b.length)}`);
    for (const k of keys) { if (!byCode.has(k)) byCode.set(k, []); byCode.get(k).push(r); }
  }

  const updates = [];
  const unchanged = [];
  const skippedStatus = [];
  const missingInBooking = [];
  const ambiguous = [];
  const noPrice = [];
  const badPrice = [];
  const matchedIds = new Set();

  for (const rec of records) {
    const hits = [...new Set(byCode.get(`${rec.building}::${rec.unit}`) ?? [])];
    if (!hits.length) { missingInBooking.push(rec); continue; }
    if (hits.length > 1) { ambiguous.push({ ...rec, rooms: hits.map((h) => h.Room) }); continue; }
    const room = hits[0];
    matchedIds.add(room.id);
    const available = squash(room.Status) === "AVAILABLE";

    const hasPrice = rec.tq > 0 && rec.fq > 0;
    if (!hasPrice) noPrice.push({ ...rec, room: room.Room, status: room.Status });
    else if (rec.fq < rec.tq) { badPrice.push({ ...rec, room: room.Room, reason: "FQ ต่ำกว่า TQ" }); }

    const changes = {};
    const wouldChange = {};
    const priceOk = hasPrice && rec.fq >= rec.tq;
    if (priceOk) {
      for (const [key, to] of [["PriceTQ", rec.tq], ["PriceFQ", rec.fq]]) {
        const from = Math.round(Number(room[key]) || 0);
        if (from === to) continue;
        (priceScope === "all" || available ? changes : wouldChange)[key] = { from, to };
      }
    }
    if (rec.sqm > 0 && (sizeScope === "all" || available)) {
      const from = Number(room.SizeValue) || Number(String(room.Size ?? "").replace(/[^0-9.]/g, "")) || 0;
      if (Math.abs(from - rec.sqm) >= 0.005) changes.Size = { from, to: rec.sqm };
    }

    if (Object.keys(wouldChange).length) {
      skippedStatus.push({ room: room.Room, building: room.Building, status: room.Status, wouldChange });
    }
    if (!Object.keys(changes).length) { unchanged.push(room.Room); continue; }

    const large = [];
    for (const k of ["PriceTQ", "PriceFQ"]) if (changes[k] && rel(changes[k].from, changes[k].to) > LARGE_PRICE_CHANGE) large.push(k);
    if (changes.Size && rel(changes.Size.from, changes.Size.to) > LARGE_SIZE_CHANGE) large.push("Size");
    updates.push({ room, rec, changes, large, available });
  }

  const notInSheet = (rooms ?? [])
    .filter((r) => !matchedIds.has(r.id) && /^[A-D]$/.test(squash(r.Building)) && recordsBuildings(records).has(squash(r.Building)))
    .map((r) => ({ room: r.Room, building: r.Building, status: r.Status }));

  return { updates, unchanged, skippedStatus, missingInBooking, ambiguous, noPrice, badPrice, notInSheet, priceScope, sizeScope };
}

const recordsBuildings = (records) => new Set(records.map((r) => r.building));

/**
 * ตัวที่ส่งไป PUT /api/admin/rooms/:id
 * เซิร์ฟเวอร์เมื่อได้ราคาโควตาตัวใดตัวหนึ่ง จะคำนวณ "ราคาหลัก" และ TC ใหม่ด้วย
 * (server/lib/rooms.ts providedFields/normalizeImportRow) จึงต้องส่งค่าเดิมของ Price และ PriceTC กลับไปด้วย
 * ไม่งั้นราคาหลักและ TC จะถูกทับด้วยราคา FQ/TQ
 */
export function putBody(update) {
  const { room, changes } = update;
  const body = {};
  if (changes.PriceTQ || changes.PriceFQ) {
    body.Price = room.Price;
    body.PriceTC = room.PriceTC;
    body.PriceTQ = changes.PriceTQ ? changes.PriceTQ.to : room.PriceTQ;
    body.PriceFQ = changes.PriceFQ ? changes.PriceFQ.to : room.PriceFQ;
  }
  if (changes.Size) body.Size = String(changes.Size.to);
  return body;
}
