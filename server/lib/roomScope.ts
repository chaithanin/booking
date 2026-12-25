import { permissionProjectIdOf } from "../../src/services/userPermission";
import { maskClientRoom, maskClientRoomPrices, type ClientRoom } from "./rooms";

/**
 * ขอบเขตข้อมูลห้องที่ผู้ใช้แต่ละคนเห็นได้ — บังคับที่เซิร์ฟเวอร์
 *
 * เดิม GET /api/rooms คืนทุกห้องของทุกโครงการพร้อมข้อมูลลูกค้าให้ผู้ใช้ที่ล็อกอินทุกคน
 * การกรองตามสิทธิ์โครงการเกิดที่ฝั่ง client เท่านั้น (filterRoomsByUserPermission)
 * เซลส์ที่ตั้งสิทธิ์ให้เห็นแค่โครงการเดียวจึงเรียก API ตรง ๆ แล้วได้ข้อมูลทุกโครงการ
 *
 * กติกาในไฟล์นี้ลอกมาจากฝั่ง client ทุกข้อ เพื่อให้ผู้ใช้ที่ตั้งสิทธิ์ไว้ถูกต้องอยู่แล้วเห็นเท่าเดิม
 * ที่เปลี่ยนคือปิดช่องเรียก API ตรงเท่านั้น
 */

export interface ProjectScope {
  enabled?: boolean;
  buildings?: Record<string, boolean>;
}

/** unit_visibility ของเอเจนซี่ (AgencyPermission.unitVisibility) */
export interface UnitVisibility {
  mode?: "ALL" | "AVAILABLE_ONLY" | "EXCLUDE_VIP" | "CUSTOM";
  allowedBuildings?: string[];
  allowedFloors?: string[];
  allowedTypes?: string[];
}

export interface AgencyScope {
  projectId: string;
  status: string;
  unitVisibility: UnitVisibility;
}

const upper = (s: unknown) => String(s ?? "").toUpperCase().trim();

/**
 * สิทธิ์โครงการ/ตึกของผู้ใช้ — ตรงกับ filterRoomsByUserPermission ฝั่ง client
 * ไม่ได้ตั้งค่าโครงการนั้นไว้ = เห็นได้ (ค่าเริ่มต้นแบบผ่อนปรน เหมือนเดิม)
 */
export function roomInUserScope(room: ClientRoom, projects: Record<string, ProjectScope> | null | undefined): boolean {
  if (!projects) return true;
  const cfg = projects[permissionProjectIdOf(room)];
  if (!cfg) return true;
  if (cfg.enabled === false) return false;
  const b = upper(room.Building);
  if (cfg.buildings && b && cfg.buildings[b] === false) return false;
  return true;
}

/** ขอบเขตของเอเจนซี่ — ตรงกับ filterUnitsForAgency ฝั่ง client */
export function roomInAgencyScope(room: ClientRoom, scopes: AgencyScope[]): boolean {
  const matched = scopes.find((s) => s.projectId === permissionProjectIdOf(room));
  if (!matched || matched.status !== "active") return false;
  const cfg = matched.unitVisibility ?? { mode: "ALL" };

  if (cfg.mode === "AVAILABLE_ONLY" && room.Status !== "Available") return false;
  if (cfg.mode === "EXCLUDE_VIP") {
    const note = String(room.Note ?? "").toLowerCase();
    if (note.includes("vip") || note.includes("hold")) return false;
  }
  if (cfg.allowedBuildings?.length) {
    const b = upper(room.Building);
    if (!cfg.allowedBuildings.some((ab) => b === upper(ab) || b === `BUILDING ${upper(ab)}`)) return false;
  }
  if (cfg.allowedFloors?.length && !cfg.allowedFloors.includes(String(room.Floor ?? "").trim())) return false;
  if (cfg.allowedTypes?.length) {
    const t = String(room.Type ?? "").toLowerCase();
    if (!cfg.allowedTypes.some((at) => t.includes(at.toLowerCase()))) return false;
  }
  return true;
}

export interface ScopeOptions {
  /** ผู้ใช้เป็น Admin — เห็นทุกอย่าง */
  isAdmin: boolean;
  isAgency: boolean;
  /** UserPermission.projects (null = ยังไม่ได้ตั้งสิทธิ์ = เห็นทั้งหมด) */
  projects: Record<string, ProjectScope> | null;
  /** สิทธิ์โครงการของเอเจนซี่ (ใช้เมื่อ isAgency) */
  agencyScopes: AgencyScope[];
  /** มีสิทธิ์ customer.view ไหม — ไม่มี = ปิดชื่อ/เบอร์/ผู้จอง */
  canSeeCustomer: boolean;
  /**
   * เห็นราคาของห้องที่ไม่ว่างไหม — Admin, คนที่ดู Manager Dashboard (report.view ต้องใช้คิดยอดขาย) หรือแก้ราคาได้ (room.price_edit)
   * ไม่ระบุ = เห็น (ผู้เรียกเดิมที่ยังไม่ส่งค่านี้ทำงานเหมือนเดิม)
   */
  canSeeUnavailablePrices?: boolean;
}

/** กรองและปิดบังข้อมูลห้องตามสิทธิ์ของผู้ใช้คนนี้ */
export function scopeRooms(rooms: ClientRoom[], opts: ScopeOptions): ClientRoom[] {
  const visible = opts.isAdmin
    ? rooms
    : rooms.filter((r) => roomInUserScope(r, opts.projects) && (!opts.isAgency || roomInAgencyScope(r, opts.agencyScopes)));
  const priced = opts.canSeeUnavailablePrices === false ? visible.map(maskClientRoomPrices) : visible;
  return opts.canSeeCustomer ? priced : priced.map(maskClientRoom);
}
