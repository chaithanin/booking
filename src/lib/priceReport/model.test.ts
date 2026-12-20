import { describe, expect, it } from 'vitest';
import type { Room } from '../../types';
import { buildPriceReport, floorNotes, formatPlanPrice, formatTablePrice, isLobby, parseRoomNumber, planGroupFor, planTypeLabel, roomSqm, roomTypeLabel } from './model';
import { reportFileName, textOn } from './meta';

const room = (over: Partial<Room>): Room => ({
  Project: 'Project LOVEIT', Building: 'Building A', Floor: '1', Room: 'A101', Status: 'Available', Size: '26SQM', View: '', Price: 0,
  PriceTC: 2651220, PriceTQ: 2651220, PriceFQ: 3052920, Type: 'A · TYPE 002', LastUpdate: '', Note: '', SizeValue: 26, Bedrooms: 0, ...over,
});

describe('price by floor model', () => {
  it('has a plan with a tag for every floor of buildings A–D', () => {
    for (const b of ['A', 'B', 'C', 'D'] as const) for (let f = 1; f <= 8; f++) expect(planGroupFor(b, f), `${b}${f}`).not.toBeNull();
    expect(Object.keys(planGroupFor('A', 3)!.tags)).toHaveLength(24);
    expect(Object.keys(planGroupFor('D', 1)!.tags)).not.toContain('16');
  });

  it('shows every status other than Available as SOLD without prices', () => {
    const r = buildPriceReport([
      room({ Room: 'A101' }),
      room({ Room: 'A102', Status: 'Booked' }),
      room({ Room: 'A103', Status: 'Pending' }),
      room({ Room: 'A110', Status: 'Waiting Payment' }),
      room({ Room: 'A111', Status: 'Reserved' }),
    ]);
    const rows = r.floors[0].rows.filter((x) => x.kind === 'unit');
    expect(rows.map((x) => x.kind === 'unit' && x.sold)).toEqual([false, true, true, true, true]);
    expect(rows[1]).toMatchObject({ tq: null, fq: null });
    expect(rows[0]).toMatchObject({ code: 'A101', tq: 2651220, fq: 3052920, type: 'Studio', onPlan: true });
    expect(r).toMatchObject({ units: 5, sold: 4, available: 1 });
  });

  it('merges lobby rooms into one row and keeps order', () => {
    const lobby = (n: number) => room({ Room: `A10${n}`, Type: 'Lobby', Size: '0SQM', SizeValue: 0 });
    const r = buildPriceReport([room({ Room: 'A110' }), lobby(4), lobby(5), lobby(9), room({ Room: 'A103', Bedrooms: 2, SizeValue: 58 })]);
    expect(r.floors[0].rows.map((x) => (x.kind === 'lobby' ? `L${x.label}` : x.code))).toEqual(['A103', 'L104–109', 'A110']);
  });

  it('handles combined units, off-plan units, other buildings and projects', () => {
    const r = buildPriceReport([
      room({ Building: 'Building A', Floor: '8', Room: 'A819-820', Status: 'Booked', SizeValue: 71.44 }),
      room({ Building: 'D', Floor: '1', Room: 'D116' }),
      room({ Building: 'Building E', Room: 'E101' }),
    ]);
    expect(r.floors.map((f) => `${f.building}${f.floor}`)).toEqual(['A8', 'D1']);
    expect(r.floors[0].rows[0]).toMatchObject({ code: 'A819–820', suffix: '19', onPlan: true });
    expect(floorNotes(r.floors[0])).toEqual(['819–820 is one combined unit of 71.44 m².']);
    expect(r.floors[1].rows[0]).toMatchObject({ code: 'D116', onPlan: false });
    expect(floorNotes(r.floors[1])).toEqual(['Not shown on the floor plan: D116.']);
  });

  it('filters by building and uses 2 decimals only when a price has satang', () => {
    const rooms = [room({ Building: 'C', Floor: '7', Room: 'C701', PriceTQ: 3078361, PriceFQ: 3596821.8 }), room({ Room: 'A101' })];
    const r = buildPriceReport(rooms, ['C']);
    expect(r.floors).toHaveLength(1);
    expect(r.floors[0].decimals).toBe(true);
    expect(formatTablePrice(3596821.8, true)).toBe('3,596,821.80');
    expect(formatTablePrice(2651220, false)).toBe('2,651,220');
    expect(formatPlanPrice(3596821.8)).toBe('3,596,822');
    expect(buildPriceReport(rooms, ['A']).floors[0].decimals).toBe(false);
  });

  it('reads sizes, types and room numbers', () => {
    expect(roomSqm({ Size: '71.44SQM', SizeValue: 0 })).toBe(71.44);
    expect(roomSqm({ Size: '', SizeValue: 0 })).toBeNull();
    expect(isLobby({ Type: 'Lobby', Size: '0SQM', SizeValue: 0 })).toBe(true);
    expect(roomTypeLabel({ Type: 'x', Bedrooms: 1 })).toBe('1 Bedroom');
    expect(roomTypeLabel({ Type: '2Bedroom', Bedrooms: undefined })).toBe('2 Bedroom');
    expect(parseRoomNumber('B408-409')).toEqual({ first: 408, last: 409 });
    expect(planTypeLabel({ kind: 'unit', code: 'A118', suffix: '18', sqm: 30, type: '1 Bedroom', tq: 1, fq: 1, sold: false, color: '', onPlan: true })).toBe('1 Bed · 30 m²');
  });

  it('names files and picks readable text colours', () => {
    expect(reportFileName({ generatedAt: new Date('2026-12-20T03:00:00Z'), buildings: ['A', 'B', 'C', 'D'] })).toBe('Love It Price by Floor A-D 20-Dec-26.docx');
    expect(textOn('AC4BAC')).toBe('FFFFFF');
    expect(textOn('F7F2C4')).toBe('222222');
  });
});
