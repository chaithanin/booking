import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { harmoniaFloorPlanUrl, resolveUnitPlans, staticMasterPlanUrl, uploadedFloorPlanUrl } from './unitPlans';
import type { Room } from '../types';
import type { PublicFloorPlans } from '../services/projects';

const room = (o: Partial<Room>): Room => ({ Project: 'Project LOVEIT', Building: 'A', Floor: '2', Room: 'A203', Type: '2BED', Size: '58', View: '', Status: 'Available', Price: 1, PriceTC: 1, PriceTQ: 1, PriceFQ: 1, Quota: '', LastUpdate: '', Note: '', ...o } as Room);
const strip = (u?: string) => u?.split('?')[0];

describe('resolveUnitPlans — แปลนชั้น + Master Plan ที่ฝังในระบบ', () => {
  it('LOVEIT: ได้ทั้งแปลนชั้นของตึก/ชั้นนั้น และ Master Plan ของโครงการ', () => {
    const p = resolveUnitPlans(room({}), null);
    expect(p.floorPlanUrl).toBeTruthy();
    expect(strip(p.masterPlanUrl)).toBe('/LOVEIT/MASTERPLAN.jpg');
  });
  it('Harmonia: ผังชั้น 1 / 2 / 3+ และ Master Plan', () => {
    const h = (Floor: string) => resolveUnitPlans(room({ Project: 'HARMONIA CITY GARDEN', Building: 'A', Floor }), null);
    // หน้ารายละเอียดห้องใช้ภาพที่มีพิกัดห้อง (กดห้องบนแปลนได้); ใบเสนอราคาใช้ harmoniaFloorPlanUrl (Hamo*.jpg)
    expect(h('1').floorPlanUrl).toBe('/HARMONIA/F1.jpg');
    expect(h('2').floorPlanUrl).toBe('/HARMONIA/F2.jpg');
    expect(h('7').floorPlanUrl).toBe('/HARMONIA/F3-8.jpg');
    expect(harmoniaFloorPlanUrl('7')).toBe('/Hamo3.jpg');
    expect(h('7').masterPlanUrl).toBe('/HamoMain.jpg');
    expect(harmoniaFloorPlanUrl(undefined)).toBe('/Hamo3.jpg');
  });
  it('Olympus: มี Master Plan ฝังในระบบ (ผังโครงการแสดงชื่ออาคารทั้ง 6)', () => {
    const p = resolveUnitPlans(room({ Project: 'OLYMPUS', Building: 'APOLLO', Floor: '5' }), null);
    expect(strip(p.masterPlanUrl)).toBe('/OLYMPUS/MasterPlan.webp');
  });
  it('Marina Golden Bay: มี Master Plan ฝังในระบบ (ผังโครงการแสดงตึก Elya / Victoria)', () => {
    const p = resolveUnitPlans(room({ Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'VICTORIA', Floor: '30' }), null);
    expect(strip(p.masterPlanUrl)).toBe('/MARINA/MasterPlan.webp');
  });
  it('Lumina: ภาพเดียวเป็นทั้งผังโครงการและแปลนที่ตั้ง → แสดงครั้งเดียวเป็น Master Plan', () => {
    const p = resolveUnitPlans(room({ Project: 'Project LUMINA', Building: '', Floor: '' }), null);
    expect(strip(p.masterPlanUrl)).toBe('/LUMINA/Lumina.jpg');
    expect(p.floorPlanUrl).toBeUndefined();
  });
  it('โครงการที่มีแปลนชั้นในระบบแต่ยังไม่มี Master Plan: ได้แปลนชั้นอย่างเดียว (ไม่แสดงกล่องว่าง)', () => {
    for (const [Project, Floor] of [['CITY GARDEN TOWER', '12'], ['THE CLOUD PATTAYA', '5'], ['CITY GARDEN TROPICANA', '3']] as const) {
      const p = resolveUnitPlans(room({ Project, Building: 'A', Floor, Room: `${Floor}01` }), null);
      expect(p.masterPlanUrl, Project).toBeUndefined();
      expect(p.floorPlanUrl, Project).toBeTruthy();
    }
  });
  it('โครงการที่ไม่รู้จัก ไม่มีอะไรเลย', () => {
    expect(resolveUnitPlans(room({ Project: 'SOME NEW PROJECT', Building: 'Z', Floor: '3' }), null)).toEqual({ floorPlanUrl: undefined, masterPlanUrl: undefined });
  });
  it('ทุกไฟล์ที่ฝังไว้มีอยู่จริงใน public/', () => {
    for (const p of ['LOVEIT', 'HARMONIA', 'LUMINA']) expect(existsSync(`public${staticMasterPlanUrl(p)}`), p).toBe(true);
    for (const f of ['/Hamo1.jpg', '/Hamo2.jpg', '/Hamo3.jpg']) expect(existsSync(`public${f}`), f).toBe(true);
  });
});

describe('resolveUnitPlans — แปลนที่ผู้ดูแลอัปโหลด (Project Management) มาก่อนไฟล์ที่ฝังไว้', () => {
  const data = (over: Partial<PublicFloorPlans> = {}): PublicFloorPlans => ({
    project: { id: 'p1', name: 'Project LOVEIT', code: 'LV', logoThumbUrl: '', sitePlanUrl: '/uploads/site.png', sitePlanShapes: [] },
    buildings: [{ id: 'bA', name: 'A', code: 'A', planUrl: '', imageUrl: '', floors: [{ id: 'f1', number: 1, label: '1', layoutUrl: '', unitsCount: 10 }, { id: 'f2', number: 2, label: '2', layoutUrl: '', unitsCount: 10 }] }],
    plans: [{ id: 'pl2', buildingId: 'bA', floorId: 'f2', version: 3, fileUrl: '/uploads/A-floor2.png', mime: 'image/png', width: 1, height: 1, shapes: [], updatedAt: '' }],
    ...over,
  });
  it('ใช้ Site Plan และแปลนชั้นที่อัปโหลด แทนไฟล์ที่ฝังไว้', () => {
    const p = resolveUnitPlans(room({}), data());
    expect(p).toEqual({ floorPlanUrl: '/uploads/A-floor2.png', masterPlanUrl: '/uploads/site.png' });
  });
  it('ชั้นที่ไม่มีแปลนอัปโหลด → ใช้แปลนที่ฝังไว้ ส่วน Master Plan ยังเป็นของที่อัปโหลด', () => {
    const p = resolveUnitPlans(room({ Floor: '1', Room: 'A103' }), data());
    expect(p.floorPlanUrl).toBeTruthy();
    expect(p.floorPlanUrl).not.toBe('/uploads/A-floor2.png');
    expect(p.masterPlanUrl).toBe('/uploads/site.png');
  });
  it('ตรงตึกด้วยรหัสตึก ไม่สนตัวพิมพ์ และโครงการที่มีตึกเดียวใช้ตึกนั้นได้', () => {
    expect(uploadedFloorPlanUrl(room({ Building: 'a' }), data())).toBe('/uploads/A-floor2.png');
    expect(uploadedFloorPlanUrl(room({ Building: 'MAIN' }), data())).toBe('/uploads/A-floor2.png');
    const two = data(); two.buildings.push({ id: 'bB', name: 'B', code: 'B', planUrl: '', imageUrl: '', floors: [] });
    expect(uploadedFloorPlanUrl(room({ Building: 'MAIN' }), two)).toBeUndefined();
    expect(uploadedFloorPlanUrl(room({ Building: 'B' }), two)).toBeUndefined();
  });
  it('ไม่มีข้อมูลโครงการในระบบ → ใช้ของที่ฝังไว้ตามเดิม', () => {
    expect(resolveUnitPlans(room({}), { project: null, buildings: [], plans: [] })).toEqual(resolveUnitPlans(room({}), null));
  });
});
