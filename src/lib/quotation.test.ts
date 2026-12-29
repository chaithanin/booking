import { describe, expect, it } from 'vitest';
import { MAX_DISCOUNT, agencyQuotationAction, applyDiscount, approvedDiscountOf, canIssueFromRequest, clampDiscount, isFullName, isQuotationFormValid, parseDiscountFromRemark, quotationContactError, quotaCode, requestedDiscountOf, sameCustomerName, usedQuotationNoOf, quotationLogoFor, QUOTATION_FALLBACK_LOGO } from './quotation';

describe('quotation discount', () => {
  it('clamps discount to 0..100,000 and rounds', () => {
    expect(clampDiscount(-5)).toBe(0);
    expect(clampDiscount(NaN)).toBe(0);
    expect(clampDiscount(2500.6)).toBe(2501);
    expect(clampDiscount(100000)).toBe(MAX_DISCOUNT);
    expect(clampDiscount(150000)).toBe(MAX_DISCOUNT);
  });

  it('never discounts more than the selling price', () => {
    expect(applyDiscount(3500000, 50000)).toEqual({ applied: 50000, specialPrice: 3450000 });
    expect(applyDiscount(3500000, 999999)).toEqual({ applied: MAX_DISCOUNT, specialPrice: 3400000 });
    expect(applyDiscount(80000, 100000)).toEqual({ applied: 80000, specialPrice: 0 });
    expect(applyDiscount(0, 100000)).toEqual({ applied: 0, specialPrice: 0 });
  });

  it('restores discount from saved Remark', () => {
    expect(parseDiscountFromRemark('Unit: 927, Quota: Thai, Discount: 50000')).toBe(50000);
    expect(parseDiscountFromRemark('Unit: 927, Quota: Thai, Discount: 1,000,000')).toBe(MAX_DISCOUNT);
    expect(parseDiscountFromRemark('Unit: 927, Quota: Thai')).toBe(0);
    expect(parseDiscountFromRemark(undefined)).toBe(0);
  });
});

describe('quotation form rules for agencies', () => {
  const base = { isAgency: true, customerName: 'สมชาย ใจดี', telNo: '081-234-5678', email: 'sales@agency.example', salesPerson: '', room: '927', project: 'OLYMPUS', deposit: 100000, minDeposit: 100000, installmentsCount: 24 };

  it('everyone needs the customer full name plus the agency/sales phone and email', () => {
    expect(isQuotationFormValid(base)).toBe(true);
    expect(isQuotationFormValid({ ...base, customerName: '  ' })).toBe(false);
    expect(isQuotationFormValid({ ...base, customerName: 'Somchai' })).toBe(false);
    expect(isQuotationFormValid({ ...base, telNo: '' })).toBe(false);
    expect(isQuotationFormValid({ ...base, telNo: 'abc' })).toBe(false);
    expect(isQuotationFormValid({ ...base, email: '' })).toBe(false);
    expect(isQuotationFormValid({ ...base, email: 'not-an-email' })).toBe(false);
  });

  it('internal users also need the sales person', () => {
    expect(isQuotationFormValid({ ...base, isAgency: false, salesPerson: '' })).toBe(false);
    expect(isQuotationFormValid({ ...base, isAgency: false, salesPerson: 'B' })).toBe(true);
  });

  it('isFullName: two words of 2+ letters; Thai names work; initials-only and numbers do not', () => {
    for (const ok of ['Somchai Jaidee', 'สมชาย ใจดี', 'John  Smith', 'J. Smith', 'Li Wu', 'Maria De La Cruz', 'สมชาย  ใจดี  ']) expect(isFullName(ok), ok).toBe(true);
    for (const bad of ['', '  ', 'Somchai', 'สมชาย', 'A B', '12 34', 'John 1', null, undefined]) expect(isFullName(bad as any), String(bad)).toBe(false);
  });

  it('quotationContactError names the first missing thing', () => {
    expect(quotationContactError({ customerName: 'One', phone: '', email: '' })).toMatch(/full name/);
    expect(quotationContactError({ customerName: 'One Two', phone: '', email: 'a@b.co' })).toMatch(/telephone/i);
    expect(quotationContactError({ customerName: 'One Two', phone: '0812345678', email: '' })).toMatch(/email/i);
    expect(quotationContactError({ customerName: 'One Two', phone: '0812345678', email: 'a@b.co' })).toBeNull();
  });

  it('agency issues directly without discount, otherwise requests approval', () => {
    expect(agencyQuotationAction(0)).toBe('issue');
    expect(agencyQuotationAction(5000)).toBe('request-approval');
  });
});

describe('discount requests (BK-06, BK-07)', () => {
  it('maps quotation quota labels to room quota codes', () => {
    expect(quotaCode('Foreigner')).toBe('FQ');
    expect(quotaCode('Thai')).toBe('TQ');
    expect(quotaCode('Thai Company')).toBe('TC');
    expect(quotaCode('fq')).toBe('FQ');
    expect(quotaCode('')).toBe('');
  });

  it('reads the requested discount, clamped, with a fallback to legacy pdfData.Remark', () => {
    expect(requestedDiscountOf({ requestedDiscount: 30000 })).toBe(30000);
    expect(requestedDiscountOf({ requestedDiscount: 999999 })).toBe(MAX_DISCOUNT);
    expect(requestedDiscountOf({ requestedDiscount: -1, pdfData: { Remark: 'Unit: 9, Discount: 20000' } })).toBe(20000);
    expect(requestedDiscountOf({})).toBe(0);
    expect(requestedDiscountOf(null)).toBe(0);
  });

  it('approved = requested unless a figure was stored; adjusted = stored figure; others = 0', () => {
    expect(approvedDiscountOf('approved', { requestedDiscount: 30000 })).toBe(30000);
    expect(approvedDiscountOf('approved', { requestedDiscount: 30000, approvedDiscount: 30000 })).toBe(30000);
    expect(approvedDiscountOf('adjusted', { requestedDiscount: 30000, approvedDiscount: 20000 })).toBe(20000);
    expect(approvedDiscountOf('adjusted', { requestedDiscount: 30000 })).toBe(0);
    expect(approvedDiscountOf('pending', { requestedDiscount: 30000, approvedDiscount: 30000 })).toBe(0);
    expect(approvedDiscountOf('rejected', { requestedDiscount: 30000, approvedDiscount: 30000 })).toBe(0);
  });

  it('a request can issue one quotation only after approval', () => {
    expect(canIssueFromRequest('approved', { requestedDiscount: 30000 })).toBe(true);
    expect(canIssueFromRequest('adjusted', { approvedDiscount: 10000 })).toBe(true);
    expect(canIssueFromRequest('pending', { requestedDiscount: 30000 })).toBe(false);
    expect(canIssueFromRequest('rejected', { requestedDiscount: 30000 })).toBe(false);
    expect(canIssueFromRequest('approved', { requestedDiscount: 30000, usedQuotationNo: 'No. QT1' })).toBe(false);
    expect(canIssueFromRequest('approved', { requestedDiscount: 0 })).toBe(false);
    expect(usedQuotationNoOf({ usedQuotationNo: null })).toBe('');
  });

  it('compares customer names ignoring case and extra spaces', () => {
    expect(sameCustomerName('  John   Smith ', 'john smith')).toBe(true);
    expect(sameCustomerName('John', 'Jane')).toBe(false);
  });
});

describe('quotationLogoFor', () => {
  // ชื่อโครงการตามที่ใช้จริงในข้อมูลห้อง / แท็บโครงการ
  const cases: [string, string][] = [
    ['Project LOVEIT', '/LOVE.jpg'],
    ['Project LUMINA', '/LUMI.png'],
    ['MARINA GOLDEN BAY VICTORIA', '/MGB.png'],
    ['OLYMPUS CITY GARDEN', '/OPL.jpg'],
    ['HARMONIA CITY GARDEN', '/hamologo.jpg'],
    ['CITY GARDEN TOWER', '/Tower.png'],
    ['CITY GARDEN PATTAYA', '/CGT.jpg'],
    ['CITY GARDEN PRATUMNAK', '/CGP.jpg'],
    ['PARADISE OCEAN VIEW', '/Paradise.svg'],
    ['THE CLOUD PATTAYA', '/TC.jpg'],
    ['CITY GARDEN TROPICANA', '/Tropicana.png'],
  ];
  it.each(cases)('%s → %s', (project, logo) => {
    expect(quotationLogoFor(project)).toBe(logo);
  });
  it('ชื่อที่ลงท้าย PATTAYA แต่เป็นโครงการอื่น ไม่ได้โลโก้ City Garden Pattaya', () => {
    expect(quotationLogoFor('MARINA GOLDEN BAY PATTAYA')).toBe('/MGB.png');
    expect(quotationLogoFor('OLYMPUS CITY GARDEN PATTAYA')).toBe('/OPL.jpg');
    expect(quotationLogoFor('HARMONIA CITY GARDEN PATTAYA')).toBe('/hamologo.jpg');
    expect(quotationLogoFor('PARADISE OCEAN VIEW PATTAYA')).toBe('/Paradise.svg');
    expect(quotationLogoFor('city garden tower')).toBe('/Tower.png');
  });
  it('แต่ละโครงการมีโลโก้ของตัวเองไม่ซ้ำกัน และไฟล์โลโก้มีอยู่จริง', async () => {
    const { existsSync } = await import('node:fs');
    const names = ['Project LOVEIT', 'Project LUMINA', 'MARINA GOLDEN BAY VICTORIA', 'OLYMPUS CITY GARDEN', 'HARMONIA CITY GARDEN', 'CITY GARDEN TOWER', 'CITY GARDEN PATTAYA', 'CITY GARDEN PRATUMNAK', 'PARADISE OCEAN VIEW', 'THE CLOUD PATTAYA', 'CITY GARDEN TROPICANA'];
    const logos = names.map((n) => quotationLogoFor(n));
    expect(new Set(logos).size).toBe(names.length);
    for (const l of logos) expect(existsSync(`public${l}`), l).toBe(true);
  });
  it('The Cloud Pattaya ไม่ได้โลโก้ของ City Garden (ชื่อมีคำว่า PATTAYA)', () => {
    expect(quotationLogoFor('THE CLOUD PATTAYA')).not.toBe(quotationLogoFor('CITY GARDEN PATTAYA'));
  });
  it('ทุกโลโก้มีไฟล์จริงใน public/', async () => {
    const { existsSync } = await import('node:fs');
    for (const [, logo] of cases) expect(existsSync(`public${logo}`), logo).toBe(true);
    expect(existsSync(`public${QUOTATION_FALLBACK_LOGO}`)).toBe(true);
  });
  it('ไม่รู้จัก/ว่าง = โลโก้บริษัท', () => {
    expect(quotationLogoFor('')).toBe(QUOTATION_FALLBACK_LOGO);
    expect(quotationLogoFor(undefined)).toBe(QUOTATION_FALLBACK_LOGO);
    expect(quotationLogoFor('Some Other Project')).toBe(QUOTATION_FALLBACK_LOGO);
  });
});
