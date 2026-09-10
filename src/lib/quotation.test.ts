import { describe, expect, it } from 'vitest';
import { MAX_DISCOUNT, applyDiscount, clampDiscount, parseDiscountFromRemark } from './quotation';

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
