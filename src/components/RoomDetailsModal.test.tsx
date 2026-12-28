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
  it('ห้องว่างที่ยังไม่เลือกโควตา แสดงราคาทั้งสามโควตาให้เทียบกัน', () => {
    const html = render(room({ Quota: undefined }));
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
    const r = room({ Status: 'Reserved', Quota: undefined });
    expect(render(r)).not.toContain('3,300,000');
    expect(render({ ...r, Status: 'Available' })).toContain('3,300,000');
  });
});

describe('RoomDetailsModal — เลือกโควตาแล้วแสดงเฉพาะราคาโควตานั้น', () => {
  const prices = { TC: '2,990,000', TQ: '3,100,000', FQ: '3,300,000' } as const;
  it('เลือกโควตาแล้ว (TC / TQ / FQ) เห็นเฉพาะราคาของโควตานั้น ไม่เห็นราคาโควตาอื่น', () => {
    for (const q of ['TC', 'TQ', 'FQ'] as const) {
      const html = render(room({ Quota: q }));
      for (const [k, v] of Object.entries(prices)) {
        if (k === q) expect(html, `${q} เห็นราคา ${k}`).toContain(v);
        else expect(html, `${q} ไม่เห็นราคา ${k}`).not.toContain(v);
      }
    }
  });
  it('โครงการ LOVEIT (แผงราคา TC/TQ/FQ ของ LOVEIT) ก็แสดงเฉพาะที่เลือก', () => {
    const html = render(room({ Project: 'Project LOVEIT', Building: 'A', Quota: 'FQ' }), { isOtherProject: false });
    expect(html).toContain('3,300,000');
    expect(html).not.toContain('2,990,000');
    expect(html).not.toContain('3,100,000');
  });
  it('ยังไม่ได้เลือกโควตา = แสดงทุกโควตาเหมือนเดิม', () => {
    const html = render(room({ Quota: undefined }));
    for (const v of Object.values(prices)) expect(html).toContain(v);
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

describe('RoomDetailsModal — แปลนชั้นของห้อง + Master Plan ของโครงการ', () => {
  it('LOVEIT: แสดงทั้งแปลนชั้นและ Master Plan', () => {
    const html = render(room({ Project: 'Project LOVEIT', Building: 'A', Floor: '2', Room: 'A203' }), { isOtherProject: false });
    expect(html).toContain('data-testid="unit-plans"');
    expect(html).toContain('data-testid="unit-floor-plan"');
    expect(html).toContain('data-testid="unit-master-plan"');
    expect(html).toContain('/loveall.jpg');
  });
  it('โครงการที่ยังไม่มี Master Plan: แสดงแปลนชั้นอย่างเดียว ไม่มีกล่องว่าง', () => {
    const html = render(room({ Project: 'MARINA GOLDEN BAY VICTORIA', Floor: '6', Room: '601' }));
    expect(html).toContain('data-testid="unit-floor-plan"');
    expect(html).not.toContain('data-testid="unit-master-plan"');
  });
  it('ไม่มีแปลนเลย: ไม่แสดงส่วนนี้', () => {
    expect(render(room({ Project: 'SOME NEW PROJECT', Building: 'Z', Floor: '3', Room: 'Z301' }))).not.toContain('data-testid="unit-plans"');
  });
  it('ห้องที่ไม่ว่าง (ซ่อนราคา) ก็ยังเห็นแปลน', () => {
    expect(render(room({ Project: 'Project LOVEIT', Building: 'A', Floor: '2', Room: 'A203', Status: 'Booked' }))).toContain('data-testid="unit-floor-plan"');
  });
});

describe('RoomDetailsModal — รูปโครงการ', () => {
  it('Love it: แสดงแถบรูปโครงการ 20 รูป', () => {
    const html = render(room({ Project: 'Project LOVEIT', Building: 'A', Floor: '2', Room: 'A203' }));
    expect(html).toContain('data-testid="project-gallery"');
    expect((html.match(/\/LOVEIT-GALLERY\//g) ?? []).length).toBe(20);
  });
  it('โครงการที่ยังไม่มีชุดรูป: ไม่แสดงส่วนนี้', () => {
    expect(render(room({ Project: 'MARINA GOLDEN BAY VICTORIA', Floor: '6', Room: '601' }))).not.toContain('data-testid="project-gallery"');
  });
});
