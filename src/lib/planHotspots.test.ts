import { describe, expect, it } from 'vitest';
import type { Room } from '../types';
import { findCoord, unitPlanHotspots } from './planHotspots';
import { LOVEIT_MAP, LUMINA_MAP } from '../constants';
import { MARINA_MAP, MARINA_PLANS } from '../marina';
import { OLYMPUS_MAP } from '../olympus';
import { CLOUD_MAP } from './cloudPlanMap';
import { TROPICANA_MAP } from './tropicanaPlanMap';
import { PARADISE_MAP } from './paradisePlanMap';

const r = (Project: string, Building: string, Floor: string, Room: string): Room => ({ Project, Building, Floor, Room, Status: 'Available' } as Room);

describe('unitPlanHotspots', () => {
  const d4 = Object.keys(LOVEIT_MAP.D['4']);
  const rooms = [
    ...d4.map((k) => r('LOVEIT', 'D', '4', k)),
    r('LOVEIT', 'D', '5', 'D501'),
    r('LOVEIT', 'A', '4', 'A401'),
    r('CITY GARDEN PATTAYA', 'A', '4', 'A401'),
  ];
  it('floor plan: only units of the same building and floor, at their map coordinates', () => {
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.length).toBe(d4.length);
    expect(h.every((x) => x.room.Building === 'D' && x.room.Floor === '4' && x.room.Project === 'LOVEIT')).toBe(true);
    const one = h.find((x) => x.room.Room === d4[0])!;
    expect(one.x).toBe(LOVEIT_MAP.D['4'][d4[0]].x);
    expect(one.y).toBe(LOVEIT_MAP.D['4'][d4[0]].y);
  });
  it('does not leak another project or floor onto the plan', () => {
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.some((x) => x.room.Project === 'CITY GARDEN PATTAYA' || x.room.Floor === '5' || x.room.Building === 'A')).toBe(false);
  });
  it('Love It master plan has no unit positions, so no hotspots', () => {
    expect(unitPlanHotspots(rooms[0], rooms, 'master')).toEqual([]);
  });
  it('Lumina house plan: houses are clickable on the (single) plan image', () => {
    const houses = Object.keys(LUMINA_MAP).map((k) => r('Project LUMINA', 'LUMINA', '1', k));
    const h = unitPlanHotspots(houses[0], houses, 'master');
    expect(h.length).toBe(houses.length);
  });
  it('projects without coordinates and empty room lists give no hotspots', () => {
    expect(unitPlanHotspots(rooms[rooms.length - 1], rooms, 'floor')).toEqual([]);
    expect(unitPlanHotspots(rooms[0], [], 'floor')).toEqual([]);
    expect(unitPlanHotspots(rooms[0], undefined, 'floor')).toEqual([]);
  });
  it('findCoord matches by code, ignoring punctuation and spacing', () => {
    expect(findCoord(LOVEIT_MAP.D['4'], d4[0])).toBe(LOVEIT_MAP.D['4'][d4[0]]);
    expect(findCoord(LOVEIT_MAP.D['4'], `${d4[0][0]} ${d4[0].slice(1)}`)).toBe(LOVEIT_MAP.D['4'][d4[0]]);
    expect(findCoord(LOVEIT_MAP.D['4'], 'ZZZ')).toBeUndefined();
  });
});

describe('Olympus and Marina plans', () => {
  const oly = (Room: string, Floor: string, Building = 'APOLLO'): Room => ({ Project: 'OLYMPUS CITY GARDEN', Building, Floor, Room, Status: 'Available' } as Room);
  const mar = (Room: string, Floor: string): Room => ({ Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'MARINA', Floor, Room, Status: 'Available' } as Room);

  it('Olympus: circles for the units of the same building and floor, at the building map positions', () => {
    const rooms = [oly('A501', '5'), oly('A502', '5'), oly('A601', '6'), oly('C501', '5', 'CORSICA')];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.map((x) => x.room.Room).sort()).toEqual(['A501', 'A502']);
    const a = h.find((x) => x.room.Room === 'A501')!;
    expect(a.x).toBe(OLYMPUS_MAP.APOLLO['01'].x);
    expect(a.y).toBe(OLYMPUS_MAP.APOLLO['01'].y);
  });

  it('Marina: circles for the units of the same floor using that floor\'s plan', () => {
    const plan = MARINA_PLANS.find((p) => Object.keys(MARINA_MAP[p.key] || {}).length > 0 && p.from === p.to)
      ?? MARINA_PLANS.find((p) => Object.keys(MARINA_MAP[p.key] || {}).length > 0)!;
    const floor = String(plan.from);
    const unit = Object.keys(MARINA_MAP[plan.key])[0];
    const rooms = [mar(`${floor}${unit}`, floor), mar(`${Number(floor) + 100}${unit}`, String(Number(floor) + 100))];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.length).toBe(1);
    expect(h[0].x).toBe(MARINA_MAP[plan.key][unit].x);
  });

  it('Marina master plan has no circles (no positions for the picture shown)', () => {
    expect(unitPlanHotspots(mar('927', '9'), [mar('927', '9')], 'master')).toEqual([]);
  });

  it('Harmonia: circles for every building\'s units of the same floor, on the plan picture that has positions', () => {
    const hm = (Room: string, Floor: string, Building: string): Room => ({ Project: 'HARMONIA CITY GARDEN', Building, Floor, Room, Status: 'Available' } as Room);
    const rooms = [hm('D509', '5', 'DIAMOND'), hm('A501', '5', 'APUS'), hm('B515', '5', 'BELLA'), hm('D609', '6', 'DIAMOND')];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.map((x) => x.room.Room).sort()).toEqual(['A501', 'B515', 'D509']);
    expect(h.every((x) => x.x > 0 && x.x < 100 && x.y > 0 && x.y < 100)).toBe(true);
    expect(unitPlanHotspots(rooms[0], rooms, 'master')).toEqual([]);
  });

  it('City Garden Tower: circles for the same floor\'s units on the plan picture of that floor range', () => {
    const tw = (Room: string, Floor: string): Room => ({ Project: 'CITY GARDEN TOWER', Building: 'TOWER', Floor, Room, Status: 'Available' } as Room);
    const rooms = [tw('1204', '12'), tw('1216', '12'), tw('1301', '13'), tw('1206', '12'), tw('1230', '12')];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    // 12 (ช่วงชั้น 11-18) มีป้ายครบ 01-22; ยูนิต 30 ไม่มีป้ายบนแปลน; ชั้น 13 ไม่ใช่ชั้นเดียวกัน
    expect(h.map((x) => x.room.Room).sort()).toEqual(['1204', '1206', '1216']);
    expect(h.every((x) => x.x > 0 && x.x < 100 && x.y > 0 && x.y < 100)).toBe(true);
    // ชั้น 26: ยูนิต 01 / 03 ไม่มีป้าย (เป็นระเบียง) → ไม่มีจุด; ชั้น 3 (พื้นที่ส่วนกลาง) ไม่มีจุดเลย
    const f26 = [tw('2601', '26'), tw('2604', '26')];
    expect(unitPlanHotspots(f26[0], f26, 'floor').map((x) => x.room.Room)).toEqual(['2604']);
    const f3 = [tw('301', '3')];
    expect(unitPlanHotspots(f3[0], f3, 'floor')).toEqual([]);
    expect(unitPlanHotspots(rooms[0], rooms, 'master')).toEqual([]);
  });

  it('Pratumnak: both buildings of the floor-range plan; unit key = building letter + unit (B810 → B10)', () => {
    const pm = (Room: string, Floor: string): Room => ({ Project: 'CITY GARDEN PRATUMNAK', Building: Room[0], Floor, Room, Status: 'Available' } as Room);
    const rooms = [pm('B810', '8'), pm('A801', '8'), pm('A804', '8'), pm('B510', '5'), pm('A811', '8')];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    // ชั้น 8 (แปลน 6-8): A04 ไม่มีป้าย (รวมกับ A05) · ชั้น 5 ไม่ใช่ชั้นเดียวกัน
    expect(h.map((x) => x.room.Room).sort()).toEqual(['A801', 'A811', 'B810']);
    expect(h.every((x) => x.x > 0 && x.x < 100 && x.y > 0 && x.y < 100)).toBe(true);
    // ชั้น 1: ป้าย A103-A108 / B101-B108 · ไม่มี A101/A102
    const f1 = [pm('A101', '1'), pm('A103', '1'), pm('B108', '1')];
    expect(unitPlanHotspots(f1[1], f1, 'floor').map((x) => x.room.Room).sort()).toEqual(['A103', 'B108']);
    expect(unitPlanHotspots(rooms[0], rooms, 'master')).toEqual([]);
  });
});

describe('The Cloud plans', () => {
  const cm = (Room: string, Floor: string): Room => ({ Project: 'THE CLOUD PATTAYA', Building: 'A', Floor, Room, Status: 'Available' } as Room);
  it('floors 3-9 share one plan: unit key = last two digits; only units printed on the plan get a circle', () => {
    const rooms = [cm('512', '5'), cm('501', '5'), cm('508', '5'), cm('513', '5'), cm('612', '6')];
    const h = unitPlanHotspots(rooms[0], rooms, 'floor');
    expect(h.map((x) => x.room.Room).sort()).toEqual(['501', '508', '512']);
    expect(h.every((x) => x.x > 0 && x.x < 100 && x.y > 0 && x.y < 100)).toBe(true);
  });
  it('upper floors only have the units printed on their own plan (floor 16: 1-5)', () => {
    const rooms = [cm('1601', '16'), cm('1605', '16'), cm('1607', '16'), cm('1612', '16')];
    expect(unitPlanHotspots(rooms[0], rooms, 'floor').map((x) => x.room.Room).sort()).toEqual(['1601', '1605']);
  });
  it('penthouse floor 20: units 1 and 2', () => {
    const rooms = [cm('2001', '20'), cm('2002', '20'), cm('2003', '20')];
    expect(unitPlanHotspots(rooms[0], rooms, 'floor').map((x) => x.room.Room).sort()).toEqual(['2001', '2002']);
  });
  it('every plan file has coordinates inside the picture', () => {
    for (const unitMap of Object.values(CLOUD_MAP)) for (const c of Object.values(unitMap)) {
      expect(c.x).toBeGreaterThan(30); expect(c.x).toBeLessThan(95); expect(c.y).toBeGreaterThan(15); expect(c.y).toBeLessThan(90);
    }
  });
});

describe('Tropicana plans', () => {
  const tm = (Room: string, Floor: string): Room => ({ Project: 'TROPICANA', Building: 'A', Floor, Room, Status: 'Available' } as Room);
  it('one plan per floor: unit key = last two digits; only that floor\'s units', () => {
    const rooms = [tm('209', '2'), tm('219', '2'), tm('309', '3'), tm('225', '2')];
    expect(unitPlanHotspots(rooms[0], rooms, 'floor').map((x) => x.room.Room).sort()).toEqual(['209', '219']);
  });
  it('floor 1 has no unit 01, 16, 23 or 24', () => {
    const rooms = [tm('101', '1'), tm('109', '1'), tm('116', '1'), tm('123', '1'), tm('122', '1')];
    expect(unitPlanHotspots(rooms[1], rooms, 'floor').map((x) => x.room.Room).sort()).toEqual(['109', '122']);
  });
  it('every floor has coordinates inside the picture', () => {
    expect(Object.keys(TROPICANA_MAP)).toHaveLength(8);
    for (const unitMap of Object.values(TROPICANA_MAP)) for (const c of Object.values(unitMap)) {
      expect(c.x).toBeGreaterThan(5); expect(c.x).toBeLessThan(95); expect(c.y).toBeGreaterThan(5); expect(c.y).toBeLessThan(70);
    }
  });
});

describe('Paradise plans', () => {
  const pr = (Room: string, Floor: string): Room => ({ Project: 'PARADISE', Building: 'A', Floor, Room, Status: 'Available' } as Room);
  it('unit key = last two digits; only that floor\'s units get a circle', () => {
    const rooms = [pr('204', '2'), pr('207', '2'), pr('304', '3'), pr('208', '2')];
    expect(unitPlanHotspots(rooms[0], rooms, 'floor').map((x) => x.room.Room).sort()).toEqual(['204', '207']);
  });
  it('floor 7 has units 02-06 only', () => {
    expect(Object.keys(PARADISE_MAP['7'])).toEqual(['02', '03', '04', '05', '06']);
  });
  it('every floor has coordinates inside the picture', () => {
    expect(Object.keys(PARADISE_MAP)).toHaveLength(7);
    for (const unitMap of Object.values(PARADISE_MAP)) for (const c of Object.values(unitMap)) {
      expect(c.x).toBeGreaterThan(5); expect(c.x).toBeLessThan(95); expect(c.y).toBeGreaterThan(5); expect(c.y).toBeLessThan(75);
    }
  });
});
