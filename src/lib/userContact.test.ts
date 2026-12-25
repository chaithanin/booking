import { describe, expect, it } from 'vitest';
import { parseContact, missingAgencyContact, agencyContactError } from './userContact';

describe('parseContact', () => {
  it('ไม่ส่งมา = ไม่แตะ (undefined), ว่าง/null = ล้างเป็น null', () => {
    expect(parseContact(undefined)).toEqual({ ok: true, value: {} });
    expect(parseContact({})).toEqual({ ok: true, value: {} });
    expect(parseContact({ agencyName: '  ', phone: '', email: null })).toEqual({ ok: true, value: { agencyName: null, phone: null, email: null } });
  });
  it('ตัดช่องว่างซ้ำ/หัวท้าย และอีเมลเป็นตัวพิมพ์เล็ก', () => {
    expect(parseContact({ agencyName: '  Sunrise   Property  Co., Ltd. ', email: '  Somchai@Example.COM ' })).toEqual({
      ok: true, value: { agencyName: 'Sunrise Property Co., Ltd.', email: 'somchai@example.com' },
    });
  });
  it('รับเบอร์โทรรูปแบบที่ใช้จริง', () => {
    for (const p of ['081-234-5678', '+66 81 234 5678', '(038) 123456', '02-123-4567 ต่อ 102', '038 123 456 ext. 12', '0812345678']) {
      expect(parseContact({ phone: p }).ok, p).toBe(true);
    }
  });
  it('ปฏิเสธเบอร์ที่ไม่ใช่ตัวเลข สั้นเกินไป หรือยาวเกิน', () => {
    for (const p of ['abc', '12345', 'call me', '081-234-5678; DROP', '0'.repeat(31)]) {
      expect(parseContact({ phone: p }).ok, p).toBe(false);
    }
  });
  it('ปฏิเสธอีเมลที่รูปแบบผิด', () => {
    for (const e of ['somchai', 'a@b', 'a b@c.com', '@c.com', 'a@@c.com']) expect(parseContact({ email: e }).ok, e).toBe(false);
    expect(parseContact({ email: `${'a'.repeat(250)}@x.com` }).ok).toBe(false);
  });
  it('จำกัดความยาวชื่อเอเจนซี่', () => {
    expect(parseContact({ agencyName: 'ก'.repeat(120) }).ok).toBe(true);
    expect(parseContact({ agencyName: 'ก'.repeat(121) }).ok).toBe(false);
  });
});

describe('missingAgencyContact', () => {
  const full = { agencyName: 'Sunrise Property', phone: '081-234-5678', email: 'ops@sunrise.example' };
  it('Agency ที่กรอกครบ = ไม่ขาดอะไร', () => {
    expect(missingAgencyContact({ isAgency: true, ...full })).toEqual([]);
  });
  it('Agency ขาดช่องไหนบอกช่องนั้น (ว่าง/ช่องว่าง/null/ไม่ส่ง นับว่าขาด)', () => {
    expect(missingAgencyContact({ isAgency: true })).toEqual(['agencyName', 'phone', 'email']);
    expect(missingAgencyContact({ isAgency: true, ...full, phone: '   ' })).toEqual(['phone']);
    expect(missingAgencyContact({ isAgency: true, ...full, email: null })).toEqual(['email']);
  });
  it('ไม่ใช่ Agency หรือเป็น Admin = ไม่บังคับ', () => {
    expect(missingAgencyContact({ isAgency: false })).toEqual([]);
    expect(missingAgencyContact({ isAgency: true, isAdmin: true })).toEqual([]);
  });
  it('ข้อความ error บอกช่องที่ขาด', () => {
    expect(agencyContactError(['phone', 'email'])).toContain('Telephone number, Email');
  });
});
