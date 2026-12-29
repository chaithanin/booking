import { describe, expect, it } from 'vitest';
import type { Room } from '../types';
import { findCoord, unitPlanHotspots } from './planHotspots';
import { LOVEIT_MAP, LUMINA_MAP } from '../constants';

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
