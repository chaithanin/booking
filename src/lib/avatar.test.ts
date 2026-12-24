import { describe, expect, it } from 'vitest';
import { avatarHue, cropSquare, dataUriBytes, initialsOf } from './avatar';

describe('cropSquare', () => {
  it('รูปแนวนอน: ครอปกึ่งกลางตามความสูง', () => {
    expect(cropSquare(400, 200)).toEqual({ sx: 100, sy: 0, side: 200 });
  });
  it('รูปแนวตั้ง: ครอปกึ่งกลางตามความกว้าง', () => {
    expect(cropSquare(200, 301)).toEqual({ sx: 0, sy: 50, side: 200 });
  });
  it('จัตุรัสอยู่แล้ว และขนาด 0 ไม่หารศูนย์', () => {
    expect(cropSquare(256, 256)).toEqual({ sx: 0, sy: 0, side: 256 });
    expect(cropSquare(0, 0).side).toBe(1);
  });
});

describe('dataUriBytes', () => {
  it('นับไบต์จริงจาก base64 รวม padding', () => {
    expect(dataUriBytes('data:image/jpeg;base64,' + btoa('abc'))).toBe(3);
    expect(dataUriBytes('data:image/jpeg;base64,' + btoa('abcd'))).toBe(4);
    expect(dataUriBytes('data:image/jpeg;base64,' + btoa('abcde'))).toBe(5);
    expect(dataUriBytes('data:image/jpeg;base64,')).toBe(0);
  });
});

describe('initialsOf', () => {
  it('ตัวแรกของคำแรกและคำสุดท้าย', () => {
    expect(initialsOf('Somchai Kaewjai')).toBe('SK');
    expect(initialsOf('Thomas James Rotherham')).toBe('TR');
    expect(initialsOf('  ploy ')).toBe('P');
  });
  it('ชื่อไทยและค่าว่าง', () => {
    expect(initialsOf('สมชาย ใจดี')).toBe('สใ');
    expect(initialsOf('')).toBe('?');
    expect(initialsOf('...')).toBe('?');
  });
});

describe('avatarHue', () => {
  it('คงที่ต่อ id เดิมและอยู่ในช่วง 0–359', () => {
    expect(avatarHue('somchai.k')).toBe(avatarHue('somchai.k'));
    for (const id of ['a', 'somchai.k', 'ผู้ใช้', '']) {
      const h = avatarHue(id);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(360);
    }
    expect(avatarHue('a')).not.toBe(avatarHue('b'));
  });
});
