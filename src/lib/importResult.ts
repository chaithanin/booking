/**
 * สรุปผลการนำเข้าห้องให้คนอ่านรู้ว่าต้องทำอะไรต่อ
 *
 * ของเดิมแจ้งผลเป็น toast ที่หายไปเองใน 3 วินาที และข้อความเหมือนกันหมดไม่ว่าผลจะดีหรือแย่
 * เคยมีรอบที่นำเข้าไฟล์แก้ขนาดห้อง 120 ห้องแล้วไม่มีอะไรเปลี่ยนเลย กว่าจะรู้ก็อีกหลายวัน
 * ผลที่ "ไม่มีห้องไหนถูกแก้" จึงต้องค้างบนจอจนกว่าจะกดปิด และบอกวิธีตรวจไปด้วย
 */

export interface ImportCounts {
  created: number;
  updated: number;
  skipped: number;
  deleted?: number;
  prefixed?: number;
}

export type ImportSeverity = 'ok' | 'warn' | 'error';

export interface ImportSummary {
  severity: ImportSeverity;
  headline: string;
  /** สิ่งที่ควรทำต่อ — ว่างเมื่อไม่มีอะไรต้องทำ */
  hint: string;
}

const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? Math.trunc(x) : 0;
};

export function describeImport(counts: ImportCounts): ImportSummary {
  const created = n(counts?.created);
  const updated = n(counts?.updated);
  const skipped = n(counts?.skipped);
  const deleted = n(counts?.deleted);
  const prefixed = n(counts?.prefixed);

  const parts = [
    created ? `เพิ่มใหม่ ${created} ห้อง` : '',
    updated ? `แก้ไข ${updated} ห้อง` : '',
    deleted ? `ลบ ${deleted} ห้อง` : '',
    skipped ? `ข้าม ${skipped} ห้อง` : '',
  ].filter(Boolean);

  if (created + updated + deleted === 0) {
    return {
      severity: 'error',
      headline: skipped ? `ไม่มีห้องไหนถูกแก้เลย — ข้ามทั้งหมด ${skipped} ห้อง` : 'ไม่มีห้องไหนถูกแก้เลย',
      hint: 'ตรวจว่าเลขห้องกับชื่อโครงการในไฟล์ตรงกับที่มีอยู่จริงในระบบ และโหมดนำเข้าถูกต้อง — โหมด Update จะข้ามห้องที่ยังไม่มีในระบบ',
    };
  }

  if (skipped) {
    return {
      severity: 'warn',
      headline: parts.join(' · '),
      hint: `${skipped} ห้องในไฟล์ไม่พบในระบบจึงถูกข้าม — ถ้าตั้งใจจะเพิ่มห้องใหม่ ให้ใช้โหมดที่สร้างห้องได้`,
    };
  }

  if (prefixed) {
    return {
      severity: 'warn',
      headline: parts.join(' · '),
      hint: `เลขห้อง ${prefixed} ห้องถูกเติมรหัสตึกนำหน้า เพราะเลขซ้ำกันข้ามตึก — ตรวจว่าได้เลขห้องอย่างที่ตั้งใจ`,
    };
  }

  return { severity: 'ok', headline: parts.join(' · '), hint: '' };
}
