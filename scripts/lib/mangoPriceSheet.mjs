/**
 * ใบราคาที่ export จากหน้า Project Unit Price ของ Mango (.xlsx) → เติมคอลัมน์ราคาที่ API ไม่ส่งมา
 *
 * ที่มา (17 พ.ย. 2026): กติการาคาคือ asking_price2 → TC/TQ · asking_price → FQ
 * แต่ชุดข้อมูล `pricelist` ของ re/reportx/All_Transaction_Data ที่ตัวซิงก์ดึงสด มีแค่
 *   pre_event, pre_event2, asking_price, revise, active
 * ไม่มี asking_price2 เลย (ตรวจกับ MG1 แล้ว 0 จาก 1,838 แถว) ราคาโควตาไทยจึงมีอยู่ที่เดียวคือไฟล์ export
 *
 * ไฟล์ export: แถวหัวตารางหนึ่งแถวเป็น "ชื่อคอลัมน์ของ Mango" (pre_event, asking_price, asking_price2 …)
 * อยู่ใต้แถวชื่อภาษาไทย/อังกฤษ — หาแถวนั้นจากเนื้อหา ไม่ผูกกับเลขแถว
 *
 * หลักที่ใช้
 *   - asking_price2 เอาจากไฟล์ (ไม่มีแหล่งอื่น)
 *   - asking_price ยังเอาจาก Mango สด — ไฟล์เป็นภาพ ณ วันที่ export ถ้าไม่ตรงกับของสดแปลว่าไฟล์เก่า
 *     จึงรายงานห้องที่ไม่ตรง ไม่เอาค่าจากไฟล์ไปทับ
 *   - จับคู่ด้วย pre_event2 + pre_event (รหัสโครงการ + รหัสยูนิต) ไม่ใช้เลขห้อง
 */

/**
 * คอลัมน์ของใบราคาที่ใช้เป็น "ราคาโควตาไทย" (TC/TQ) — ต่างกันตามโครงการ ผู้ดูแลระบบเป็นคนยืนยัน
 *   asking_price2  LOVEIT (17 พ.ย. 2026) · ค่าเริ่มต้น
 *   bottom_price   Marina Golden Bay (1 ธ.ค. 2026) — ใบราคา Marina ไม่มี asking_price2 เลย (0 จาก 683 ห้อง)
 * ราคาโควตาต่างชาติ (FQ) คือ asking_price เหมือนกันทั้งสองโครงการ
 */
export const THAI_PRICE_COLUMNS = ["asking_price2", "bottom_price"];
export const DEFAULT_THAI_PRICE_COLUMN = "asking_price2";

const txt = (v) => String(v ?? "").trim();
const num = (v) => { const n = parseFloat(txt(v).replace(/[^0-9.-]/g, "")); return Number.isFinite(n) ? n : 0; };
const keyOf = (r) => `${txt(r.pre_event2)}|${txt(r.pre_event)}`;

/**
 * แถวดิบของแผ่นงาน (array ของ array) → รายการ {pre_event, pre_event2, room, area, asking_price, thai_price}
 * @param {{thaiColumn?: string}} opts คอลัมน์ที่เป็นราคาโควตาไทย (ดู THAI_PRICE_COLUMNS)
 * @throws ถ้าหาแถวหัวตารางไม่เจอ หรือไม่มีคอลัมน์ราคาไทยที่ขอ — ไฟล์ผิดชนิด ไม่ควรเดินต่อเงียบๆ
 */
export function priceSheetRecords(rows, opts = {}) {
  const thaiColumn = txt(opts.thaiColumn || DEFAULT_THAI_PRICE_COLUMN).toLowerCase();
  if (!THAI_PRICE_COLUMNS.includes(thaiColumn)) throw new Error(`คอลัมน์ราคาไทย "${thaiColumn}" ไม่รองรับ — ใช้ได้: ${THAI_PRICE_COLUMNS.join(", ")}`);
  const list = rows ?? [];
  const headerAt = list.slice(0, 20).findIndex((r) => {
    const cells = (r ?? []).map((c) => txt(c).toLowerCase());
    return cells.includes("pre_event") && cells.includes("asking_price");
  });
  if (headerAt < 0) throw new Error("ไม่พบแถวหัวตารางของ Mango (ต้องมีคอลัมน์ pre_event และ asking_price) — ใช้ไฟล์ที่ export จากหน้า Project Unit Price");
  const header = list[headerAt].map((c) => txt(c).toLowerCase());
  const col = (name) => header.indexOf(name);
  if (col(thaiColumn) < 0) throw new Error(`ไฟล์ใบราคาไม่มีคอลัมน์ ${thaiColumn}`);
  const out = [];
  for (const r of list.slice(headerAt + 1)) {
    const get = (name) => (col(name) < 0 ? "" : txt((r ?? [])[col(name)]));
    if (!get("pre_event")) continue;
    out.push({
      pre_event: get("pre_event"), pre_event2: get("pre_event2"), room: get("room"), area: get("area"),
      asking_price: num(get("asking_price")), thai_price: num(get(thaiColumn)),
    });
  }
  return out;
}

/**
 * เติมราคาโควตาไทย (`thai_price`) จากใบราคาลงในชุด pricelist ที่ดึงสด
 * @returns {{pricelist: Array, stats: {sheetRows: number, withThaiPrice: number, applied: number, added: number, notInLive: number, askingMismatch: Array}}}
 */
export function overlayPriceSheet(pricelist, records) {
  const sheet = new Map();
  for (const r of records ?? []) if (txt(r.pre_event)) sheet.set(keyOf(r), r);
  const seen = new Set();
  const askingMismatch = [];
  let applied = 0;
  const merged = (pricelist ?? []).map((p) => {
    const rec = sheet.get(keyOf(p));
    if (!rec) return p;
    const inactive = txt(p.active ?? "Y").toUpperCase() === "N";
    if (!inactive && !seen.has(keyOf(p))) {
      seen.add(keyOf(p));
      const live = num(p.asking_price);
      if (rec.asking_price > 0 && live > 0 && Math.abs(Math.round(live) - Math.round(rec.asking_price)) >= 1) {
        askingMismatch.push({ pre_event: txt(p.pre_event), area: rec.area, room: rec.room, live, sheet: rec.asking_price });
      }
      if (rec.thai_price > 0) applied++;
    }
    return rec.thai_price > 0 ? { ...p, thai_price: rec.thai_price } : p;
  });
  // ยูนิตที่ใบราคามีราคา แต่ชุดข้อมูลสดไม่มีแถวราคา (ที่ยังใช้งาน) เลย → เพิ่มแถวจากใบราคา ไม่งั้นห้องนั้นไม่มีราคาให้เทียบ
  let added = 0;
  for (const [k, rec] of sheet) {
    if (seen.has(k) || !(rec.asking_price > 0 || rec.thai_price > 0)) continue;
    merged.push({ pre_event: rec.pre_event, pre_event2: rec.pre_event2, asking_price: rec.asking_price, ...(rec.thai_price > 0 ? { thai_price: rec.thai_price } : {}), active: "Y" });
    added++;
  }
  return {
    pricelist: merged,
    stats: { sheetRows: sheet.size, withThaiPrice: [...sheet.values()].filter((r) => r.thai_price > 0).length, applied, added, askingMismatch },
  };
}
