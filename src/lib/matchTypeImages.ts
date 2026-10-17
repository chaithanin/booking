/**
 * จับคู่ไฟล์รูปกับชื่อแบบห้องจากชื่อไฟล์
 *
 * โครงการหนึ่งมีแบบห้องได้หลายสิบแบบ (LOVEIT มี 42) การอัปรูปทีละแบบคือเปิดฟอร์ม
 * เลือกไฟล์ กดบันทึก 42 รอบ ซึ่งนานและพลาดง่าย ถ้าตั้งชื่อไฟล์ตามชื่อแบบก็จับคู่ให้ได้เลย
 *
 * เทียบโดยตัดทุกอย่างที่ไม่ใช่ตัวอักษร ตัวเลข หรือวรรณยุกต์/สระลอยออก — "A-TYPE-001.jpg"
 * กับ "A · TYPE 001" จึงเป็นตัวเดียวกัน ไม่ต้องบังคับให้ตั้งชื่อไฟล์มีอักขระพิเศษ
 *
 * ต้องเก็บ \p{M} ไว้ด้วย ไม่งั้นสระกับวรรณยุกต์ไทยถูกตัดทิ้ง "สตูดิโอ" กลายเป็น "สตดโอ"
 * ซึ่งยังพอจับคู่กันเองได้ แต่ชื่อที่ต่างกันแค่สระจะกลายเป็นชื่อเดียวกันโดยไม่ตั้งใจ
 */

export interface ImageMatch {
  fileName: string;
  typeName: string;
}

export interface MatchResult {
  matched: ImageMatch[];
  /** ไฟล์ที่ไม่ตรงกับแบบไหนเลย */
  unmatched: string[];
  /** แบบเดียวมีไฟล์มาให้หลายไฟล์ — ไม่เดาว่าจะเอาอันไหน */
  conflicts: { typeName: string; files: string[] }[];
}

/** ชื่อแบบเทียบได้ — ตัดนามสกุลไฟล์และอักขระที่ไม่ใช่ตัวอักษร/ตัวเลขออก */
export const typeKey = (value: string): string =>
  String(value ?? '')
    .replace(/\.[A-Za-z0-9]{1,5}$/, '')
    .replace(/[^\p{L}\p{N}\p{M}]/gu, '')
    .toUpperCase();

export function matchFilesToTypes(fileNames: string[], typeNames: string[]): MatchResult {
  const byKey = new Map<string, string>();
  for (const name of Array.isArray(typeNames) ? typeNames : []) {
    const k = typeKey(name);
    if (k && !byKey.has(k)) byKey.set(k, name);
  }

  const picked = new Map<string, string[]>();
  const unmatched: string[] = [];
  for (const file of Array.isArray(fileNames) ? fileNames : []) {
    const typeName = byKey.get(typeKey(file));
    if (!typeName) { unmatched.push(file); continue; }
    picked.set(typeName, [...(picked.get(typeName) ?? []), file]);
  }

  const matched: ImageMatch[] = [];
  const conflicts: MatchResult['conflicts'] = [];
  for (const [typeName, files] of picked) {
    if (files.length > 1) { conflicts.push({ typeName, files }); continue; }
    matched.push({ fileName: files[0], typeName });
  }
  return { matched, unmatched, conflicts };
}
