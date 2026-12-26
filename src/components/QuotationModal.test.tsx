import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// ตรวจสถานะห้องกับ Mango ต้องไม่ยิงเครือข่ายจริงระหว่างเทสต์
vi.mock('../services/api', async (orig) => ({ ...(await orig<typeof import('../services/api')>()), checkRoomStatusInMango: vi.fn().mockResolvedValue(null) }));

import { QuotationModal } from './QuotationModal';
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
