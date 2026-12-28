import { describe, expect, it } from 'vitest';
import { parseSalesSupportBody, SALES_SUPPORT_LIMITS } from './salesSupport';
import { isSafeMaterialsUrl, projectMaterialsUrl, PROJECT_MATERIALS } from './projectMaterials';

const ok = (b: unknown) => { const r = parseSalesSupportBody(b); if ('error' in r) throw new Error(r.error); return r.value; };
const err = (b: unknown) => { const r = parseSalesSupportBody(b); return 'error' in r ? r.error : null; };
const base = { project: 'Project LOVEIT', room: 'A203', topic: 'discount' };

describe('parseSalesSupportBody', () => {
  it('accepts a discount request and keeps only whole baht', () => {
    expect(ok({ ...base, requestedDiscount: '150000.6', customerName: '  Mr. Lee ', quota: 'fq' })).toMatchObject({ topic: 'discount', requestedDiscount: 150001, customerName: 'Mr. Lee', quota: 'FQ' });
  });
  it('discount, name and message are optional for discount / ready_to_buy', () => {
    expect(ok(base)).toMatchObject({ requestedDiscount: 0, customerName: '', message: '', quota: '' });
    expect(ok({ ...base, topic: 'ready_to_buy' }).topic).toBe('ready_to_buy');
  });
  it('"other" needs details', () => {
    expect(err({ ...base, topic: 'other' })).toMatch(/what you need/);
    expect(ok({ ...base, topic: 'other', message: 'Need a payment plan' }).message).toBe('Need a payment plan');
  });
  it('rejects missing unit, unknown topic, bad quota and bad discount', () => {
    expect(err({ ...base, room: '' })).toMatch(/required/);
    expect(err({ ...base, project: '' })).toMatch(/required/);
    expect(err({ ...base, topic: 'free-gift' })).toMatch(/Choose/);
    expect(err({ ...base, quota: 'XX' })).toMatch(/Quota/);
    expect(err({ ...base, requestedDiscount: -5 })).toMatch(/Discount/);
    expect(err({ ...base, requestedDiscount: 'abc' })).toMatch(/Discount/);
    expect(err({ ...base, requestedDiscount: SALES_SUPPORT_LIMITS.discount + 1 })).toMatch(/Discount/);
    expect(err(null)).toMatch(/required/);
  });
  it('trims and caps free text, and strips control characters', () => {
    const v = ok({ ...base, message: `hi\u0007${'x'.repeat(900)}`, customerName: 'y'.repeat(500) });
    expect(v.message.length).toBe(SALES_SUPPORT_LIMITS.message);
    expect(v.message.startsWith('hi')).toBe(true);
    expect(v.message).not.toContain('\u0007');
    expect(v.customerName.length).toBe(SALES_SUPPORT_LIMITS.customerName);
  });
});

describe('projectMaterialsUrl', () => {
  const map = [{ match: ['LOVEIT', 'LOVE IT'], url: 'https://drive.example/love' }, { match: ['BAD'], url: 'javascript:alert(1)' }, { match: ['HTTP'], url: 'http://insecure.example' }];
  it('matches the project name, case-insensitively', () => {
    expect(projectMaterialsUrl('Project LOVEIT', map)).toBe('https://drive.example/love');
    expect(projectMaterialsUrl('love it wongamat', map)).toBe('https://drive.example/love');
  });
  it('returns nothing for unknown projects, empty names and non-https links', () => {
    expect(projectMaterialsUrl('MARINA', map)).toBeUndefined();
    expect(projectMaterialsUrl('', map)).toBeUndefined();
    expect(projectMaterialsUrl('BAD PROJECT', map)).toBeUndefined();
    expect(projectMaterialsUrl('HTTP PROJECT', map)).toBeUndefined();
    expect(isSafeMaterialsUrl('https://x.example/a')).toBe(true);
    expect(isSafeMaterialsUrl('not a url')).toBe(false);
  });
  it('a project without a link in the real map gets no button', () => {
    expect(projectMaterialsUrl('SOME NEW PROJECT')).toBeUndefined();
  });
});

describe('PROJECT_MATERIALS (ลิงก์จริงของแต่ละโครงการ)', () => {
  const url = (project: string) => projectMaterialsUrl(project);
  it('ทุกโครงการได้ลิงก์ของตัวเอง', () => {
    expect(url('LOVEIT WONGAMAT')).toBe('https://globaltopgroup.com/all-links-loveitwongamat/');
    expect(url('Project LUMINA')).toBe('https://globaltopgroup.com/all-links-luminapoolvilla/');
    expect(url('MARINA GOLDEN BAY VICTORIA')).toBe('https://globaltopgroup.com/all-links-marinagoldenbay');
    expect(url('OLYMPUS')).toBe('https://globaltopgroup.com/all-links-citygardenolympus');
    expect(url('CITY GARDEN TOWER')).toBe('https://globaltopgroup.com/all-links-citygardentower');
    expect(url('PARADISE OCEAN VIEW')).toBe('https://globaltopgroup.com/all-links-paradiseoceanview');
    expect(url('CITY GARDEN TROPICANA')).toBe('https://globaltopgroup.com/all-links-citygardentropicana');
    expect(url('THE CLOUD PATTAYA')).toBe('https://globaltopgroup.com/all-links-thecloud');
    expect(url('CITY GARDEN PRATUMNAK')).toBe('https://globaltopgroup.com/all-links-citygardenpratumnak');
  });
  it('Harmonia ไม่ถูกจับเป็น City Garden Pattaya และกลับกัน', () => {
    expect(url('HARMONIA CITY GARDEN PATTAYA')).toBe('https://globaltopgroup.com/all-links-harmoniacitygarden/');
    expect(url('CITY GARDEN PATTAYA')).toBe('https://globaltopgroup.com/all-links-citygardenpattaya');
  });
  it('ทุกลิงก์เป็น https ปลอดภัย', () => {
    for (const m of PROJECT_MATERIALS) expect(isSafeMaterialsUrl(m.url), m.url).toBe(true);
  });
});
