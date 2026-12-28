/**
 * ลิงก์โฟลเดอร์สื่อการตลาดของแต่ละโครงการ (Drive / เว็บไซต์) — แสดงเป็นปุ่ม "Marketing Materials" ในหน้ารายละเอียดห้อง
 * โครงการที่ยังไม่ใส่ลิงก์จะไม่แสดงปุ่ม (ไม่มีปุ่มที่กดแล้วไม่เกิดอะไร)
 *
 * วิธีเพิ่ม: ใส่ลิงก์ https ของโครงการในแผนที่ด้านล่าง (คีย์ = คำที่อยู่ในชื่อโครงการ พิมพ์ใหญ่)
 */
export const PROJECT_MATERIALS: { match: string[]; url: string }[] = [
  // ลำดับสำคัญ: Harmonia ต้องมาก่อน "City Garden Pattaya" เพราะชื่อเต็มของ Harmonia มีคำว่า CITY GARDEN PATTAYA อยู่ด้วย
  { match: ['LOVEIT', 'LOVE IT'], url: 'https://globaltopgroup.com/all-links-loveitwongamat/' },
  { match: ['LUMINA'], url: 'https://globaltopgroup.com/all-links-luminapoolvilla/' },
  { match: ['HARMONIA'], url: 'https://globaltopgroup.com/all-links-harmoniacitygarden/' },
  { match: ['MARINA'], url: 'https://globaltopgroup.com/all-links-marinagoldenbay' },
  { match: ['OLYMPUS'], url: 'https://globaltopgroup.com/all-links-citygardenolympus' },
  { match: ['CITY GARDEN TOWER'], url: 'https://globaltopgroup.com/all-links-citygardentower' },
  { match: ['PARADISE'], url: 'https://globaltopgroup.com/all-links-paradiseoceanview' },
  { match: ['CITY GARDEN TROPICANA'], url: 'https://globaltopgroup.com/all-links-citygardentropicana' },
  { match: ['THE CLOUD'], url: 'https://globaltopgroup.com/all-links-thecloud' },
  { match: ['CITY GARDEN PRATUMNAK'], url: 'https://globaltopgroup.com/all-links-citygardenpratumnak' },
  { match: ['CITY GARDEN PATTAYA'], url: 'https://globaltopgroup.com/all-links-citygardenpattaya' },
];

/** ลิงก์ต้องเป็น https เท่านั้น (กัน javascript: / http) */
export const isSafeMaterialsUrl = (u: unknown): u is string => {
  try { return new URL(String(u)).protocol === 'https:'; } catch { return false; }
};

export const projectMaterialsUrl = (project: unknown, map: { match: string[]; url: string }[] = PROJECT_MATERIALS): string | undefined => {
  const p = String(project ?? '').toUpperCase().trim();
  if (!p) return undefined;
  const hit = map.find((m) => m.match.some((k) => p.includes(k.toUpperCase())) && isSafeMaterialsUrl(m.url));
  return hit?.url;
};
