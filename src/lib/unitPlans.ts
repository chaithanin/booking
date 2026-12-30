import type { Room } from '../types';
import type { PublicFloorPlans } from '../services/projects';
import { getFloorPlanUrl } from './utils';
import { getHarmoniaPlanUrl } from '../harmonia';

/**
 * แปลนที่แสดงในหน้ารายละเอียดห้อง: แปลนชั้นของห้องนี้ + แปลนภาพรวมโครงการ (Master Plan)
 *
 * แปลนชั้น:   แปลนที่ผู้ดูแลอัปโหลดใน Project Management (ตรงตึก+ชั้น) → ไม่มีก็ใช้ไฟล์ที่ฝังในระบบ (getFloorPlanUrl / Harmonia)
 * Master Plan: ภาพ Site Plan ที่ผู้ดูแลอัปโหลดใน Project Management → ไม่มีก็ใช้ภาพที่ฝังไว้ด้านล่าง (ถ้ามี)
 */

/** Harmonia ใช้ภาพผังชั้นรวม 4 อาคาร: ชั้น 1 / ชั้น 2 / ชั้น 3 ขึ้นไปใช้ภาพเดียวกัน */
export const harmoniaFloorPlanUrl = (floor: unknown): string => {
  const f = String(floor ?? '').trim();
  return f === '1' ? '/Hamo1.jpg' : f === '2' ? '/Hamo2.jpg' : '/Hamo3.jpg';
};

/** Master Plan ที่ฝังไว้ในระบบ (โครงการที่ยังไม่ได้อัปโหลด Site Plan) — โครงการอื่นต้องอัปโหลดใน Project Management */
const STATIC_MASTER_PLANS: { match: string[]; url: string }[] = [
  { match: ['LOVEIT', 'LOVE IT'], url: '/LOVEIT/MASTERPLAN.jpg' },
  { match: ['HARMONIA'], url: '/HamoMain.jpg' },
  { match: ['LUMINA'], url: '/LUMINA/Lumina.jpg' },
  { match: ['OLYMPUS'], url: '/OLYMPUS/MasterPlan.webp' },
  { match: ['MARINA'], url: '/MARINA/MasterPlan.webp' },
];

export const staticMasterPlanUrl = (project: unknown): string | undefined => {
  const p = String(project ?? '').toUpperCase().trim();
  return p ? STATIC_MASTER_PLANS.find((m) => m.match.some((k) => p.includes(k)))?.url : undefined;
};

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();

/** แปลนชั้นที่ผู้ดูแลอัปโหลดไว้ตรงกับตึกและชั้นของห้องนี้ (ไม่พบ = undefined) */
export const uploadedFloorPlanUrl = (room: Pick<Room, 'Building' | 'Floor'>, data: PublicFloorPlans | null | undefined): string | undefined => {
  if (!data?.project) return undefined;
  const floorNo = parseInt(String(room.Floor), 10);
  const wantedBuilding = norm(room.Building);
  const candidates = data.buildings.filter((b) => norm(b.name) === wantedBuilding || norm(b.code) === wantedBuilding);
  // โครงการที่มีตึกเดียว (เช่น MAIN) ใช้ตึกนั้นได้เลยแม้ชื่อตึกในข้อมูลห้องเขียนต่างกัน
  const buildings = candidates.length ? candidates : data.buildings.length === 1 ? data.buildings : [];
  for (const b of buildings) {
    const floor = b.floors.find((f) => (Number.isFinite(floorNo) && f.number === floorNo) || norm(f.label) === norm(room.Floor));
    const plan = floor && data.plans.find((p) => p.floorId === floor.id);
    if (plan?.fileUrl) return plan.fileUrl;
  }
  return undefined;
};

export type UnitPlans = { floorPlanUrl?: string; masterPlanUrl?: string };

/**
 * @param data แปลนจากระบบ (/api/floor-plans) — null = ยังโหลดไม่เสร็จ/โหลดไม่ได้ ก็ยังได้แปลนที่ฝังในระบบ
 */
export const resolveUnitPlans = (room: Room, data: PublicFloorPlans | null | undefined): UnitPlans => {
  const project = String(room.Project ?? '');
  const masterPlanUrl = data?.project?.sitePlanUrl || staticMasterPlanUrl(project) || undefined;
  const isHarmonia = norm(project).includes('HARMONIA');
  // Harmonia: หน้ารายละเอียดห้องใช้ภาพผังชั้นที่มีพิกัดห้อง (/HARMONIA/F*.jpg) เพื่อให้กดห้องบนแปลนได้
  // (ใบเสนอราคายังใช้ภาพ Hamo*.jpg ที่มีหัวข้อ "3RD - 8TH FLOOR" ผ่าน harmoniaFloorPlanUrl)
  const harmoniaPlan = () => getHarmoniaPlanUrl(parseInt(String(room.Floor), 10)) ?? harmoniaFloorPlanUrl(room.Floor);
  const floorPlanUrl = uploadedFloorPlanUrl(room, data) || (isHarmonia ? harmoniaPlan() : getFloorPlanUrl(room)) || undefined;
  // บ้านเดี่ยว (Lumina) ภาพเดียวเป็นทั้งผังโครงการและแปลนที่ตั้ง — แสดงครั้งเดียวเป็น Master Plan
  return { floorPlanUrl: floorPlanUrl && floorPlanUrl.split('?')[0] === masterPlanUrl?.split('?')[0] ? undefined : floorPlanUrl, masterPlanUrl };
};
