/**
 * เตรียมแบบห้องของ LOVEIT จากรายการที่ผู้ดูแลระบบให้มา (ไม่ใช่สรุปจากห้องในฐานข้อมูล)
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ (ไม่ยิง network) เพื่อเขียนเทสได้ — ตัว CLI อยู่ที่ scripts/create-loveit-room-types.mjs
 *
 * ทำไมต้องมีไฟล์นี้: ช่อง Room.type ในฐานข้อมูลมีแค่ 3 ค่า (Studio / 1 Bedroom / 2 Bedroom)
 * ทั้งที่ของจริงมี 42 แบบ (ตึก A 10 · B 11 · C 12 · D 9) ข้อมูลในระบบจึงสรุปเองไม่ได้
 * รายการแบบห้องมาจากเอกสาร ROOM LAYOUT PLAN ส่วนราคาหาจากห้องจริง ไม่เดา
 */

/** ชื่อแบบห้อง — ต้องไม่ซ้ำกันในโครงการเดียว จึงมีชื่อตึกนำหน้า */
export const typeName = (row) => `${String(row.building).trim()} · ${String(row.type).trim()}`;

/** คำอธิบายใต้ชื่อในหน้า Room Types */
export const typeDescription = (row) => {
  const bed = row.bedrooms === 0 ? "Studio" : `${row.bedrooms} Bedroom`;
  return `ตึก ${String(row.building).trim()} · ${bed} · ${row.sqm} ตร.ม.`;
};

/** ค่าที่พบบ่อยที่สุด (เสมอกันเลือกค่าน้อยกว่า) — ไม่ใช่ค่าเฉลี่ย เพราะค่าเฉลี่ยให้เลขที่ไม่มีห้องไหนเป็นจริง */
export function mode(values) {
  const nums = values.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  const count = new Map();
  for (const n of nums) count.set(n, (count.get(n) ?? 0) + 1);
  let best = null;
  let bestN = -1;
  for (const [v, n] of [...count].sort((a, b) => a[0] - b[0])) if (n > bestN) { best = v; bestN = n; }
  return best;
}

/** ขนาดห้องที่กรอกไว้จริง อาจมีเศษ (35.72) จึงเทียบแบบปัดเป็นจำนวนเต็ม */
const sizeOf = (r) => Math.round(Number(r?.SizeValue ?? r?.sizeValue ?? r?.Size ?? 0));
const buildingOf = (r) => String(r?.Building ?? r?.building ?? "").trim().toUpperCase();
const priceOf = (r) => (Number(r?.PriceTC) > 0 ? Number(r.PriceTC) : Number(r?.Price ?? r?.price ?? 0));

/**
 * ผูกรายการแบบห้องเข้ากับห้องจริง เพื่อหาราคามาตรฐานและจำนวนห้องที่เข้าเกณฑ์
 *
 * จับคู่ด้วย **ตึก + ขนาด** เพราะช่อง Type ของห้องไม่ได้แยกละเอียดถึงระดับ TYPE 001/002
 * แบบที่ขนาดเท่ากันในตึกเดียวกัน (เช่น C TYPE 007/008/009 ขนาด 50 เท่ากัน) จะได้ราคาเดียวกัน
 * และตัวเลขจำนวนห้องเป็นของทั้งกลุ่มขนาดนั้น ไม่ใช่ของแบบเดียว — บอกไว้ในผลว่า `sharedWith`
 *
 * ขนาดห้องในระบบของตึก C/D เพี้ยนจากรายการจริง 1–2 ตร.ม. (อาการเดียวกับที่เคยเจอกับห้อง A115)
 * จึงยอมให้คลาดได้ตาม `tolerance` เฉพาะตอน**หาราคา** ส่วนขนาดที่บันทึกยังใช้ของรายการจริงเสมอ
 * ถ้าไม่เจอขนาดตรงเป๊ะ จะใช้ขนาดที่ใกล้ที่สุดในตึกนั้นที่ยังอยู่ในพิสัย แล้วบอกไว้ใน `matchedSize`
 *
 * @param {Array} rows   รายการแบบห้อง { building, type, sqm, bedrooms }
 * @param {Array} rooms  ห้องจริงรูปแบบ ClientRoom ({ Building, SizeValue, PriceTC, ... })
 * @param {object} opts  { tolerance } ความคลาดของขนาดที่ยอมรับได้ตอนหาราคา (ตร.ม.) ค่าเริ่มต้น 0 = ต้องตรงเป๊ะ
 */
export function planLoveitTypes(rows, rooms = [], opts = {}) {
  const tolerance = Math.max(0, Number(opts.tolerance ?? 0));
  const byKey = new Map();
  for (const r of Array.isArray(rooms) ? rooms : []) {
    const k = `${buildingOf(r)}::${sizeOf(r)}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }
  const sharedCount = new Map();
  for (const row of rows) {
    const k = `${String(row.building).trim().toUpperCase()}::${Math.round(Number(row.sqm))}`;
    sharedCount.set(k, (sharedCount.get(k) ?? 0) + 1);
  }

  // ขนาดที่มีจริงของแต่ละตึก ใช้หาตัวที่ใกล้ที่สุดเมื่อไม่มีขนาดตรงเป๊ะ
  const sizesOf = new Map();
  for (const k of byKey.keys()) {
    const [b, sz] = k.split("::");
    if (!sizesOf.has(b)) sizesOf.set(b, []);
    sizesOf.get(b).push(Number(sz));
  }

  return rows.map((row, i) => {
    const building = String(row.building).trim().toUpperCase();
    const want = Math.round(Number(row.sqm));
    let matchedSize = byKey.has(`${building}::${want}`) ? want : null;
    if (matchedSize === null && tolerance > 0) {
      // เสมอกันเลือกขนาดที่น้อยกว่า เพื่อให้ผลเหมือนเดิมทุกครั้งที่รัน
      const near = (sizesOf.get(building) ?? [])
        .filter((sz) => Math.abs(sz - want) <= tolerance)
        .sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
      matchedSize = near.length ? near[0] : null;
    }
    const key = `${building}::${matchedSize ?? want}`;
    const list = matchedSize === null ? [] : (byKey.get(key) ?? []);
    return {
      name: typeName(row),
      building: String(row.building).trim(),
      type: String(row.type).trim(),
      sqm: Number(row.sqm),
      bedrooms: Number(row.bedrooms),
      // ฐานข้อมูลห้องไม่มีจำนวนห้องน้ำเลย ไม่เดาจากจำนวนห้องนอน
      bathrooms: 0,
      standardPrice: mode(list.map(priceOf)),
      /** ห้องจริงในตึกนั้นที่ขนาดตรงกับแบบนี้ (หรือใกล้เคียงในพิสัยที่ยอมได้) */
      matchedRooms: list.length,
      /** ขนาดของห้องที่เอามาคิดราคา — ต่างจาก sqm เมื่อจับคู่แบบยอมคลาด · null = ไม่เจอเลย */
      matchedSize,
      /** แบบอื่นที่ใช้ขนาดเดียวกันในตึกเดียวกัน (ราคาจึงเป็นของทั้งกลุ่ม) */
      sharedWith: (sharedCount.get(`${building}::${want}`) ?? 1) - 1,
      description: typeDescription(row),
      sortOrder: i,
    };
  });
}

/** แปลงเป็น body ของ POST /api/admin/projects/:id/room-types (ค่าที่ไม่รู้ส่ง 0 ตาม default ของ API) */
export function toRoomTypeBody(t, sortOrder) {
  return {
    name: t.name,
    sqm: t.sqm,
    bedrooms: t.bedrooms,
    bathrooms: t.bathrooms,
    standardPrice: t.standardPrice ?? 0,
    description: t.description,
    sortOrder,
  };
}
