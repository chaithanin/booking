import { describe, it, expect } from 'vitest';
import { STARTING_PRICES, formatMillions, startingPriceSaving, visibleStartingPrices } from './startingPrices';
import { OTHER_PROJECT_TABS } from '../App';

describe('startingPrices', () => {
  it('มีครบ 11 โครงการ และราคาเป็นจำนวนเต็มบวก', () => {
    expect(STARTING_PRICES).toHaveLength(11);
    for (const p of STARTING_PRICES) expect(Number.isInteger(p.price) && p.price > 0, p.label).toBe(true);
  });
  it('โครงการแท็บ "other" ชี้ชื่อ Project ที่มีแท็บจริง (กดการ์ดแล้วต้องไปถูกโครงการ)', () => {
    const tabNames = new Set(OTHER_PROJECT_TABS.map((t) => t.name));
    for (const p of STARTING_PRICES.filter((x) => x.tab === 'other')) expect(tabNames.has(p.tabName!), p.label).toBe(true);
  });
  it('ราคาตรงกับใบราคา: Marina 3.3M, Tower 3.85M, Pre-sale ไม่มีราคาปกติ', () => {
    const by = (l: string) => STARTING_PRICES.find((p) => p.label === l)!;
    expect(by('Marina Golden Bay').price).toBe(3_300_000);
    expect(startingPriceSaving(by('Marina Golden Bay'))).toBe(600_000);
    expect(startingPriceSaving(by('City Garden Tower'))).toBe(50_000);
    expect(by('Love It Luxury').presale).toBe(true);
    expect(startingPriceSaving(by('Love It Luxury'))).toBe(0);
  });
  it('ย่อเป็นล้านบาท', () => {
    expect(formatMillions(2_340_000)).toBe('2.34M');
    expect(formatMillions(12_000_000)).toBe('12M');
    expect(formatMillions(2_450_000)).toBe('2.45M');
  });
  it('Agency เห็นเฉพาะโครงการที่ได้รับมอบหมาย และเรียงจากถูกไปแพง', () => {
    const all = visibleStartingPrices(() => true);
    expect(all.map((p) => p.price)).toEqual([...all.map((p) => p.price)].sort((a, b) => a - b));
    expect(visibleStartingPrices((t) => t === 'olympus').map((p) => p.label)).toEqual(['Olympus City Garden']);
    expect(visibleStartingPrices(() => false)).toEqual([]);
  });
});
