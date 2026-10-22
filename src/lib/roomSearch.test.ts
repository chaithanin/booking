import { describe, expect, it } from 'vitest';
import { bedroomsOf, filterRoomsBySearch, matchesBedroomFilter, normalizeSearch, searchTextOf } from './roomSearch';

/** ห้อง LOVEIT หลังเปลี่ยนชื่อแบบห้องตามแผ่น — ชื่อไม่บอกจำนวนห้องนอนแล้ว */
const loveit = { Project: 'Project LOVEIT', Building: 'A', Room: 'A819', Type: 'A · TYPE 003', Bedrooms: 1 };
const loveitStudio = { Project: 'Project LOVEIT', Building: 'A', Room: 'A802', Type: 'A · TYPE 001', Bedrooms: 0 };
/** โครงการที่ยังตั้งชื่อแบบห้องเป็นคำอ่านได้ */
const marina = { Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'Building A', Room: '1203', Type: '1 Bedroom' };

describe('normalizeSearch', () => {
  it('ยุบคำเรียกห้องนอนทุกแบบให้เหลือแบบเดียว', () => {
    expect(normalizeSearch('1 Bedroom')).toBe('1bed');
    expect(normalizeSearch('1BD')).toBe('1bed');
    expect(normalizeSearch('2 Beds')).toBe('2bed');
    expect(normalizeSearch('2 ห้องนอน')).toBe('2bed');
    expect(normalizeSearch('สตูดิโอ')).toBe('studio');
  });

  it('ไม่ไปยุ่งกับตัวอักษรที่ไม่ได้ตามหลังตัวเลข', () => {
    expect(normalizeSearch('BR Tower')).toBe('brtower');
  });
});

describe('bedroomsOf', () => {
  it('อ่านจากชื่อแบบห้องก่อน', () => {
    expect(bedroomsOf(marina)).toBe(1);
    expect(bedroomsOf({ Type: 'Studio' })).toBe(0);
    expect(bedroomsOf({ Type: '2 Bedroom' })).toBe(2);
  });

  it('ชื่อไม่บอกอะไรก็ใช้ค่าที่แนบมากับห้อง', () => {
    expect(bedroomsOf(loveit)).toBe(1);
    expect(bedroomsOf(loveitStudio)).toBe(0);
  });

  it('ชื่อชนะค่าที่แนบมา', () => {
    expect(bedroomsOf({ Type: 'Studio', Bedrooms: 2 })).toBe(0);
  });

  it('ไม่รู้ก็คือไม่รู้ ไม่เดาเป็น 0', () => {
    expect(bedroomsOf({ Type: 'A · TYPE 003' })).toBeNull();
    expect(bedroomsOf({})).toBeNull();
  });
});

describe('matchesBedroomFilter', () => {
  it('All ผ่านหมด', () => {
    expect(matchesBedroomFilter({ Type: 'A · TYPE 003' }, 'All')).toBe(true);
  });

  it('กรองห้อง LOVEIT ที่ชื่อแบบไม่บอกจำนวนห้องนอนได้', () => {
    expect(matchesBedroomFilter(loveitStudio, 'Studio')).toBe(true);
    expect(matchesBedroomFilter(loveitStudio, '1 Bed')).toBe(false);
    expect(matchesBedroomFilter(loveit, '1 Bed')).toBe(true);
    expect(matchesBedroomFilter({ ...loveit, Bedrooms: 2 }, '2 Beds')).toBe(true);
  });

  it('โครงการที่ตั้งชื่อเป็นคำยังได้ผลเดิม', () => {
    expect(matchesBedroomFilter(marina, '1 Bed')).toBe(true);
    expect(matchesBedroomFilter(marina, 'Studio')).toBe(false);
  });

  it('ห้องที่ไม่รู้จำนวนห้องนอนไม่ผ่านตัวกรอง', () => {
    expect(matchesBedroomFilter({ Type: 'ROBBY' }, 'Studio')).toBe(false);
  });
});

describe('searchTextOf', () => {
  it('มีทั้งรหัสห้องและตึก+รหัสห้อง', () => {
    expect(searchTextOf(marina).split('|')).toContain('1203');
    expect(searchTextOf(marina).split('|')).toContain('a1203');
  });
});

describe('filterRoomsBySearch', () => {
  const rooms = [loveit, loveitStudio, marina];

  it('ค้นรหัสห้องเจอ', () => {
    expect(filterRoomsBySearch(rooms, 'A819')).toEqual([loveit]);
    expect(filterRoomsBySearch(rooms, '819')).toEqual([loveit]);
  });

  it('ค้นห้องที่เก็บรหัสไม่มีตัวตึก ด้วยตึก+รหัสก็เจอ', () => {
    expect(filterRoomsBySearch(rooms, 'A1203')).toEqual([marina]);
  });

  it('ค้นชื่อแบบห้องตามแผ่นเจอ', () => {
    expect(filterRoomsBySearch(rooms, 'type 003')).toEqual([loveit]);
  });

  it('ค้นคำว่า studio เจอห้อง LOVEIT ที่ชื่อแบบไม่มีคำนี้', () => {
    expect(filterRoomsBySearch(rooms, 'studio')).toEqual([loveitStudio]);
  });

  it('ค้น 1 bed เป็นวลีเดียว ไม่ใช่คำว่า 1 ที่ลากทุกห้องมา', () => {
    expect(filterRoomsBySearch(rooms, '1 bed')).toEqual([loveit, marina]);
  });

  it('พิมพ์หลายรหัสห้องได้ทุกห้องที่ตรง', () => {
    expect(filterRoomsBySearch(rooms, 'A819, 1203')).toEqual([loveit, marina]);
  });

  it('ไม่ใส่คำค้นคืนทุกห้อง', () => {
    expect(filterRoomsBySearch(rooms, '   ')).toEqual(rooms);
  });
});
