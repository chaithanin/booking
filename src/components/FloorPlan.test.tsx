import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { FloorPlan } from './FloorPlan';
import type { Room } from '../types';

const room = (o: Partial<Room>): Room => ({
  Project: 'Project LOVEIT', Building: 'A', Floor: '6', Room: 'A618', Type: '1 Bedroom',
  Status: 'Booked', Price: 3893480, PriceTC: 3893480, ...o,
} as Room);

const render = (props: Partial<React.ComponentProps<typeof FloorPlan>> = {}) =>
  renderToStaticMarkup(
    <FloorPlan
      rooms={[room({}), room({ Room: 'A624', Status: 'Available', Price: 2578914, PriceTC: 2578914 })]}
      buildingMap={{ A618: { x: 30, y: 20, lx: 28, ly: 12 }, A624: { x: 45, y: 60 } }}
      onRoomClick={() => {}}
      selectedRooms={[]}
      projectName="Building A - Floor 6"
      {...props}
    />,
  );

describe('FloorPlan — ป้ายห้องบนแปลน', () => {
  it('ค่าเริ่มต้นแสดงเลขห้องพร้อมราคา (โครงการอื่นยังเหมือนเดิม)', () => {
    const html = render();
    expect(html).toContain('A618');
    expect(html).toContain('3,893,480');
    expect(html).toContain('2,578,914');
  });

  it('showPrice=false เหลือแต่เลขห้อง ไม่มีราคาทั้งห้องที่ขายแล้วและห้องว่าง', () => {
    const html = render({ showPrice: false });
    expect(html).toContain('A618');
    expect(html).toContain('A624');
    expect(html).not.toContain('3,893,480');
    expect(html).not.toContain('2,578,914');
  });
});
