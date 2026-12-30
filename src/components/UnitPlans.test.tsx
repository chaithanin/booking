import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PlanHotspots } from './UnitPlans';
import type { Room } from '../types';

const r = (Room: string, Status = 'Available'): Room => ({ Project: 'LOVEIT', Building: 'A', Floor: '4', Room, Status } as Room);
const spots = [
  { room: r('A401'), x: 30, y: 40 },
  { room: r('A410', 'Booked'), x: 60, y: 50 },
  { room: r('A411'), x: 70, y: 60 },
];
const render = (x: number, y: number, size: number | 'rel' = 14) =>
  renderToStaticMarkup(<PlanHotspots spots={[{ room: r('A410'), x, y }, ...spots.filter((s) => s.room.Room !== 'A410')]} currentRoom="A410" size={size} onPick={() => {}} />);

describe('PlanHotspots — หมุด "คุณอยู่ที่นี่" ของห้องที่เปิดอยู่', () => {
  it('ห้องที่เปิดอยู่เป็นหมุดพร้อมป้ายเลขห้อง (ไม่ใช่ปุ่ม) ส่วนห้องอื่นยังเป็นปุ่มกดได้', () => {
    const html = renderToStaticMarkup(<PlanHotspots spots={spots} currentRoom="A410" size={14} onPick={() => {}} />);
    expect(html).toContain('data-testid="plan-current-unit"');
    expect(html).toContain('A410');
    expect(html).toContain('You are here');
    expect(html).not.toContain('data-testid="plan-unit-A410"');
    expect(html).toContain('data-testid="plan-unit-A401"');
    expect(html).toContain('data-testid="plan-unit-A411"');
  });
  it('หมุดอยู่ที่พิกัดของห้องนั้น และป้ายไม่ถูกตัดที่ขอบ (ใกล้ขอบบน → ป้ายอยู่ล่าง, ซ้าย/ขวา → ชิดเข้าด้านใน)', () => {
    const mid = render(50, 50);
    expect(mid).toContain('left:50%;top:50%');
    expect(mid).toContain('bottom-full');
    expect(render(50, 8)).toContain('top-full');
    expect(render(10, 50)).toContain('left-0');
    expect(render(90, 50)).toContain('right-0');
  });
  it('ในหน้าซูม (rel) ขนาดหมุดและป้ายอิงความกว้างรูป', () => {
    const html = render(50, 50, 'rel');
    expect(html).toContain('cqw');
  });
  it('ไม่มีพิกัดของห้องนี้บนแปลน → ไม่มีหมุด (ห้องอื่นยังกดได้)', () => {
    const html = renderToStaticMarkup(<PlanHotspots spots={spots.filter((s) => s.room.Room !== 'A410')} currentRoom="A410" size={14} onPick={() => {}} />);
    expect(html).not.toContain('plan-current-unit');
    expect(html).toContain('plan-unit-A401');
  });
});
