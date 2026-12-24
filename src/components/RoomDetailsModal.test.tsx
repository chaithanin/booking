import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RoomDetailsModal } from './RoomDetailsModal';
import type { Room } from '../types';

const room = (o: Partial<Room>): Room => ({
  Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'MGB', Floor: '6', Room: '601', Type: '1 Bedroom', Size: '28.7', View: 'Pattaya View',
  Status: 'Available', Price: 2990000, PriceTC: 2990000, PriceTQ: 3100000, PriceFQ: 3300000, Quota: 'TC', LastUpdate: '', Note: '', ...o,
} as Room);

const render = (r: Room, extra: Partial<React.ComponentProps<typeof RoomDetailsModal>> = {}) =>
  renderToStaticMarkup(<RoomDetailsModal room={r} onClose={() => {}} onUpdateStatus={() => {}} isOtherProject {...extra} />);

describe('RoomDetailsModal — ราคา TC / TQ / FQ', () => {
  it('ห้องว่างแสดงราคาทั้งสามโควตา', () => {
    const html = render(room({}));
    expect(html).toContain('2,990,000');
    expect(html).toContain('3,100,000');
    expect(html).toContain('3,300,000');
    expect(html).not.toContain('N/A');
  });

  it('ห้องที่ไม่ว่างทุกสถานะ (Reserved/Pending/Waiting Payment/Booked) ซ่อนราคาทั้งสามโควตา แสดงสถานะแทน', () => {
    for (const Status of ['Reserved', 'Pending', 'Waiting Payment', 'Booked'] as const) {
      const html = render(room({ Status }));
      for (const price of ['2,990,000', '3,100,000', '3,300,000']) expect(html, `${Status} ${price}`).not.toContain(price);
      expect(html, Status).toContain('data-testid="price-hidden"');
      expect(html, Status).toContain(Status === 'Booked' ? 'Sold' : Status);
    }
  });

  it('ห้องที่ไม่ว่างในมุมมองโครงการที่ไม่ใช่ "อื่น" ก็ไม่แสดงราคา และห้องว่างยังเห็นราคา', () => {
    for (const Status of ['Reserved', 'Booked'] as const) {
      const html = render(room({ Project: 'LUMINA', Status }), { isOtherProject: false });
      expect(html).not.toContain('2,990,000');
      expect(html).toContain(Status === 'Booked' ? 'Sold' : Status);
    }
    expect(render(room({ Project: 'LUMINA' }), { isOtherProject: false })).toContain('2,990,000');
  });

  it('ห้องกลับเป็น Available แล้วราคากลับมาแสดงเอง (ข้อมูลราคาไม่ถูกลบ)', () => {
    const r = room({ Status: 'Reserved' });
    expect(render(r)).not.toContain('3,300,000');
    expect(render({ ...r, Status: 'Available' })).toContain('3,300,000');
  });
});

describe('RoomDetailsModal — Unit Preview และปุ่มใบเสนอราคา', () => {
  const loggedIn = { isLoggedIn: true, canQuote: true } as Partial<React.ComponentProps<typeof RoomDetailsModal>>;
  const quoteButtons = (html: string) => (html.match(/Generate Quotation|Create Quotation/g) ?? []).length;

  it('ห้องว่าง: มีปุ่ม Create Quotation และปุ่มปิด — กดห้องแล้วเห็นรายละเอียดก่อน ไม่เข้าหน้าใบเสนอราคาเอง', () => {
    const html = render(room({}), loggedIn);
    expect(html).toContain('Create Quotation');
    expect(html).toContain('Close Preview');
    expect(html).not.toContain('QUOTATION'); // ยังไม่ได้เปิดฟอร์มใบเสนอราคา
  });

  it('ห้องที่จอง/รอชำระ/ขายแล้ว: ไม่มีปุ่มสร้างใบเสนอราคาเลย (ทั้งปุ่มใหญ่และไอคอนมุมบน)', () => {
    for (const Status of ['Reserved', 'Pending', 'Waiting Payment', 'Booked'] as const) {
      expect(quoteButtons(render(room({ Status }), loggedIn)), Status).toBe(0);
    }
  });

  it('แสดงตำแหน่งห้อง: โครงการ ตึก ชั้น เลขห้อง และประเภทโควตา', () => {
    const html = render(room({ Quota: 'FQ' }), loggedIn);
    const loc = html.slice(html.indexOf('data-testid="unit-location"'), html.indexOf('</dl>'));
    expect(loc).toContain('MARINA GOLDEN BAY VICTORIA');
    expect(loc).toContain('>MGB<');
    expect(loc).toContain('>6<');
    expect(loc).toContain('>601<');
    expect(loc).toContain('>FQ<');
  });

  it('ผู้ที่ไม่มีสิทธิ์ออกใบเสนอราคา ไม่เห็นปุ่มแม้ห้องว่าง', () => {
    expect(quoteButtons(render(room({}), { isLoggedIn: true, canQuote: false }))).toBe(0);
  });
});
