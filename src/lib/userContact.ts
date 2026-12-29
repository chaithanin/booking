/**
 * ข้อมูลติดต่อของผู้ใช้ (ชื่อเอเจนซี่ / เบอร์โทร / อีเมล) — ใช้ร่วมกันทั้งหน้าจอและเซิร์ฟเวอร์ (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)
 * parseContact ไม่บังคับช่องใด: ว่าง = ล้างค่า (null), ไม่ส่งมา (undefined) = ไม่แตะค่าเดิม
 * ส่วนบัญชี Agency ต้องมีครบทั้งสามช่อง — ดู missingAgencyContact
 */
export const CONTACT_LIMITS = { agencyName: 120, phone: 30, email: 254 } as const;

export type ContactFields = { agencyName?: string | null; phone?: string | null; email?: string | null };
export type ContactResult = { ok: true; value: ContactFields } | { ok: false; error: string };

// ตัวเลข + - ( ) . ช่องว่าง และ "ต่อ"/ext. สำหรับเบอร์ต่อ (ต้องมีตัวเลขอย่างน้อย 6 หลัก)
const PHONE = /^\+?[0-9 ()\-.#]+(?:\s*(?:ต่อ|ext\.?|x)\s*[0-9]{1,6})?$/i;
// รูปแบบอีเมลแบบหลวม (มี @ และโดเมนที่มีจุด ไม่มีช่องว่าง) — ไม่พยายามตรวจครบตาม RFC
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (v: unknown): string => String(v).replace(/\s+/g, ' ').trim();

/** เบอร์โทรถูกรูปแบบไหม (ตัวเลขอย่างน้อย 6 หลัก) — ไม่ว่างเปล่า */
export const isValidPhone = (v: unknown): boolean => {
  const t = clean(v ?? '');
  return t !== '' && t.length <= CONTACT_LIMITS.phone && PHONE.test(t) && (t.match(/[0-9]/g)?.length ?? 0) >= 6;
};
/** อีเมลถูกรูปแบบไหม — ไม่ว่างเปล่า */
export const isValidEmail = (v: unknown): boolean => {
  const t = clean(v ?? '');
  return t !== '' && t.length <= CONTACT_LIMITS.email && EMAIL.test(t);
};

export function parseContact(raw: { agencyName?: unknown; phone?: unknown; email?: unknown } | null | undefined): ContactResult {
  const value: ContactFields = {};
  if (!raw) return { ok: true, value };

  if (raw.agencyName !== undefined) {
    const v = raw.agencyName === null ? '' : clean(raw.agencyName);
    if (v.length > CONTACT_LIMITS.agencyName) return { ok: false, error: `Agency name must be at most ${CONTACT_LIMITS.agencyName} characters` };
    value.agencyName = v || null;
  }
  if (raw.phone !== undefined) {
    const v = raw.phone === null ? '' : clean(raw.phone);
    if (v.length > CONTACT_LIMITS.phone) return { ok: false, error: `Telephone must be at most ${CONTACT_LIMITS.phone} characters` };
    if (v && (!PHONE.test(v) || (v.match(/[0-9]/g)?.length ?? 0) < 6)) return { ok: false, error: 'Telephone number is not valid (digits, spaces, + - ( ) only, at least 6 digits)' };
    value.phone = v || null;
  }
  if (raw.email !== undefined) {
    const v = raw.email === null ? '' : clean(raw.email).toLowerCase();
    if (v.length > CONTACT_LIMITS.email) return { ok: false, error: `Email must be at most ${CONTACT_LIMITS.email} characters` };
    if (v && !EMAIL.test(v)) return { ok: false, error: 'Email address is not valid' };
    value.email = v || null;
  }
  return { ok: true, value };
}

export type ContactKey = 'agencyName' | 'phone' | 'email';

/**
 * บัญชี Agency (isAgency และไม่ใช่ Admin) ต้องมีชื่อเอเจนซี่ เบอร์โทร และอีเมลครบ
 * @returns ช่องที่ยังขาด (ว่าง = ครบ หรือไม่ใช่บัญชี Agency)
 */
export function missingAgencyContact(u: { isAdmin?: unknown; isAgency?: unknown; agencyName?: unknown; phone?: unknown; email?: unknown }): ContactKey[] {
  if (!u.isAgency || u.isAdmin) return [];
  const empty = (v: unknown) => v === null || v === undefined || String(v).trim() === '';
  return (['agencyName', 'phone', 'email'] as const).filter((k) => empty(u[k]));
}

const LABELS: Record<ContactKey, string> = { agencyName: 'Agency name', phone: 'Telephone number', email: 'Email' };
export const agencyContactError = (missing: ContactKey[]) => `Agency accounts require Agency name, Telephone number and Email (missing: ${missing.map((k) => LABELS[k]).join(', ')})`;
