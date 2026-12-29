import { describe, expect, it } from 'vitest';
import { BBL_LOVEIT, BBL_SUNLIGHT, KBANK_LUMINA, KBANK_SUNLIGHT, accountDigits, formatTransferText, isLoveItProject, paymentAccountsFor, paymentQrFor, paymentSlipEmailFor } from './paymentAccounts';

describe('paymentAccountsFor', () => {
  it('Lumina pays to Chaithanin Co., Ltd. (Kasikornbank) only', () => {
    for (const p of ['Project LUMINA', 'LUMINA']) expect(paymentAccountsFor(p)).toEqual([KBANK_LUMINA]);
  });
  it('Love It pays to Chaithanin Co., Ltd. (Bangkok Bank) only', () => {
    for (const p of ['Project LOVEIT', 'LOVEIT', 'love it']) expect(paymentAccountsFor(p)).toEqual([BBL_LOVEIT]);
    expect(isLoveItProject('Project LUMINA')).toBe(false);
  });
  it('every other project pays to The Sun Light Residence 9 (K-Bank + BBL)', () => {
    for (const p of ['CITY GARDEN TOWER', 'MARINA GOLDEN BAY VICTORIA', 'OLYMPUS CITY GARDEN', 'THE CLOUD PATTAYA', '', undefined]) {
      expect(paymentAccountsFor(p as any)).toEqual([KBANK_SUNLIGHT, BBL_SUNLIGHT]);
    }
  });
  it('account numbers are exactly as supplied', () => {
    expect(KBANK_SUNLIGHT.accountNo).toBe('173-1-40517-0');
    expect(BBL_SUNLIGHT.accountNo).toBe('342-4-80770-3');
    expect(BBL_LOVEIT.accountNo).toBe('342-4-67055-6');
    expect(KBANK_LUMINA.accountNo).toBe('330-2-55221-6');
    expect([KBANK_SUNLIGHT.swift, BBL_SUNLIGHT.swift, BBL_LOVEIT.swift]).toEqual(['KASITHBK', 'BKKBTHBK', 'BKKBTHBK']);
  });
});

describe('formatTransferText', () => {
  it('prints English and Thai details, skipping fields that were not supplied', () => {
    const en = formatTransferText(KBANK_SUNLIGHT, 'en');
    expect(en).toContain('Account no.: 173-1-40517-0');
    expect(en).toContain('Branch: Pattaya Tai Branch');
    expect(formatTransferText(KBANK_SUNLIGHT, 'th')).toContain('เลขที่บัญชี: 173-1-40517-0');
    expect(formatTransferText(BBL_LOVEIT, 'en')).not.toContain('Account type');
  });
});

describe('slip email and digits', () => {
  it('slips go to the project email from the account letter; none for the other projects yet', () => {
    expect(paymentSlipEmailFor('Project LOVEIT')).toBe('info@loveitwongamatbeach.com');
    expect(paymentSlipEmailFor('Project LUMINA')).toBe('info@luminaluxurypoolvilla.com');
    expect(paymentSlipEmailFor('CITY GARDEN TOWER')).toBeNull();
  });
  it('copies the account number as digits only', () => {
    expect(accountDigits(KBANK_SUNLIGHT)).toBe('1731405170');
    expect(accountDigits(BBL_LOVEIT)).toBe('3424670556');
    expect(accountDigits(KBANK_LUMINA)).toBe('3302552216');
  });
});

describe('paymentQrFor', () => {
  it('has no QR until the files are supplied', () => {
    expect(paymentQrFor('CITY GARDEN TOWER')).toBeNull();
  });
});
