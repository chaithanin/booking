import type { Room } from '../../types';

/**
 * โครงการที่รายงานราคารองรับ — LOVEIT ใช้ผังที่วางป้ายราคาเอง (plans.json) ส่วนโครงการอื่นใช้ตารางเดียวกัน
 * พร้อมรูปผังของโครงการ (ถ้ามี) ไม่มีป้ายราคาทับบนผัง
 */
export type ReportProjectId = 'loveit' | 'lumina' | 'marina' | 'olympus' | 'harmonia';

export interface ReportProject {
  id: ReportProjectId;
  /** ชื่อโครงการที่แสดงบนหน้าจอ */
  name: string;
  /** ชื่อที่ใช้ในชื่อไฟล์ เช่น "Love It" */
  fileLabel: string;
  /** โลโก้มุมซ้ายบนของทุกหน้า */
  logo: string;
  logoType: 'png' | 'jpg';
  /** ขนาดโลโก้ (มม.) ที่ใช้พิมพ์ — คงความสูง 11.3 มม. แล้วคำนวณความกว้างจากสัดส่วนรูป */
  logoAspect: number;
  /** condo = แบ่งหน้าตามตึก/ชั้น, house = บ้านจัดสรร ไม่มีชั้น แบ่งหน้าตามจำนวนแถว */
  kind: 'condo' | 'house';
  /** หัวข้อมุมขวาบน */
  reportTitle: string;
  /** หัวคอลัมน์แรก */
  unitLabel: string;
}

export const REPORT_PROJECTS: Record<ReportProjectId, ReportProject> = {
  loveit: { id: 'loveit', name: 'Love It Wongamat Beach', fileLabel: 'Love It', logo: '/price-report/logo.png', logoType: 'png', logoAspect: 454 / 274, kind: 'condo', reportTitle: 'Price Comparison by Floor', unitLabel: 'Unit' },
  lumina: { id: 'lumina', name: 'Lumina Luxury Pool Villa', fileLabel: 'Lumina', logo: '/LUMI.png', logoType: 'png', logoAspect: 750 / 953, kind: 'house', reportTitle: 'Price List', unitLabel: 'House' },
  marina: { id: 'marina', name: 'Marina Golden Bay Victoria', fileLabel: 'Marina Golden Bay', logo: '/MGB.png', logoType: 'png', logoAspect: 1, kind: 'condo', reportTitle: 'Price Comparison by Floor', unitLabel: 'Unit' },
  olympus: { id: 'olympus', name: 'Olympus City Garden', fileLabel: 'Olympus City Garden', logo: '/OPL.jpg', logoType: 'jpg', logoAspect: 1, kind: 'condo', reportTitle: 'Price Comparison by Floor', unitLabel: 'Unit' },
  harmonia: { id: 'harmonia', name: 'Harmonia City Garden', fileLabel: 'Harmonia City Garden', logo: '/HAR.jpg', logoType: 'jpg', logoAspect: 1, kind: 'condo', reportTitle: 'Price Comparison by Floor', unitLabel: 'Unit' },
};

/** โครงการของห้องนี้ตามชื่อโครงการในระบบ — ไม่ตรงโครงการที่รายงานรองรับ คืน null */
export function reportProjectOf(room: Pick<Room, 'Project'>): ReportProjectId | null {
  const p = String(room.Project ?? '').toUpperCase();
  if (p.includes('LOVEIT') || p.includes('LOVE IT')) return 'loveit';
  if (p.includes('LUMINA')) return 'lumina';
  if (p.includes('MARINA')) return 'marina';
  if (p.includes('OLYMPUS')) return 'olympus';
  if (p.includes('HARMONIA')) return 'harmonia';
  return null;
}
