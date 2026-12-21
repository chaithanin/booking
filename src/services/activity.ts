import { getToken } from '../lib/apiClient';

/**
 * แจ้งเซิร์ฟเวอร์ว่ามีการดาวน์โหลด/พิมพ์ (BK-08) เพื่อส่งต่อให้ Agency Care
 * - เซิร์ฟเวอร์บันทึกเฉพาะบัญชีเอเจนซี่ บัญชีอื่นตอบ 204 เฉย ๆ
 * - ไม่รอผล ไม่แสดง error และไม่ออกจากระบบเมื่อได้ 401 (ใช้ fetch ตรง ไม่ผ่าน apiFetch)
 *   การดาวน์โหลดของผู้ใช้ต้องไม่สะดุดเพราะการบันทึกกิจกรรม
 */
const post = (path: string, body: Record<string, unknown>) => {
  const token = getToken();
  if (!token) return;
  try {
    void fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* ignore */
  }
};

/** โครงการของ price list ที่ดาวน์โหลด — หลายโครงการรวมกันคั่นด้วยจุลภาค */
export const projectsLabel = (projects: (string | undefined | null)[]) =>
  Array.from(new Set(projects.map((p) => String(p || '').trim()).filter(Boolean))).sort().join(', ').slice(0, 200);

export type DownloadKind = 'pricelist' | 'quotation' | 'report' | 'export';
export type DownloadFormat = 'pdf' | 'print' | 'excel' | 'xlsx' | 'csv' | 'docx' | 'image';

/**
 * Audit log กลาง (ทุกบัญชี): ใครดาวน์โหลด/พิมพ์/export อะไร — การสร้างไฟล์เกิดใน browser เซิร์ฟเวอร์รู้ได้จากการแจ้งนี้เท่านั้น
 * ไม่รอผลและไม่ทำให้การดาวน์โหลดสะดุด เช่นเดียวกับ BK-08
 */
export const logDownload = (kind: DownloadKind, opts: { format?: DownloadFormat; project?: string; target?: string; label?: string } = {}) =>
  post('/api/audit/download', { kind, ...opts });

export const logPricelistDownload = (project: string, format: 'pdf' | 'print') => {
  post('/api/activity/pricelist-download', { project, format });
  logDownload('pricelist', { format, project });
};

export const logQuotationDownload = (quotationNo: string, format: 'pdf' | 'print') => {
  post('/api/activity/quotation-download', { quotationNo, format });
  logDownload('quotation', { format, target: quotationNo });
};
