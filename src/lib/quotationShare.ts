/**
 * ส่งใบเสนอราคาเป็นไฟล์ PDF ทาง LINE / WhatsApp / Email
 * - มือถือ: ใช้ Web Share API แนบไฟล์ PDF จริง ผู้ใช้เลือกแอปปลายทางในหน้าต่างแชร์ของเครื่อง
 * - เครื่องที่แนบไฟล์ไม่ได้ (เช่น คอมพิวเตอร์): ดาวน์โหลด PDF แล้วเปิดแอป/เว็บของช่องทางนั้นพร้อมข้อความ ให้แนบไฟล์เอง
 */

export type ShareChannel = 'line' | 'whatsapp' | 'email';

/** ชื่อไฟล์ PDF จากเลขที่ใบเสนอราคา ("No. QT001" → "Quotation_QT001.pdf") ตัดอักขระที่ใช้เป็นชื่อไฟล์ไม่ได้ */
export const quotationPdfFileName = (quotationNo: string): string => {
  const core = String(quotationNo ?? '').replace(/^\s*no\.?\s*/i, '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '');
  return `Quotation_${core || 'draft'}.pdf`;
};

/** ลิงก์เปิดแอป/เว็บของแต่ละช่องทางพร้อมข้อความ (ใช้เป็นทางสำรองเมื่อแนบไฟล์โดยตรงไม่ได้) */
export const channelUrl = (channel: ShareChannel, text: string, subject: string, to = ''): string => {
  const t = encodeURIComponent(text);
  if (channel === 'line') return `https://line.me/R/msg/text/?${t}`;
  if (channel === 'whatsapp') return `https://wa.me/?text=${t}`;
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${t}`;
};

type ShareNavigator = Pick<Navigator, 'share' | 'canShare'> | undefined;

/** เครื่อง/เบราว์เซอร์นี้แนบไฟล์ผ่านหน้าต่างแชร์ได้ไหม */
export const canShareFile = (file: File, nav: ShareNavigator = typeof navigator !== 'undefined' ? navigator : undefined): boolean => {
  try {
    return !!nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] });
  } catch {
    return false;
  }
};

export type ShareResult =
  | 'shared' // ส่งผ่านหน้าต่างแชร์แล้ว
  | 'cancelled' // ผู้ใช้ปิดหน้าต่างแชร์
  | 'needs-tap' // เบราว์เซอร์ (เช่น iPhone) ไม่ให้เปิดหน้าต่างแชร์หลังรอสร้างไฟล์ — ให้กดซ้ำอีกครั้ง
  | 'unsupported'; // แนบไฟล์ไม่ได้ ใช้ทางสำรอง (ดาวน์โหลด + เปิดช่องทาง)

export async function sharePdfFile(
  file: File,
  opts: { text: string; subject: string },
  nav: ShareNavigator = typeof navigator !== 'undefined' ? navigator : undefined,
): Promise<ShareResult> {
  if (!nav || !canShareFile(file, nav)) return 'unsupported';
  try {
    await nav.share!({ files: [file], title: opts.subject, text: opts.text });
    return 'shared';
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === 'AbortError') return 'cancelled';
    if (name === 'NotAllowedError') return 'needs-tap';
    return 'unsupported';
  }
}
