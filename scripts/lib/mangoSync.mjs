/**
 * วางแผนการซิงก์ห้องจาก Mango → Booking (ฟังก์ชันบริสุทธิ์ ไม่ยิง network — เขียนเทสได้)
 *
 * กติกาที่ตกลงไว้: **Mango เป็นต้นทางความจริง (Mango ชนะเสมอ)**
 *   - อัปเดตเฉพาะ ราคา / สถานะ / ประเภท-ชั้น-อาคาร เท่านั้น ไม่แตะข้อมูลลูกค้า เบอร์โทร เอเจนซี่ โควตา ขนาด วิว รูป
 *   - ห้องที่ Mango มีแต่ Booking ไม่มี → รายงานอย่างเดียว ไม่สร้างใหม่ (ใช้โหมด import "update")
 *   - ห้องที่ Booking กำลังจองอยู่แล้ว Mango บอกต่าง → ยังอัปเดตตาม Mango แต่บันทึกไว้ในรายงานทุกครั้ง
 */

/** สถานะที่ถือว่า "มีการจองอยู่" ใน Booking (ถูกทับแล้วต้องรายงาน) */
export const ACTIVE_STATUSES = ["Pending", "Waiting Payment", "Reserved", "Booked"];

/** ฟิลด์ที่ซิงก์ได้ (เลือกผ่าน env FIELDS) */
export const SYNCABLE_FIELDS = ["price", "status", "layout"];

/**
 * Mango มีราคาเดียว (pricelist.asking_price) แต่ Booking แยกราคาตามโควตา TC / FQ / TQ
 * (เช่น LOVEIT ตั้ง FQ สูงกว่า TC 8%) โหมดนี้คุมว่าจะเขียนราคาลงคอลัมน์ไหน
 *   ratio (ค่าเริ่มต้น) คงสัดส่วนเดิมของแต่ละโควตาไว้ (FQ ใหม่ = ราคาใหม่ × FQ เดิม ÷ TC เดิม) ปัดเป็นจำนวนเต็มบาท
 *         — ห้องที่ทุกโควตาเท่ากันอยู่แล้วก็ยังเท่ากัน จึงปลอดภัยกับทุกโครงการ
 *   tc    เขียนเฉพาะราคาหลักและ TC ไม่แตะ FQ/TQ เลย (FQ อาจกลายเป็นต่ำกว่า TC) และรายงานห้องที่สัดส่วนเพี้ยน
 *   all   เขียนราคาเดียวกันลงทุกโควตา (ส่วนต่างโควตาจะหายไป)
 */
export const PRICE_MODES = ["ratio", "tc", "all"];

/** รหัสห้องแบบเทียบได้: ตัดตัวอักษรนำหน้าและช่องว่างออก (A101 → 101, A215-216 → 215-216, L7 → 7) */
export const comparableCode = (room) =>
  String(room ?? "").trim().toUpperCase().replace(/\s+/g, "").replace(/^[A-Z]+/, "");

/** คีย์จับคู่ห้อง: โครงการ + อาคาร + รหัสห้องแบบเทียบได้ */
export const roomKey = (project, building, room) =>
  `${String(project ?? "").trim().toLowerCase()}::${String(building ?? "").trim().toUpperCase()}::${comparableCode(room)}`;

const numOf = (v) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return isNaN(n) ? null : n;
};
/** ราคาถือว่าเท่ากันเมื่อต่างกันไม่เกิน 1 บาท (Mango เก็บทศนิยม) */
const samePrice = (a, b) => {
  const x = numOf(a), y = numOf(b);
  if (x === null || y === null) return x === y;
  return Math.abs(x - y) < 1;
};
const sameText = (a, b) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/**
 * @param {Array} mangoRows   แถวจาก mangoRowsToBooking() (Project, Building, Floor, Room, Type, Price, Status)
 * @param {Array} bookingRooms ห้องจาก GET /api/rooms (Project, Building, Floor, Room, Type, Price/PriceTC, Status, Customer, BookingID)
 * @param {{fields?: string[]}} opts
 * @returns {{updates, conflicts, missingInBooking, unchanged, missingInMango, byProject}}
 */
export function planRoomSync(mangoRows, bookingRooms, opts = {}) {
  const fields = new Set(opts.fields?.length ? opts.fields : SYNCABLE_FIELDS);
  const priceMode = PRICE_MODES.includes(opts.priceMode) ? opts.priceMode : "ratio";
  const index = new Map();
  for (const r of bookingRooms) index.set(roomKey(r.Project, r.Building, r.Room), r);

  const updates = [];
  const conflicts = [];
  const missingInBooking = [];
  const staleCustomer = [];
  const quotaPriceDrift = [];
  const seen = new Set();
  let unchanged = 0;

  for (const m of mangoRows) {
    const key = roomKey(m.Project, m.Building, m.Room);
    const cur = index.get(key);
    if (!cur) { missingInBooking.push({ project: m.Project, building: m.Building, room: m.Room, type: m.Type, price: m.Price, status: m.Status }); continue; }
    seen.add(key);

    const changed = {};
    if (fields.has("price") && m.Price !== "" && m.Price !== null && m.Price !== undefined) {
      // ราคาใน Mango มีทศนิยม (2626816.5) — ปัดเป็นจำนวนเต็มบาทให้ตรงกับที่ Booking ใช้แสดงผล
      const target = numOf(m.Price);
      const rounded = target === null ? null : Math.round(target);
      if (rounded !== null && !samePrice(rounded, cur.PriceTC ?? cur.Price)) changed.price = { from: numOf(cur.PriceTC ?? cur.Price), to: rounded };
    }
    if (fields.has("status") && m.Status && !sameText(m.Status, cur.Status)) changed.status = { from: cur.Status, to: m.Status };
    if (fields.has("layout")) {
      if (m.Type && !sameText(m.Type, cur.Type)) changed.type = { from: cur.Type, to: m.Type };
      if (String(m.Floor ?? "") !== "" && !sameText(m.Floor, cur.Floor)) changed.floor = { from: cur.Floor, to: String(m.Floor) };
    }
    if (!Object.keys(changed).length) { unchanged++; continue; }

    // ซ่อนเฉพาะคอลัมน์ที่จะอัปเดตจริง — import จะแตะเฉพาะคอลัมน์ที่ส่งไป
    const row = { Project: cur.Project, Building: cur.Building, Room: cur.Room };
    if (changed.price) {
      const to = changed.price.to;
      const oldTC = numOf(cur.PriceTC ?? cur.Price);
      row.Price = to;
      row["Price TC"] = to;
      if (priceMode === "all") { row["Price FQ"] = to; row["Price TQ"] = to; }
      else if (priceMode === "ratio" && oldTC) {
        const scale = (v) => { const x = numOf(v); return x === null ? to : Math.round((x / oldTC) * to); };
        row["Price FQ"] = scale(cur.PriceFQ ?? cur.Price);
        row["Price TQ"] = scale(cur.PriceTQ ?? cur.Price);
      }
      // โหมด tc: ไม่เขียน FQ/TQ — ถ้าเดิมตั้งไว้ไม่เท่า TC ให้รายงานว่าสัดส่วนจะเพี้ยน
      if (priceMode === "tc") {
        const fq = numOf(cur.PriceFQ ?? cur.Price), tq = numOf(cur.PriceTQ ?? cur.Price);
        if (oldTC && ((fq !== null && Math.abs(fq - oldTC) >= 1) || (tq !== null && Math.abs(tq - oldTC) >= 1))) {
          quotaPriceDrift.push({
            project: cur.Project, building: cur.Building, room: cur.Room,
            oldTC, newTC: to,
            keptFQ: fq, keptTQ: tq,
            suggestedFQ: fq === null ? null : Math.round((fq / oldTC) * to),
            suggestedTQ: tq === null ? null : Math.round((tq / oldTC) * to),
          });
        }
      }
    }
    if (changed.status) row.Status = changed.status.to;
    if (changed.type) row.Type = changed.type.to;
    if (changed.floor) row.Floor = changed.floor.to;

    const entry = { key, project: cur.Project, building: cur.Building, room: cur.Room, changed, row };
    updates.push(entry);

    // ห้องที่ Mango บอกว่าว่าง แต่ Booking ยังมีข้อมูลลูกค้าค้างอยู่ (ซิงก์นี้ไม่แตะข้อมูลลูกค้า จึงต้องรายงานให้ไปลบเอง)
    if (changed.status && String(changed.status.to) === "Available" && (cur.Customer || cur.Mobile || cur.BookingID)) {
      staleCustomer.push({ project: cur.Project, building: cur.Building, room: cur.Room, customer: cur.Customer || "", mobile: cur.Mobile || "", bookingId: cur.BookingID || "", wasStatus: changed.status.from });
    }

    // ทับสถานะที่กำลังจองอยู่ใน Booking → ต้องรายงาน (Mango ชนะ แต่ต้องตรวจสอบย้อนหลังได้)
    if (changed.status && ACTIVE_STATUSES.includes(String(cur.Status))) {
      conflicts.push({
        project: cur.Project, building: cur.Building, room: cur.Room,
        bookingStatus: cur.Status, mangoStatus: changed.status.to,
        customer: cur.Customer || "", bookingId: cur.BookingID || "", lastUpdate: cur.LastUpdate || "",
      });
    }
  }

  const mangoProjects = new Set(mangoRows.map((m) => String(m.Project ?? "").trim().toLowerCase()));
  const missingInMango = bookingRooms
    .filter((r) => mangoProjects.has(String(r.Project ?? "").trim().toLowerCase()) && !seen.has(roomKey(r.Project, r.Building, r.Room)))
    .map((r) => ({ project: r.Project, building: r.Building, room: r.Room, status: r.Status }));

  const byProject = {};
  for (const u of updates) {
    const b = (byProject[u.project] ||= { updates: 0, price: 0, status: 0, layout: 0 });
    b.updates++;
    if (u.changed.price) b.price++;
    if (u.changed.status) b.status++;
    if (u.changed.type || u.changed.floor) b.layout++;
  }
  return { updates, conflicts, staleCustomer, quotaPriceDrift, missingInBooking, missingInMango, unchanged, byProject, priceMode };
}

/** สรุปสั้นๆ สำหรับ log */
export const summarizePlan = (plan) => ({
  update: plan.updates.length,
  unchanged: plan.unchanged,
  conflicts: plan.conflicts.length,
  staleCustomer: plan.staleCustomer.length,
  quotaPriceDrift: plan.quotaPriceDrift.length,
  missingInBooking: plan.missingInBooking.length,
  missingInMango: plan.missingInMango.length,
});
