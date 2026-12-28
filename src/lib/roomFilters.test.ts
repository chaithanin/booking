import { describe, it, expect } from 'vitest';
import {
  EMPTY_FILTERS, applyRoomFilters, countActiveFilters, isEmptyFilters, matchesBeds, mergeFilters, parseSmartQuery, type FilterableRoom, type RoomFilters,
} from './roomFilters';

const room = (o: Partial<FilterableRoom> & Record<string, unknown>): FilterableRoom & Record<string, unknown> => ({
  Room: '101', Building: 'A', Type: 'Studio', Status: 'Available', Quota: 'TC', Price: 2_000_000, SizeValue: 25, Project: 'LOVEIT', ...o,
});
const rooms = [
  room({ Room: '101', Type: 'Studio', Price: 2_000_000, Quota: 'TC', SizeValue: 25 }),
  room({ Room: '102', Type: '1 Bedroom', Price: 3_200_000, Quota: 'FQ', SizeValue: 35 }),
  room({ Room: '103', Type: '2 Bedroom', Price: 4_900_000, Quota: 'TQ', SizeValue: 60 }),
  room({ Room: '104', Type: '3 Bedroom', Price: 7_500_000, Quota: 'FQ', SizeValue: 110 }),
  room({ Room: '105', Type: '2 Bedroom', Price: 4_000_000, Quota: 'FQ', SizeValue: 58, Status: 'Booked' }),
];
const f = (o: Partial<RoomFilters>): RoomFilters => ({ ...EMPTY_FILTERS, ...o });
const codes = (r: FilterableRoom[]) => r.map((x) => x.Room);

describe('applyRoomFilters', () => {
  it('ไม่ตั้งตัวกรอง = ได้ห้องเดิมทั้งหมด (คืนอาร์เรย์เดิม)', () => {
    expect(applyRoomFilters(rooms, EMPTY_FILTERS)).toBe(rooms);
    expect(isEmptyFilters(EMPTY_FILTERS)).toBe(true);
  });
  it('ช่วงราคา รวมค่าขอบ และตัดห้องที่ไม่ว่าง (ไม่มีราคาให้เทียบ)', () => {
    expect(codes(applyRoomFilters(rooms, f({ priceMax: 3_200_000 })))).toEqual(['101', '102']);
    expect(codes(applyRoomFilters(rooms, f({ priceMin: 3_000_000, priceMax: 5_000_000 })))).toEqual(['102', '103']);
    expect(codes(applyRoomFilters(rooms, f({ priceMin: 5_000_000 })))).toEqual(['104']);
  });
  it('ชนิดห้องเลือกได้หลายแบบ และ 3+ รวมสามห้องนอนขึ้นไป', () => {
    expect(codes(applyRoomFilters(rooms, f({ beds: [0, 2] })))).toEqual(['101', '103', '105']);
    expect(codes(applyRoomFilters(rooms, f({ beds: [3] })))).toEqual(['104']);
  });
  it('โควตาไทย = TC/TQ, ต่างชาติ = FQ', () => {
    expect(codes(applyRoomFilters(rooms, f({ quota: 'Thai' })))).toEqual(['101', '103']);
    expect(codes(applyRoomFilters(rooms, f({ quota: 'Foreign' })))).toEqual(['102', '104', '105']);
  });
  it('ขนาด ตร.ม.', () => {
    expect(codes(applyRoomFilters(rooms, f({ areaMin: 30, areaMax: 60 })))).toEqual(['102', '103', '105']);
  });
  it('ใช้หลายตัวพร้อมกัน (ตัดกัน): 2 ห้องนอน ไม่เกิน 5M ต่างชาติ → ไม่เจอ (ห้อง FQ 2BR ขายแล้ว)', () => {
    expect(applyRoomFilters(rooms, f({ beds: [2], priceMax: 5_000_000, quota: 'Foreign' }))).toEqual([]);
    expect(codes(applyRoomFilters(rooms, f({ beds: [2], priceMax: 5_000_000 })))).toEqual(['103']);
  });
  it('โครงการ City Garden ตัดสินราคาตามโควตาของห้อง (PriceFQ / PriceTC)', () => {
    const cg = room({ Room: 'C1', Project: 'CITY GARDEN TOWER', Quota: 'FQ', Price: 0, PriceFQ: 3_900_000, PriceTC: 3_500_000 });
    expect(applyRoomFilters([cg], f({ priceMax: 3_600_000 }))).toEqual([]);
    expect(applyRoomFilters([cg], f({ priceMax: 3_900_000 }))).toHaveLength(1);
  });
  it('ห้องที่ไม่รู้ขนาด/จำนวนห้องนอน ไม่ผ่านเมื่อมีตัวกรองนั้น (ไม่เดา)', () => {
    const unknown = room({ Room: '999', Type: 'A · TYPE 009', Bedrooms: undefined, SizeValue: undefined, Size: '' });
    expect(matchesBeds(unknown, [1])).toBe(false);
    expect(applyRoomFilters([unknown], f({ areaMin: 20 }))).toEqual([]);
    expect(applyRoomFilters([unknown], f({ quota: 'Thai' }))).toHaveLength(1);
  });
  it('นับกลุ่มตัวกรองที่เปิดอยู่', () => {
    expect(countActiveFilters(EMPTY_FILTERS)).toBe(0);
    expect(countActiveFilters(f({ priceMin: 1, priceMax: 2, beds: [1], quota: 'Thai', areaMax: 50 }))).toBe(4);
  });
});

describe('mergeFilters', () => {
  it('ช่วงราคาแคบลง และโควตาที่ระบุทับ All', () => {
    const m = mergeFilters(f({ priceMin: 2_000_000, priceMax: 6_000_000, beds: [1, 2] }), { priceMax: 4_000_000, quota: 'Foreign', beds: [2] });
    expect(m).toMatchObject({ priceMin: 2_000_000, priceMax: 4_000_000, quota: 'Foreign', beds: [2] });
  });
});

describe('parseSmartQuery', () => {
  it('under / ไม่เกิน', () => {
    expect(parseSmartQuery('2 bed under 4m')).toMatchObject({ text: '2 bed', filters: { priceMax: 4_000_000 } });
    expect(parseSmartQuery('ไม่เกิน 3 ล้าน').filters.priceMax).toBe(3_000_000);
    expect(parseSmartQuery('< 2.5m').filters.priceMax).toBe(2_500_000);
  });
  it('over / ตั้งแต่', () => {
    expect(parseSmartQuery('over 5m').filters.priceMin).toBe(5_000_000);
    expect(parseSmartQuery('ตั้งแต่ 4 ล้าน').filters.priceMin).toBe(4_000_000);
  });
  it('ช่วงราคา', () => {
    expect(parseSmartQuery('paradise 3-5m')).toMatchObject({ text: 'paradise', filters: { priceMin: 3_000_000, priceMax: 5_000_000 } });
    expect(parseSmartQuery('5m to 3m').filters).toMatchObject({ priceMin: 3_000_000, priceMax: 5_000_000 });
    expect(parseSmartQuery('3-4 ล้าน').filters).toMatchObject({ priceMin: 3_000_000, priceMax: 4_000_000 });
  });
  it('โควตา', () => {
    expect(parseSmartQuery('foreign studio')).toMatchObject({ text: 'studio', filters: { quota: 'Foreign' } });
    expect(parseSmartQuery('thai 1 bed').filters.quota).toBe('Thai');
    expect(parseSmartQuery('ต่างชาติ').filters.quota).toBe('Foreign');
  });
  it('รหัสห้อง ชื่อโครงการ และ "2 bed" ไม่ถูกเข้าใจผิดเป็นราคา', () => {
    for (const q of ['819', 'A819 A820', '2 bed', '1bed', 'olympus', 'the cloud', 'marina golden bay', '2-3', 'ptn b603']) {
      const r = parseSmartQuery(q);
      expect(r.understood, q).toEqual([]);
      expect(r.text, q).toBe(q.toLowerCase());
    }
  });
  it('ประกอบกันได้ และบอกสิ่งที่เข้าใจ', () => {
    const r = parseSmartQuery('2 bed under 4m foreign');
    expect(r.text).toBe('2 bed');
    expect(r.filters).toMatchObject({ priceMax: 4_000_000, quota: 'Foreign' });
    expect(r.understood.map((u) => u.label)).toEqual(['≤ 4M', 'Foreign']);
  });
  it('คำค้นว่างหรือมีแต่ตัวกรอง → text ว่าง', () => {
    expect(parseSmartQuery('').text).toBe('');
    expect(parseSmartQuery('  under 4m  ').text).toBe('');
  });
});
