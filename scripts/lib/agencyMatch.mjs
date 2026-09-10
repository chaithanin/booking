/**
 * จับคู่ชื่อเอเจนซี่ที่พิมพ์ต่างกัน ("Promistar Co.,LTD" ↔ "Promistar Co., Ltd.") โดยเทียบ "คีย์" ที่ตัด
 * ตัวพิมพ์ใหญ่/เล็ก ช่องว่าง เครื่องหมาย และคำลงท้ายบริษัท (Co., Ltd., Limited, Company, Inc., บริษัท, จำกัด …) ออก
 */
const SUFFIX = /(companylimited|colimited|coltd|company|limited|ltd|inc|corp|corporation|plc|llc|บริษัท|จำกัด|มหาชน|หจก|ห้างหุ้นส่วนจำกัด)/g;

export function normalizeAgencyKey(name) {
  const compact = String(name ?? "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
  const stripped = compact.replace(SUFFIX, "");
  return stripped || compact;
}

/**
 * สร้างตัวจับคู่จากรายชื่อ Agency Care: code ตรง → name ตรง → คีย์ปกติ (normalized) ตรง
 * คืน { agency, how } หรือ null
 */
export function buildAgencyMatcher(agencies) {
  const lower = (s) => String(s ?? "").trim().toLowerCase();
  const byCode = new Map(), byName = new Map(), byKey = new Map();
  for (const a of agencies) {
    if (lower(a.code)) byCode.set(lower(a.code), a);
    if (lower(a.name)) byName.set(lower(a.name), a);
    const k = normalizeAgencyKey(a.name);
    if (k) { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(a); }
  }
  return (ref) => {
    const r = lower(ref);
    if (!r) return null;
    if (byCode.has(r)) return { agency: byCode.get(r), how: "code" };
    if (byName.has(r)) return { agency: byName.get(r), how: "name" };
    const k = normalizeAgencyKey(ref);
    const list = k ? byKey.get(k) : undefined;
    if (list && list.length === 1) return { agency: list[0], how: "normalized" }; // ถ้าคีย์ชนกันหลายราย ไม่เดา
    return null;
  };
}
