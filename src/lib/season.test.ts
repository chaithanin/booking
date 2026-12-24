import { describe, expect, it } from 'vitest';
import { afterNewYearMidnight, countdownTo, greetingYear, nextNewYear, particles, resolveSeason, seasonForDate } from './season';

// เวลาไทย = UTC+7 → "2026-12-25 23:30 ไทย" = 2026-12-25T16:30Z
const th = (iso: string) => new Date(`${iso}+07:00`);

describe('seasonForDate (เวลาไทย)', () => {
  it('ธ.ค. 1–25 คริสต์มาส, 26 ธ.ค.–2 ม.ค. ปีใหม่', () => {
    expect(seasonForDate(th('2026-12-01T00:00:00'))).toBe('christmas');
    expect(seasonForDate(th('2026-12-25T23:59:59'))).toBe('christmas');
    expect(seasonForDate(th('2026-12-26T00:00:00'))).toBe('newyear');
    expect(seasonForDate(th('2026-12-31T21:00:00'))).toBe('newyear');
    expect(seasonForDate(th('2027-01-02T23:59:59'))).toBe('newyear');
  });
  it('นอกช่วง = null', () => {
    expect(seasonForDate(th('2026-11-30T23:59:59'))).toBeNull();
    expect(seasonForDate(th('2027-01-03T00:00:00'))).toBeNull();
    expect(seasonForDate(th('2026-06-15T12:00:00'))).toBeNull();
  });
  it('ใช้วันที่ไทย ไม่ใช่ UTC: 25 ธ.ค. 20:00 UTC = 26 ธ.ค. 03:00 ไทย → ปีใหม่', () => {
    expect(seasonForDate(new Date('2026-12-25T20:00:00Z'))).toBe('newyear');
  });
});

describe('resolveSeason', () => {
  const june = th('2026-06-15T12:00:00');
  it('off ไม่แสดง, เลือกเองแสดงได้แม้นอกช่วง, auto ตามวันที่', () => {
    expect(resolveSeason('off', th('2026-12-24T10:00:00'))).toBeNull();
    expect(resolveSeason('christmas', june)).toBe('christmas');
    expect(resolveSeason('newyear', june)).toBe('newyear');
    expect(resolveSeason('auto', june)).toBeNull();
    expect(resolveSeason('auto', th('2026-12-24T10:00:00'))).toBe('christmas');
  });
});

describe('nextNewYear / countdownTo / greetingYear', () => {
  it('เที่ยงคืน 1 ม.ค. เวลาไทยของปีถัดไป', () => {
    expect(nextNewYear(th('2026-12-31T20:00:00')).toISOString()).toBe('2026-12-31T17:00:00.000Z');
    expect(nextNewYear(th('2026-03-01T00:00:00')).toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });
  it('นับถอยหลังเป็นวัน/ชม./นาที/วินาที และหยุดที่ 0', () => {
    const now = th('2026-12-31T18:30:15');
    expect(countdownTo(nextNewYear(now), now)).toEqual({ days: 0, hours: 5, minutes: 29, seconds: 45, done: false });
    const later = th('2027-01-01T00:00:01');
    expect(countdownTo(th('2027-01-01T00:00:00'), later).done).toBe(true);
  });
  it('ปีในคำอวยพร: ธ.ค. = ปีหน้า, ม.ค. = ปีนี้', () => {
    expect(greetingYear(th('2026-12-24T10:00:00'))).toBe(2027);
    expect(greetingYear(th('2027-01-01T10:00:00'))).toBe(2027);
  });
});

describe('afterNewYearMidnight', () => {
  it('จริงตั้งแต่ 00:00 ไทยวันที่ 1 ม.ค.', () => {
    expect(afterNewYearMidnight(th('2026-12-31T23:59:59'))).toBe(false);
    expect(afterNewYearMidnight(th('2027-01-01T00:00:00'))).toBe(true);
    expect(afterNewYearMidnight(th('2027-01-02T12:00:00'))).toBe(true);
  });
});

describe('particles', () => {
  it('จำนวนตามที่ขอ ค่าอยู่ในช่วงที่ใช้ได้ และเหมือนเดิมทุกครั้ง', () => {
    const a = particles(30);
    expect(a).toHaveLength(30);
    expect(particles(30)).toEqual(a);
    for (const p of a) {
      expect(p.left).toBeGreaterThanOrEqual(0);
      expect(p.left).toBeLessThanOrEqual(100);
      expect(p.duration).toBeGreaterThanOrEqual(12);
      expect(p.size).toBeGreaterThanOrEqual(3);
      expect([0, 1, 2, 3]).toContain(p.hue);
    }
  });
});
