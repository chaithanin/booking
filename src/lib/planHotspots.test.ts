import { describe, expect, it } from 'vitest';
import type { Room } from '../types';
import { findCoord, unitPlanHotspots } from './planHotspots';
import { LOVEIT_MAP, LUMINA_MAP } from '../constants';
import { MARINA_MAP, MARINA_PLANS } from '../marina';
import { OLYMPUS_MAP } from '../olympus';

const r = (Project: string, Building: string, Floor: string, Room: string): Room => ({ Project, Building, Floor, Room, Status: 'Available' } as Room);

describe('unitPlanHotspots', () => {
  const d4 = Object.keys(LOVEIT_MAP.D['4']);
  const rooms = [
    ...d4.map((k) => r('LOVEIT', 'D', '4', k)),
    r('LOVEIT', 'D', '5', 'D501'),
    r('LOVEIT', 'A', '4', 'A401'),
    r('CITY GARDEN TOWER', 'D', '4', 'D401'),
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
    expect(h.some((x) => x.room.Project === 'CITY GARDEN TOWER' || x.room.Floor === '5' || x.room.Building === 'A')).toBe(false);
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
});
