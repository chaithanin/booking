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

  it('ห้องที่ขายแล้ว (Booked = "Sold") แสดง N/A แทนราคาทั้งสามโควตา และไม่หลุดราคาจริง', () => {
    const html = render(room({ Status: 'Booked' }));
    expect(html.match(/N\/A/g)).toHaveLength(3);
    for (const price of ['2,990,000', '3,100,000', '3,300,000']) expect(html).not.toContain(price);
    expect(html).toContain('>TC<');
    expect(html).toContain('>TQ<');
    expect(html).toContain('>FQ<');
  });

  it('สถานะอื่นที่ยังไม่ขาย (จอง/รอชำระ) ยังเห็นราคา', () => {
    for (const Status of ['Reserved', 'Pending', 'Waiting Payment'] as const) {
      const html = render(room({ Status }));
      expect(html).toContain('3,300,000');
      expect(html).not.toContain('N/A');
    }
  });

  it('ห้องที่ขายแล้วในมุมมองโครงการที่ไม่ใช่ "อื่น" ก็ไม่แสดงราคา', () => {
    const sold = render(room({ Project: 'LUMINA', Status: 'Booked' }), { isOtherProject: false });
    expect(sold).toContain('N/A');
    expect(sold).not.toContain('2,990,000');
    const open = render(room({ Project: 'LUMINA' }), { isOtherProject: false });
    expect(open).toContain('2,990,000');
  });

  it('ห้องที่ปิดไม่ให้ซื้อขาย (หมายเหตุ NO ACTIVE) ไม่มีปุ่มใบเสนอราคา และแสดง Closed for sale', () => {
    const html = render(room({ Note: 'NO ACTIVE' }), { isLoggedIn: true, canQuote: true });
    expect(html).toContain('Closed for sale');
    expect(html).not.toContain('Create Quotation');
    const open = render(room({}), { isLoggedIn: true, canQuote: true });
    expect(open).toContain('Create Quotation');
    expect(open).not.toContain('Closed for sale');
  });
});
