import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// ตรวจสถานะห้องกับ Mango ต้องไม่ยิงเครือข่ายจริงระหว่างเทสต์
vi.mock('../services/api', async (orig) => ({ ...(await orig<typeof import('../services/api')>()), checkRoomStatusInMango: vi.fn().mockResolvedValue(null) }));

import { QuotationModal, narrowPreviewScale } from './QuotationModal';
import { quotationLogoFor } from '../lib/quotation';
import type { Room } from '../types';

const PROJECTS = [
  'Project LOVEIT', 'Project LUMINA', 'MARINA GOLDEN BAY VICTORIA', 'OLYMPUS CITY GARDEN', 'HARMONIA CITY GARDEN',
  'CITY GARDEN TOWER', 'CITY GARDEN PATTAYA', 'CITY GARDEN PRATUMNAK', 'PARADISE OCEAN VIEW', 'THE CLOUD PATTAYA', 'CITY GARDEN TROPICANA',
];
const room = (Project: string): Room => ({ Project, Building: 'A', Floor: '5', Room: 'A501', Type: '1 Bedroom', Size: '30', View: '', Status: 'Available', Price: 2000000, PriceTC: 2000000, PriceTQ: 2100000, PriceFQ: 2200000, Quota: 'TC', LastUpdate: '', Note: '' } as Room);
const render = (r: Room) => renderToStaticMarkup(<QuotationModal room={r} allRooms={[r]} onClose={() => {}} />);

describe('QuotationModal — โครงการบนใบเสนอราคา', () => {
  it.each(PROJECTS)('%s: ชื่อโครงการและโลโก้ที่พิมพ์ตรงกับห้องที่เลือก', (project) => {
    const html = render(room(project));
    // ช่อง "Project / โครงการ" บนหน้ากระดาษ
    expect(html).toContain(`<div>${project}</div>`);
    // โลโก้หัวกระดาษเป็นของโครงการนั้น และ alt เป็นชื่อโครงการ
    expect(html).toContain(`src="${quotationLogoFor(project)}" alt="${project}"`);
  });
  it('ไม่มีกล่อง SPECIAL PROMOTIONS & PRIVILEGES และไม่มีตัวเลือกโปรโมชัน', () => {
    for (const p of PROJECTS) {
      const html = render(room(p));
      expect(html, p).not.toMatch(/SPECIAL PROMOTIONS|PRIVILEGES|โปรโมชันพิเศษ|promotions &amp; gifts|แถมฟรี/i);
    }
  });
});

describe('QuotationModal — ชื่อเต็มลูกค้า, เบอร์/อีเมลเอเจนซี่, ข้อความ PDPA, มือถือ', () => {
  const html = render(room('Project LOVEIT'));
  it('ช่องเบอร์/อีเมลเป็นของเอเจนซี่ และบังคับกรอก (ไม่ใช่ของลูกค้า)', () => {
    expect(html).toContain('Agency Tel No.');
    expect(html).toContain('Agency Email');
    expect(html).toContain('data-testid="qt-agency-phone"');
    expect(html).not.toMatch(/>Tel No\.|>Email </);
    // บนใบที่พิมพ์
    expect(html).toContain('AGENCY TEL');
    expect(html).toContain('AGENCY EMAIL');
  });
  it('ช่องชื่อบอกว่าต้องเป็นชื่อ-นามสกุล และมีข้อความคุ้มครองข้อมูลทั้งในฟอร์มและบนใบ', () => {
    expect(html).toContain('Customer Full Name');
    expect(html).toContain('data-testid="qt-privacy-notice"');
    expect(html).toContain('data-testid="qt-privacy-footer"');
    expect(html).toContain('Personal Data Protection Act');
  });
  it('ยังไม่กรอกครบ: ปุ่มบันทึกล็อกและมีข้อความบอกว่าต้องกรอกอะไร', () => {
    expect(html).toContain('data-testid="qt-invalid-hint"');
    expect(html).toContain('full name');
  });
  it('มีแท็บ ฟอร์ม/ตัวอย่าง สำหรับมือถือ', () => {
    expect(html).toContain('data-testid="qt-tab-form"');
    expect(html).toContain('data-testid="qt-tab-preview"');
  });
  it('ใบ A4 ย่อให้พอดีจอมือถือ ไม่เกิน 0.9 และไม่เล็กเกินไป', () => {
    expect(narrowPreviewScale(390 - 16)).toBeCloseTo((374 - 16) / 794, 3);
    expect(narrowPreviewScale(1000)).toBe(0.9);
    expect(narrowPreviewScale(100)).toBe(0.3);
    expect(narrowPreviewScale(0)).toBeGreaterThan(0);
  });
});

describe('QuotationModal — ส่ง PDF ทาง LINE / WhatsApp / Email', () => {
  const html = render(room('Project LOVEIT'));
  it('มีปุ่มส่ง PDF ทั้งสามช่องทาง และปิดไว้จนกว่าข้อมูลจะครบ', () => {
    for (const ch of ['line', 'whatsapp', 'email']) {
      const m = new RegExp(`<button[^>]*data-testid="qt-share-${ch}"[^>]*>`).exec(html);
      expect(m, ch).toBeTruthy();
      expect(m![0]).toContain('disabled');
    }
    expect(html).toContain('PDF');
    expect(html).toContain('data-testid="qt-share-hint"');
  });
});
