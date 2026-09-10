import { describe, expect, it } from 'vitest';
import { stripThai } from './i18n';

describe('stripThai (EN mode)', () => {
  it('keeps the English half of "EN / ไทย" labels, including trailing colons', () => {
    expect(stripThai('QUOTATION / ใบเสนอราคา')).toBe('QUOTATION');
    expect(stripThai('CUSTOMER / ชื่อลูกค้า :')).toBe('CUSTOMER :');
    expect(stripThai('Project / โครงการ:')).toBe('Project:');
    expect(stripThai('SQM / ขนาด ตร.ม.:')).toBe('SQM:');
    expect(stripThai('after 14 days / 14 วัน')).toBe('after 14 days');
    expect(stripThai('Common fee 50 B/sqm / ค่าส่วนกลาง')).toBe('Common fee 50 B/sqm');
    expect(stripThai('SPECIAL PROMOTIONS & PRIVILEGES / โปรโมชันพิเศษและของแถม :')).toBe('SPECIAL PROMOTIONS & PRIVILEGES :');
    expect(stripThai('Hereby, both parties agree with these conditions. / ทั้งสองฝ่ายตกลงยอมรับเงื่อนไข')).toBe('Hereby, both parties agree with these conditions.');
  });
  it('handles parenthesised translations both ways', () => {
    expect(stripThai('(Actual Selling Price / ราคาเสนอขายจริง)')).toBe('(Actual Selling Price)');
    expect(stripThai('(1% of selling price, one time / จ่ายวันโอน)')).toBe('(1% of selling price, one time)');
    expect(stripThai('Create Quotation (สร้างใบเสนอราคา)')).toBe('Create Quotation');
    expect(stripThai('Open Project (เข้าสู่โครงการ)')).toBe('Open Project');
    expect(stripThai('Create Lead (สร้าง Lead)')).toBe('Create Lead');
    expect(stripThai('Select All (ตึก A-D)')).toBe('Select All (A-D)');
    expect(stripThai('ห้องไม่ว่าง (Room not available)')).toBe('Room not available');
    expect(stripThai('Agency ไม่มีสิทธิ์ขาย (Agency not authorized)')).toBe('Agency not authorized');
    expect(stripThai('ชื่อลูกค้า (Customer Name)')).toBe('Customer Name');
    expect(stripThai('4. Building Access / เลือกตึกที่อนุญาต (ตึก A, B, C, D)')).toBe('4. Building Access (A, B, C, D)');
    expect(stripThai('Special Price / ราคาพิเศษ (net)')).toBe('Special Price (net)');
    expect(stripThai('Quota ต่างชาติเต็ม (Foreign Quota full)')).toBe('Foreign Quota full');
  });
  it('leaves English-only text untouched', () => {
    expect(stripThai('Selling Price')).toBe('Selling Price');
    expect(stripThai('Clear All (All Buildings)')).toBe('Clear All (All Buildings)');
  });
});
