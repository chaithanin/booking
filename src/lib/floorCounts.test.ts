import { describe, expect, it } from 'vitest';
import { formatTally, isAvailableUnit, isSellableUnit, tallyFloor } from './floorCounts';
import type { Room } from '../types';

const room = (o: Partial<Room>): Room => ({ Status: 'Available', Type: '', Room: '', Building: '', Floor: '', ...o } as Room);

describe('isSellableUnit', () => {
  it('ล็อบบี้ไม่ใช่ห้องขาย — สะกดได้ทั้ง Lobby และ Robby ที่พิมพ์ไว้ในข้อมูลเดิม', () => {
    for (const t of ['Lobby', 'lobby', 'ROBBY', ' Robby ']) expect(isSellableUnit(room({ Type: t })), t).toBe(false);
  });

  it('แบบห้องปกติเป็นห้องขาย', () => {
    for (const t of ['A · TYPE 001', 'Studio', '']) expect(isSellableUnit(room({ Type: t })), t).toBe(true);
  });
});

describe('isAvailableUnit', () => {
  it('เฉพาะสถานะ Available เท่านั้นที่นับว่าว่าง', () => {
    expect(isAvailableUnit(room({ Status: 'Available' }))).toBe(true);
    for (const s of ['Reserved', 'Booked', 'Pending', 'Waiting Payment', '']) {
      expect(isAvailableUnit(room({ Status: s as Room['Status'] })), s).toBe(false);
    }
  });

  it('ตัวพิมพ์และช่องว่างไม่ทำให้นับพลาด', () => {
    expect(isAvailableUnit(room({ Status: ' available ' as Room['Status'] }))).toBe(true);
  });
});

describe('tallyFloor', () => {
  it('นับว่าง/ทั้งหมด', () => {
    const got = tallyFloor([
      room({ Status: 'Available' }),
      room({ Status: 'Booked' }),
      room({ Status: 'Available' }),
    ]);
    expect(got).toEqual({ available: 2, total: 3 });
  });

  it('ล็อบบี้ไม่ถูกนับทั้งสองช่อง ไม่งั้นชั้นที่ขายหมดจะไม่ขึ้น 0/n', () => {
    const got = tallyFloor([room({ Status: 'Booked' }), room({ Status: 'Available', Type: 'Lobby' })]);
    expect(got).toEqual({ available: 0, total: 1 });
  });

  it('ไม่มีห้องเลยคืนศูนย์ ไม่ใช่พัง', () => {
    expect(tallyFloor([])).toEqual({ available: 0, total: 0 });
  });
});

describe('formatTally', () => {
  it('อ่านได้ว่าเหลือเท่าไรจากทั้งหมด', () => {
    expect(formatTally({ available: 3, total: 24 })).toBe('3/24');
  });
});
