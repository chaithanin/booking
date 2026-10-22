/**
 * ข้อความแจ้งเตือนผลตรวจข้อมูล สำหรับส่งเข้า LINE
 *
 * ส่งเฉพาะตอนที่มีข้อไม่ผ่าน — ถ้าส่งทุกสัปดาห์ไม่ว่าผลจะเป็นยังไง คนจะเลิกอ่านภายในเดือนเดียว
 * แล้วรอบที่มีปัญหาจริงก็จะถูกกวาดผ่านไปด้วย
 */

/** LINE รับข้อความละไม่เกิน 5000 ตัวอักษร เผื่อไว้หน่อยกันพลาด */
export const LINE_TEXT_LIMIT = 4800;

/** ตัดข้อความให้พอดีโควตา โดยบอกให้รู้ว่าตัดไป ไม่ใช่หายเงียบ */
export function clip(text, limit = LINE_TEXT_LIMIT) {
  const s = String(text ?? "");
  if (s.length <= limit) return s;
  const note = "\n… (ตัดข้อความ ดูทั้งหมดในหน้าตรวจข้อมูล)";
  return s.slice(0, Math.max(0, limit - note.length)) + note;
}

/**
 * @param results [{ project, checks, problems }] — ผลจาก /api/admin/projects/:id/check
 * @param opts.always true = ส่งแม้ผ่านครบ (ไว้ทดสอบว่าต่อ LINE ติดไหม)
 * @returns ข้อความ หรือ null เมื่อไม่มีอะไรต้องแจ้ง
 */
export function formatCheckMessage(results, opts = {}) {
  const list = (Array.isArray(results) ? results : []).filter(Boolean);
  if (!list.length) return null;
  const bad = list.filter((r) => Number(r?.problems) > 0);

  if (!bad.length) {
    if (!opts.always) return null;
    return clip(`ตรวจข้อมูลแล้ว ผ่านครบทุกข้อ\n${list.map((r) => `· ${r.project}`).join("\n")}`);
  }

  const lines = [`ตรวจข้อมูลพบปัญหา ${bad.length} โครงการ`];
  for (const r of bad) {
    const checks = Array.isArray(r.checks) ? r.checks : [];
    lines.push("", `[${r.project}] ยังไม่ผ่าน ${r.problems} ข้อ จาก ${checks.length} ข้อ`);
    for (const c of checks.filter((x) => !x?.ok)) {
      lines.push(`✗ ${c.name} — ${c.detail}`);
      // ยกตัวอย่างพอให้รู้ว่าเรื่องอะไร ไม่ต้องยกมาทั้งหมด รายละเอียดเต็มอยู่ในหน้าตรวจข้อมูล
      const items = Array.isArray(c.items) ? c.items.slice(0, 5) : [];
      for (const it of items) lines.push(`   ${it}`);
      if ((c.items?.length ?? 0) > items.length) lines.push(`   … อีก ${c.items.length - items.length} รายการ`);
    }
  }
  return clip(lines.join("\n"));
}
