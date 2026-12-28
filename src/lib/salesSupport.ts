/**
 * "Request sales support" (หน้ารายละเอียดห้อง) — กติกาของฟอร์ม ใช้ทั้งหน้าเว็บและเซิร์ฟเวอร์ให้ตรงกัน
 */
export const SALES_SUPPORT_TOPICS = ['discount', 'ready_to_buy', 'other'] as const;
export type SalesSupportTopic = (typeof SALES_SUPPORT_TOPICS)[number];

export const SALES_SUPPORT_LIMITS = { customerName: 120, message: 500, discount: 100_000_000 } as const;

export const SALES_SUPPORT_TOPIC_LABEL: Record<SalesSupportTopic, { th: string; en: string }> = {
  discount: { th: 'ต้องการส่วนลดเพิ่ม', en: 'Need more discount' },
  ready_to_buy: { th: 'ลูกค้าพร้อมซื้อ', en: 'Customer ready to buy' },
  other: { th: 'อื่น ๆ', en: 'Something else' },
};

export type SalesSupportInput = {
  project: string;
  room: string;
  topic: SalesSupportTopic;
  /** FQ / TQ / TC หรือ "" */
  quota: string;
  requestedDiscount: number;
  customerName: string;
  message: string;
};

export type SalesSupportParse = { ok: true; value: SalesSupportInput } | { ok: false; error: string };

const str = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);

/** ตรวจ body ของคำขอ — ข้อความอื่น ๆ (other) ต้องมีรายละเอียด; ส่วนลดเป็นบาท ≥ 0 */
export function parseSalesSupportBody(body: unknown): SalesSupportParse {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const project = str(b.project, 200);
  const room = str(b.room, 100);
  if (!project || !room) return { ok: false, error: 'Project and unit are required' };
  const topic = String(b.topic ?? '') as SalesSupportTopic;
  if (!(SALES_SUPPORT_TOPICS as readonly string[]).includes(topic)) return { ok: false, error: 'Choose what you need help with' };
  const quotaRaw = str(b.quota, 20).toUpperCase();
  if (quotaRaw && !['FQ', 'TQ', 'TC'].includes(quotaRaw)) return { ok: false, error: 'Quota must be FQ, TQ or TC' };
  const discountRaw = b.requestedDiscount === '' || b.requestedDiscount == null ? 0 : Number(b.requestedDiscount);
  if (!Number.isFinite(discountRaw) || discountRaw < 0 || discountRaw > SALES_SUPPORT_LIMITS.discount) return { ok: false, error: 'Discount must be a positive amount in baht' };
  const message = str(b.message, SALES_SUPPORT_LIMITS.message);
  if (topic === 'other' && !message) return { ok: false, error: 'Tell your seller what you need' };
  return {
    ok: true,
    value: {
      project, room, topic, quota: quotaRaw,
      requestedDiscount: Math.round(discountRaw),
      customerName: str(b.customerName, SALES_SUPPORT_LIMITS.customerName),
      message,
    },
  };
}
