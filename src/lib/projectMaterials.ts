/**
 * ลิงก์โฟลเดอร์สื่อการตลาดของแต่ละโครงการ (Drive / เว็บไซต์) — แสดงเป็นปุ่ม "Marketing Materials" ในหน้ารายละเอียดห้อง
 * โครงการที่ยังไม่ใส่ลิงก์จะไม่แสดงปุ่ม (ไม่มีปุ่มที่กดแล้วไม่เกิดอะไร)
 *
 * วิธีเพิ่ม: ใส่ลิงก์ https ของโครงการในแผนที่ด้านล่าง (คีย์ = คำที่อยู่ในชื่อโครงการ พิมพ์ใหญ่)
 */
const PROJECT_MATERIALS: { match: string[]; url: string }[] = [
  // { match: ['LOVEIT', 'LOVE IT'], url: 'https://drive.google.com/drive/folders/…' },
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
