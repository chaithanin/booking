import { describe, expect, it } from 'vitest';
import type { Room } from '../../types';
import { buildGenericPriceReport, buildingLabel, compareCodes, MAX_ROWS_PER_PAGE, paginate, roomsOfProject, sizeUnitFor } from './generic';
import { reportFileName } from './meta';
import { REPORT_PROJECTS, reportProjectOf } from './projects';

const base = (over: Partial<Room>): Room => ({
  Project: 'Project LUMINA', Building: 'HOUSE', Floor: '', Room: 'L1', Status: 'Available', Size: '56.00 SQ.W', View: '', Price: 0,
  PriceTC: 9000000, PriceTQ: 9000000, PriceFQ: 9500000, Type: '2 Bedroom', LastUpdate: '', Note: '', SizeValue: 56, Bedrooms: 2, ...over,
});

describe('reportProjectOf', () => {
  it('maps project names to report projects', () => {
    expect(reportProjectOf({ Project: 'Project LOVEIT' })).toBe('loveit');
    expect(reportProjectOf({ Project: 'Project LUMINA' })).toBe('lumina');
    expect(reportProjectOf({ Project: 'MARINA GOLDEN BAY VICTORIA' })).toBe('marina');
    expect(reportProjectOf({ Project: 'OLYMPUS CITY GARDEN' })).toBe('olympus');
    expect(reportProjectOf({ Project: 'HARMONIA CITY GARDEN' })).toBe('harmonia');
    expect(reportProjectOf({ Project: 'CITY GARDEN TOWER' })).toBeNull();
  });
});

describe('helpers', () => {
  it('sorts codes numerically', () => {
    expect(['A10', 'A9', 'A100', 'A2'].sort(compareCodes)).toEqual(['A2', 'A9', 'A10', 'A100']);
    expect(['L10', 'L2', 'L1'].sort(compareCodes)).toEqual(['L1', 'L2', 'L10']);
  });
  it('strips the word Building from building names', () => {
    expect(buildingLabel('BUILDING A')).toBe('A');
    expect(buildingLabel('Apollo')).toBe('Apollo');
    expect(buildingLabel(undefined)).toBe('');
  });
  it('paginates evenly without a stub last page', () => {
    expect(paginate([1, 2, 3])).toEqual([[1, 2, 3]]);
    const pages = paginate(Array.from({ length: 27 }, (_, i) => i));
    expect(pages.map((p) => p.length)).toEqual([14, 13]);
    expect(paginate(Array.from({ length: 69 }, (_, i) => i)).every((p) => p.length <= MAX_ROWS_PER_PAGE)).toBe(true);
  });
  it('uses sq.w for houses unless the size says square metres', () => {
    expect(sizeUnitFor(REPORT_PROJECTS.lumina, [{ Size: '56.00 SQ.W' }])).toBe('sq.w');
    expect(sizeUnitFor(REPORT_PROJECTS.lumina, [{ Size: '56' }])).toBe('sq.w');
    expect(sizeUnitFor(REPORT_PROJECTS.lumina, [{ Size: '120 sqm' }])).toBe('m²');
    expect(sizeUnitFor(REPORT_PROJECTS.marina, [{ Size: '26 SQM' }])).toBe('m²');
  });
});

describe('buildGenericPriceReport — Lumina (houses)', () => {
  const houses = Array.from({ length: 69 }, (_, i) => base({ Room: `L${i + 1}`, Status: i % 10 === 0 ? 'Booked' : 'Available' }));
  const r = buildGenericPriceReport(houses, 'lumina');

  it('splits 69 houses over pages with the site plan on every page', () => {
    expect(r.floors.length).toBe(3);
    expect(r.floors.every((f) => f.rows.length <= MAX_ROWS_PER_PAGE)).toBe(true);
    expect(r.floors.every((f) => f.planImage === '/LUMINA/Lumina.jpg' && f.plan === null)).toBe(true);
    expect(r.floors.reduce((n, f) => n + f.rows.length, 0)).toBe(69);
    expect(r.floors[0].title).toBe('Houses L1–L23');
    expect(r.floors[0].sizeUnit).toBe('sq.w');
  });
  it('counts sold houses and hides their prices', () => {
    expect(r).toMatchObject({ units: 69, sold: 7, available: 62 });
    const first = r.floors[0].rows[0];
    expect(first).toMatchObject({ code: 'L1', sold: true, tq: null, fq: null });
    expect(r.floors[0].rows[1]).toMatchObject({ code: 'L2', sold: false, tq: 9000000, fq: 9500000 });
  });
  it('orders houses numerically', () => {
    const codes = r.floors.flatMap((f) => f.rows.map((x) => (x.kind === 'unit' ? x.code : '')));
    expect(codes.slice(0, 3)).toEqual(['L1', 'L2', 'L3']);
    expect(codes[9]).toBe('L10');
  });
});

describe('buildGenericPriceReport — condos', () => {
  const mk = (b: string, floor: number, room: string, over: Partial<Room> = {}) =>
    base({ Project: 'OLYMPUS CITY GARDEN', Building: b, Floor: String(floor), Room: room, Size: '35 SQM', SizeValue: 35, Bedrooms: 1, ...over });

  it('groups by building and floor, one page each', () => {
    const r = buildGenericPriceReport([mk('Apollo', 2, 'A201'), mk('Apollo', 1, 'A101'), mk('BUILDING B', 1, 'B101'), mk('Apollo', 1, 'A102')], 'olympus');
    expect(r.floors.map((f) => f.title)).toEqual(['Building Apollo – Floor 1', 'Building Apollo – Floor 2', 'Building B – Floor 1']);
    expect(r.floors[0].rows.map((x) => (x.kind === 'unit' ? x.code : ''))).toEqual(['A101', 'A102']);
    expect(r.floors[0].planImage).toBeUndefined();
    expect(r.floors[0].sizeUnit).toBe('m²');
  });
  it('filters by building', () => {
    const rooms = [mk('A', 1, 'A101'), mk('B', 1, 'B101')];
    expect(buildGenericPriceReport(rooms, 'olympus', { buildings: ['B'] }).floors.map((f) => f.building)).toEqual(['B']);
  });
  it('ignores other projects and blank room codes', () => {
    const rooms = [mk('A', 1, 'A101'), mk('A', 1, ''), base({ Project: 'Project LOVEIT', Room: 'A101' })];
    expect(roomsOfProject(rooms, 'olympus')).toHaveLength(2);
    expect(buildGenericPriceReport(rooms, 'olympus').units).toBe(1);
  });
  it('merges a run of lobby rows and keeps them out of the unit count', () => {
    const r = buildGenericPriceReport([mk('A', 1, 'A101', { Type: 'Lobby' }), mk('A', 1, 'A102', { Type: 'Lobby' }), mk('A', 1, 'A103')], 'olympus');
    expect(r.floors[0].rows[0]).toEqual({ kind: 'lobby', label: 'A101–A102' });
    expect(r.units).toBe(1);
  });
  it('shows 2 decimals only when some price has them', () => {
    expect(buildGenericPriceReport([mk('A', 1, 'A101', { PriceFQ: 1000000.5 })], 'olympus').floors[0].decimals).toBe(true);
    expect(buildGenericPriceReport([mk('A', 1, 'A101')], 'olympus').floors[0].decimals).toBe(false);
  });
  it('gives Marina floors the existing floor plan image', () => {
    const r = buildGenericPriceReport([base({ Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'A', Floor: '16', Room: '1601', Size: '30 SQM' })], 'marina');
    expect(r.floors[0].planImage).toMatch(/^\/MARINA\/F.+\.jpg$/);
  });
});

describe('file names', () => {
  it('names the file after the project', () => {
    const d = new Date('2026-12-20T05:00:00Z');
    expect(reportFileName({ generatedAt: d, buildings: ['A', 'B', 'C', 'D'] })).toBe('Love It Price by Floor A-D 20-Dec-26.docx');
    expect(reportFileName({ generatedAt: d, buildings: [], project: REPORT_PROJECTS.lumina }, 'pdf')).toBe('Lumina Price List 20-Dec-26.pdf');
    expect(reportFileName({ generatedAt: d, buildings: ['Apollo'], project: REPORT_PROJECTS.olympus }, 'pdf')).toBe('Olympus City Garden Price by Floor Apollo 20-Dec-26.pdf');
  });
});
