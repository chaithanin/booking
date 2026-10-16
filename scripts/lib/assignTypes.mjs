/**
 * จับคู่ห้องจริงเข้ากับแบบห้อง 42 แบบของ LOVEIT โดยดูจาก **ตึก + ขนาด + จำนวนห้องนอน**
 *
 * ฟังก์ชันบริสุทธิ์ทั้งไฟล์ (ไม่ยิง network) — ตัว CLI อยู่ที่ scripts/assign-room-types.mjs
 *
 * ทำไมไม่ใช้แผนที่ "เลขท้ายห้อง → TYPE" ที่มีอยู่แล้วใน src/lib/roomImages.ts:
 * มันไม่ตรงกับข้อมูลจริง เช่น ห้อง A203 (เลขท้าย 03) แผนที่ชี้ไป TYPE 008 แต่ห้องจริง
 * ขนาด 51 ตร.ม. 2 ห้องนอน ซึ่งตรงกับ TYPE 009 ไม่ใช่ 008 และแผนที่นั้นยังมีไม่ครบทุกแบบ
 * (ตึก A มีแค่ 8 แบบจากที่มีจริง 10) ขนาดกับจำนวนห้องนอนจึงเป็นหลักฐานที่ดีกว่า
 *
 * **ไม่เดาเมื่อไม่ชัด** — ขนาดที่มีหลายแบบใช้ร่วมกัน (เช่น ตึก A ขนาด 26 มีทั้ง TYPE 001
 * และ TYPE 002) จะถูกรายงานว่า "ยังชี้ชัดไม่ได้" ไม่ถูกจับคู่ ให้คนดูผังตัดสินเอง
 */

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * เลขท้ายห้อง = ตำแหน่งบนชั้น เช่น A203 → "03" · ชั้น 3–7 ผังเหมือนกัน
 * ตำแหน่งเดียวกันทุกชั้นจึงเป็นแบบเดียวกัน ใช้แยกแบบที่ขนาดเท่ากันได้
 */
export const suffixOf = (room) => String(room?.Room ?? room?.room ?? "").trim().slice(-2).toUpperCase();
const buildingOf = (r) => String(r?.Building ?? r?.building ?? "").trim().toUpperCase();
const sizeOf = (r) => Math.round(num(r?.SizeValue ?? r?.sizeValue ?? r?.Size));
const typeOf = (r) => String(r?.Type ?? r?.type ?? "").trim();

/** จำนวนห้องนอนที่อ่านได้จากชื่อประเภทปัจจุบันของห้อง — คืน null เมื่ออ่านไม่ออก */
export function bedroomsOfRoom(room) {
  const t = typeOf(room).toUpperCase().replace(/\s+/g, "");
  if (!t) return null;
  if (/STUDIO/.test(t)) return 0;
  if (/3BED|3BR/.test(t)) return 3;
  if (/2BED|2BR/.test(t)) return 2;
  if (/1BED|1BR/.test(t)) return 1;
  return null;
}

/**
 * จับคู่ห้องหนึ่งห้องกับแบบห้อง
 *
 * ลำดับการคัด: ตึกเดียวกัน → ขนาดตรง (ยอมคลาดได้ตาม tolerance) → จำนวนห้องนอนตรง
 * จำนวนห้องนอนใช้ตัดตัวเลือกเท่านั้น ถ้าห้องไม่ได้บอกจำนวนห้องนอนก็ข้ามเงื่อนไขนี้ไป
 *
 * @returns { type, candidates, reason } — type เป็น null เมื่อยังชี้ชัดไม่ได้
 */
export function matchRoomToType(room, types, tolerance = 0, suffixMap = null) {
  const b = buildingOf(room);

  /**
   * แผนที่ "เลขท้ายห้อง → TYPE" ที่ผู้ดูแลระบบกรอกจากผังชั้น ชนะทุกกติกา
   * เพราะเป็นข้อมูลจากผังจริง ส่วนขนาดเป็นแค่การอนุมาน
   */
  const fromSuffix = suffixMap?.[b]?.[suffixOf(room)];
  if (fromSuffix) {
    const hit = types.find((t) => String(t.building).trim().toUpperCase() === b && String(t.type).trim().toLowerCase() === String(fromSuffix).trim().toLowerCase());
    if (hit) return { type: hit, candidates: [hit], reason: "", bySuffix: true };
    return { type: null, candidates: [], reason: `ผังระบุ "${fromSuffix}" แต่ไม่มีแบบนี้ในตึก ${b}` };
  }

  const size = sizeOf(room);
  const inBuilding = types.filter((t) => String(t.building).trim().toUpperCase() === b);
  if (!inBuilding.length) return { type: null, candidates: [], reason: "ไม่มีแบบห้องของตึกนี้" };
  if (!(size > 0)) return { type: null, candidates: [], reason: "ห้องยังไม่ได้กรอกขนาด" };

  // ขนาดตรงเป๊ะก่อนเสมอ ถ้าไม่มีค่อยยอมคลาดทีละขั้นจนถึง tolerance
  let bySize = inBuilding.filter((t) => Math.round(num(t.sqm)) === size);
  for (let d = 1; !bySize.length && d <= tolerance; d++) {
    bySize = inBuilding.filter((t) => Math.abs(Math.round(num(t.sqm)) - size) === d);
  }
  if (!bySize.length) return { type: null, candidates: [], reason: `ไม่มีแบบไหนในตึก ${b} ขนาด ${size} ตร.ม.` };

  const beds = bedroomsOfRoom(room);
  const byBeds = beds === null ? bySize : bySize.filter((t) => num(t.bedrooms) === beds);
  const pool = byBeds.length ? byBeds : bySize;

  if (pool.length === 1) return { type: pool[0], candidates: pool, reason: "" };
  return { type: null, candidates: pool, reason: `ขนาด ${size} ตร.ม. ในตึก ${b} มี ${pool.length} แบบ ต้องดูผังถึงจะชี้ชัดได้` };
}

/**
 * วางแผนทั้งโครงการ
 * @returns { assign, ambiguous, unmatched, unchanged, skipped }
 */
export function planAssignment(rooms, types, opts = {}) {
  const tolerance = Math.max(0, Number(opts.tolerance ?? 0));
  const suffixMap = opts.suffixMap ?? null;
  const nameOf = (t) => `${t.building} · ${t.type}`;
  const out = { assign: [], ambiguous: [], unmatched: [], unchanged: [], skipped: [] };

  for (const r of Array.isArray(rooms) ? rooms : []) {
    const current = typeOf(r);
    // ล็อบบี้ไม่ใช่ห้องขาย ไม่ต้องจับคู่
    if (/^(lobby|robby)$/i.test(current)) { out.skipped.push(r); continue; }

    const m = matchRoomToType(r, types, tolerance, suffixMap);
    if (!m.type) {
      // ห้องที่เคยผูกไว้แล้วและชื่อตรงกับหนึ่งในตัวเลือก ถือว่าเรียบร้อยแล้ว ไม่ต้องรายงานว่าชี้ชัดไม่ได้
      // (รันซ้ำรอบสองห้องจะชื่อ "A · TYPE 001" ซึ่งอ่านจำนวนห้องนอนไม่ออก เลยกลับมาเป็นหลายตัวเลือกอีก)
      if (m.candidates.some((t) => nameOf(t).toLowerCase() === current.trim().toLowerCase())) { out.unchanged.push(r); continue; }
      (m.candidates.length > 1 ? out.ambiguous : out.unmatched).push({ room: r, ...m, candidateNames: m.candidates.map(nameOf) });
      continue;
    }
    const target = nameOf(m.type);
    if (current.trim().toLowerCase() === target.toLowerCase()) { out.unchanged.push(r); continue; }
    out.assign.push({ room: r, from: current, to: target, sqm: m.type.sqm });
  }
  return out;
}

/**
 * สรุปห้องที่ยังชี้ชัดไม่ได้ ออกมาเป็น "ตึก → เลขท้าย → แบบที่เป็นไปได้"
 *
 * ผู้ดูแลระบบเปิดผังชั้นครั้งเดียวแล้วกรอกว่าเลขท้ายไหนเป็นแบบไหน ก็จบทั้งโครงการ
 * เพราะชั้น 3–7 ผังเหมือนกัน ตำแหน่งเดียวกันทุกชั้นจึงเป็นแบบเดียวกัน
 */
export function suffixQuestions(ambiguous) {
  const byBuilding = new Map();
  for (const a of ambiguous) {
    const b = buildingOf(a.room);
    const sfx = suffixOf(a.room);
    if (!byBuilding.has(b)) byBuilding.set(b, new Map());
    const m = byBuilding.get(b);
    if (!m.has(sfx)) m.set(sfx, { suffix: sfx, rooms: [], candidates: a.candidateNames ?? [] });
    m.get(sfx).rooms.push(String(a.room.Room));
  }
  return [...byBuilding.entries()]
    .sort((x, y) => x[0].localeCompare(y[0]))
    .map(([building, m]) => ({
      building,
      rows: [...m.values()].sort((x, y) => x.suffix.localeCompare(y.suffix)),
    }));
}
