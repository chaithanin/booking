/**
 * รวมชื่อประเภทห้องที่สะกดต่างกันให้เป็นค่ามาตรฐานเดียว
 *
 * เคสจริง: LOVEIT มี "1 Bedroom" 180 ห้อง และ "1Bedroom" 2 ห้อง ซึ่งเป็นประเภทเดียวกัน
 * ทำให้ตัวกรอง Type ในหน้า Room Manager มีสองตัวเลือกที่ความหมายเดียวกัน และรายงานแยกกลุ่มผิด
 *
 * กติกา — ตั้งใจให้แคบ ไม่เดา
 *   - ถือว่าเป็นประเภทเดียวกัน **เฉพาะเมื่อ** ตัดอักขระที่ไม่ใช่ A-Z0-9 แล้วเหมือนกันทุกตัว
 *     "1Bedroom" = "1 Bedroom" = "1-Bedroom"   แต่  "1 Bed" ≠ "1 Bedroom"  (ไม่รวมให้)
 *   - "Lobby" กับ "Robby" ไม่ถูกรวมกัน เพราะสะกดต่างกันจริง การรวมคือการเดา
 *   - ค่ามาตรฐานเลือกจากสะกดที่ใช้มากที่สุด (ข้อมูลตัดสิน ไม่ใช่ผมตัดสิน)
 *   - ถ้าใช้เท่ากัน ถือว่ากำกวม **ไม่แก้** แล้วรายงานให้คนเลือก
 */

/**
 * ตัดช่องว่างและเครื่องหมายวรรคตอนออก เพื่อเทียบว่าเป็นประเภทเดียวกันไหม
 *
 * เก็บตัวอักษรทุกภาษาไว้ (\p{L}) ไม่ใช่แค่ A-Z — ถ้าตัดเฉพาะ A-Z0-9 ชื่อภาษาไทย
 * จะเหลือแค่ตัวเลข ทำให้ "1 ห้องนอน" กับ "1 ห้องนอนมุม" ยุบเป็น "1" เหมือนกัน
 * แล้วถูกรวมเป็นประเภทเดียวโดยที่เป็นคนละประเภทจริง
 */
export const squashType = (s) => String(s ?? "").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");

/** จัดรูปให้เรียบร้อย: ตัดช่องว่างหัวท้าย และรวมช่องว่างซ้ำให้เหลือหนึ่ง — ไม่เปลี่ยนความหมาย */
export const tidyType = (s) => String(s ?? "").trim().replace(/\s+/g, " ");

/**
 * วางแผนการรวมประเภทห้อง — ไม่เขียนอะไร คืนแผนให้ตรวจก่อน
 * @param rooms ห้องจาก /api/admin/rooms/list ต้องมี id, version, Project, Building, Room, Type
 * @param opts.overrides แผนที่กำหนดเอง { "<squash>": "ค่ามาตรฐานที่ต้องการ" } ใช้ตัดสินกรณีกำกวม
 * @returns changes ห้องที่ต้องแก้ · groups ทุกกลุ่มที่มีหลายสะกด · ambiguous กลุ่มที่ใช้เท่ากัน
 *          allTypes ประเภททั้งหมดพร้อมจำนวน (ไว้ให้คนไล่ดูด้วยตาว่ามีอะไรที่กติกานี้ไม่ครอบ)
 */
export function planTypeNormalization(rooms, opts = {}) {
  const overrides = opts.overrides ?? {};
  const list = Array.isArray(rooms) ? rooms : [];

  /** squash → Map<สะกดที่จัดรูปแล้ว, จำนวน> */
  const bySquash = new Map();
  const allTypes = new Map();
  for (const r of list) {
    const raw = String(r?.Type ?? "");
    if (!raw.trim()) continue; // ไม่แตะห้องที่ยังไม่ได้ตั้งประเภท
    allTypes.set(raw, (allTypes.get(raw) ?? 0) + 1);
    const k = squashType(raw);
    if (!k) continue;
    const tidy = tidyType(raw);
    if (!bySquash.has(k)) bySquash.set(k, new Map());
    const m = bySquash.get(k);
    m.set(tidy, (m.get(tidy) ?? 0) + 1);
  }

  const groups = [];
  const ambiguous = [];
  const canonicalOf = new Map();

  for (const [k, spellings] of bySquash) {
    const entries = [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (overrides[k] !== undefined) {
      canonicalOf.set(k, tidyType(overrides[k]));
      groups.push({ squash: k, spellings: entries, canonical: tidyType(overrides[k]), source: "override" });
      continue;
    }
    if (entries.length === 1) {
      canonicalOf.set(k, entries[0][0]); // สะกดเดียว แต่ยังอาจต้องจัดรูป (ช่องว่างเกิน)
      continue;
    }
    // ใช้เท่ากัน = กำกวม ไม่เดาว่าอันไหนถูก
    if (entries[0][1] === entries[1][1]) {
      ambiguous.push({ squash: k, spellings: entries });
      continue;
    }
    canonicalOf.set(k, entries[0][0]);
    groups.push({ squash: k, spellings: entries, canonical: entries[0][0], source: "majority" });
  }

  const changes = [];
  for (const r of list) {
    const raw = String(r?.Type ?? "");
    if (!raw.trim()) continue;
    const k = squashType(raw);
    const canonical = canonicalOf.get(k);
    if (canonical === undefined || raw === canonical) continue;
    changes.push({
      id: r.id, version: r.version,
      project: r.Project, building: r.Building, room: r.Room,
      from: raw, to: canonical,
    });
  }

  return {
    changes,
    groups: groups.sort((a, b) => a.squash.localeCompare(b.squash)),
    ambiguous: ambiguous.sort((a, b) => a.squash.localeCompare(b.squash)),
    allTypes: [...allTypes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    unchanged: list.length - changes.length,
  };
}
