import { apiFetch } from '../lib/apiClient';

/** Project Management — client API */

export type UnitCounts = { total: number; available: number; holding: number; reserved: number; booked: number; sold: number; blocked: number; inactive: number; maintenance: number };

export interface ProjectSettings {
  enableBooking: boolean; enableHolding: boolean; enableReservation: boolean; enableQuotation: boolean; enableAgency: boolean;
  enableFloorPlan: boolean; enableRoomMatrix: boolean; enablePayment: boolean; currency: string; taxPercent: number; quotationValidityDays: number;
}

export interface ProjectSummary {
  id: string; name: string; code: string; type: string; developer: string; location: string; address: string; description: string;
  logoUrl: string; logoThumbUrl: string; status: 'active' | 'inactive'; settings: ProjectSettings; sitePlanUrl: string; sitePlanShapes: SitePlanShape[];
  sortOrder: number; createdBy: string; createdAt: string; updatedAt: string;
  buildingsCount: number; floorsCount: number; floorPlansCount: number; units: UnitCounts;
}

export interface PlanPoint { x: number; y: number }
export interface PlanShape { id: string; room: string; type: 'rect' | 'polygon'; points: PlanPoint[]; label?: PlanPoint }
export interface SitePlanShape { id: string; buildingId: string; label: string; type: 'rect' | 'polygon'; points: PlanPoint[] }

export interface FloorPlanRef { id: string; version: number; fileUrl: string; mime: string; width: number; height: number; shapesCount: number; updatedAt: string }
export interface FloorInfo { id: string; number: number; label: string; prefix: string; layoutUrl: string; unitsCount: number; sortOrder: number; units: UnitCounts; plan: FloorPlanRef | null }
export interface BuildingInfo { id: string; name: string; code: string; type: string; floorsCount: number; unitsPerFloor: number; imageUrl: string; planUrl: string; status: string; sortOrder: number; units: UnitCounts; floors: FloorInfo[] }
export interface RoomTypeInfo {
  id: string; name: string; sqm: number; bedrooms: number; bathrooms: number; standardPrice: number; imageUrl: string; description: string; sortOrder: number;
  /** แบบที่เอามารวมกัน คั่นด้วย " + " เช่น "TYPE 007 + TYPE 008" · ว่าง = แบบเดี่ยว */
  combinesTypes: string;
  /** ห้องจริงที่ใช้แบบนี้อยู่ — คิดจาก Room.type ไม่ใช่ค่าที่เก็บไว้ในแม่แบบ */
  units: number;
  available: number;
  buildings: string[];
  /** ขนาด/ราคาจากห้องจริง — null เมื่อยังไม่มีห้องไหนใช้แบบนี้ */
  actual?: ActualFromUnits | null;
}

/**
 * ขนาด/ราคาที่อ่านจากห้องจริง (ข้อมูลชุดเดียวกับหน้า Matrix) ไม่ใช่ค่าที่เก็บไว้ในแม่แบบ
 * ใช้ค่าที่พบบ่อยที่สุด · null = ไม่มีห้องไหนกรอกค่านั้นไว้เลย (คนละเรื่องกับ 0 ที่แปลว่าฟรี)
 * TC = Thai Company · FQ = Foreign Quota · TQ = Thai Quota
 */
export interface ActualFromUnits {
  sqm: number | null; sqmMin: number | null; sqmMax: number | null;
  price: number | null; priceTC: number | null; priceFQ: number | null; priceTQ: number | null;
}

/** ประเภทที่ห้องจริงใช้อยู่ แต่ยังไม่มีแม่แบบในตาราง RoomType */
export interface TypeUsage { name: string; units: number; available: number; buildings: string[]; actual?: ActualFromUnits | null }
/** หนึ่งช่องในตาราง ตึก × ชั้น × แบบห้อง — คิดจากห้องจริง (Room.type) */
export interface TypeFloorCell { building: string; floor: string; type: string; units: number; available: number }
export interface ProjectDetail extends Omit<ProjectSummary, 'buildingsCount' | 'floorsCount' | 'floorPlansCount'> { buildings: BuildingInfo[]; roomTypes: RoomTypeInfo[]; typesWithoutTemplate: TypeUsage[]; typeMatrix: TypeFloorCell[] }

export interface FloorPlanDetail {
  id: string; projectId: string; buildingId: string | null; floorId: string | null; version: number; fileUrl: string; sourceUrl: string; mime: string; width: number; height: number; shapes: PlanShape[];
  project: { name: string; code: string }; building: { name: string } | null; floor: { label: string; number: number } | null;
  rooms: { room: string; status: string; note: string; type: string; size: string; price: number; priceTC: number; priceFQ: number; priceTQ: number; quota: string; unified: string }[];
  versions: { id: string; version: number; createdAt: string; createdBy: string }[];
}

export interface PublicFloorPlans {
  project: { id: string; name: string; code: string; logoThumbUrl: string; sitePlanUrl: string; sitePlanShapes: SitePlanShape[] } | null;
  buildings: { id: string; name: string; code: string; planUrl: string; imageUrl: string; floors: { id: string; number: number; label: string; layoutUrl: string; unitsCount: number }[] }[];
  plans: { id: string; buildingId: string | null; floorId: string | null; version: number; fileUrl: string; mime: string; width: number; height: number; shapes: PlanShape[]; updatedAt: string }[];
}

export interface ProjectDashboard {
  project: ProjectSummary; units: UnitCounts; salesValue: number; averagePrice: number; occupancy: number; inventoryValue: number;
  salesByMonth: { month: string; units: number; value: number }[];
  unitsByStatus: { name: string; value: number }[];
  salesByBuilding: { name: string; total: number; sold: number; available: number; value: number }[];
  salesByFloor: { name: string; total: number; sold: number; available: number; value: number }[];
  priceRange: { name: string; total: number; sold: number }[];
  roomTypePerformance: { name: string; total: number; sold: number; available: number; value: number }[];
}

export interface ImportPreviewRow { line: number; project: string; building: string; floor: string; room: string; type: string; size: string; price: number; quota: string; status: string; result: 'valid' | 'existing' | 'duplicate' | 'invalid'; note: string }
export interface ImportPreview { summary: { total: number; valid: number; existing: number; duplicate: number; invalid: number }; rows: ImportPreviewRow[]; projects: string[] }

const j = (body: unknown) => JSON.stringify(body);

export const listProjects = () => apiFetch<{ data: ProjectSummary[] }>('/api/admin/projects').then((r) => r.data);
export const listPublicProjects = () => apiFetch<{ data: Pick<ProjectSummary, 'id' | 'name' | 'code' | 'type' | 'logoThumbUrl' | 'logoUrl' | 'status' | 'settings'>[] }>('/api/projects').then((r) => r.data);
export const getProject = (id: string) => apiFetch<{ data: ProjectDetail }>(`/api/admin/projects/${encodeURIComponent(id)}`).then((r) => r.data);
export const createProject = (body: Record<string, unknown>) => apiFetch<{ data: ProjectSummary }>('/api/admin/projects', { method: 'POST', body: j(body) }).then((r) => r.data);
export const updateProject = (id: string, body: Record<string, unknown>) => apiFetch<{ data: ProjectSummary }>(`/api/admin/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: j(body) }).then((r) => r.data);
export const deleteProject = (id: string, confirm: string, deleteRooms: boolean) => apiFetch<{ deletedRooms: number }>(`/api/admin/projects/${encodeURIComponent(id)}`, { method: 'DELETE', body: j({ confirm, deleteRooms }) });
export const cloneProject = (id: string, body: { name: string; code: string; copyUnits: boolean; copyFloorPlans: boolean; copyRoomTypes: boolean }) => apiFetch<{ data: ProjectSummary; units: number }>(`/api/admin/projects/${encodeURIComponent(id)}/clone`, { method: 'POST', body: j(body) });
/** ผลตรวจความครบถ้วนของข้อมูลโครงการ — อ่านอย่างเดียว */
export interface ProjectCheckItem { key: string; name: string; ok: boolean; detail: string; items: string[] }
export interface ProblemRoom { room: string; building: string; reason: string }
export interface ProjectCheckResult {
  project: string;
  checks: ProjectCheckItem[];
  problems: number;
  problemRooms: ProblemRoom[];
  counted: { rooms: number; types: number; planTypes: number };
}
export const checkProjectData = (id: string) =>
  apiFetch<{ data: ProjectCheckResult }>(`/api/admin/projects/${encodeURIComponent(id)}/check`).then((r) => r.data);

export const getProjectDashboard = (id: string) => apiFetch<{ data: ProjectDashboard }>(`/api/admin/projects/${encodeURIComponent(id)}/dashboard`).then((r) => r.data);
export const syncProjectsFromRooms = () => apiFetch<{ projects: number; buildings: number; floors: number }>('/api/admin/projects/sync-from-rooms', { method: 'POST', body: '{}' });

export const createBuilding = (projectId: string, body: Record<string, unknown>) => apiFetch<{ data: BuildingInfo; floorsCreated: number }>(`/api/admin/projects/${encodeURIComponent(projectId)}/buildings`, { method: 'POST', body: j(body) });
export const updateBuilding = (id: string, body: Record<string, unknown>) => apiFetch<{ data: BuildingInfo }>(`/api/admin/buildings/${encodeURIComponent(id)}`, { method: 'PATCH', body: j(body) });
export const deleteBuilding = (id: string, deleteRooms: boolean) => apiFetch<{ deletedRooms: number }>(`/api/admin/buildings/${encodeURIComponent(id)}`, { method: 'DELETE', body: j({ deleteRooms }) });

export const addFloors = (buildingId: string, body: Record<string, unknown>) => apiFetch<{ created?: number; skipped?: number; data?: FloorInfo }>(`/api/admin/buildings/${encodeURIComponent(buildingId)}/floors`, { method: 'POST', body: j(body) });
export const updateFloor = (id: string, body: Record<string, unknown>) => apiFetch<{ data: FloorInfo }>(`/api/admin/floors/${encodeURIComponent(id)}`, { method: 'PATCH', body: j(body) });
export const deleteFloor = (id: string, deleteRooms: boolean) => apiFetch<{ deletedRooms: number }>(`/api/admin/floors/${encodeURIComponent(id)}`, { method: 'DELETE', body: j({ deleteRooms }) });
export const generateUnits = (floorId: string, body: Record<string, unknown>) => apiFetch<{ created?: number; skipped: number; codes?: string[]; create?: string[]; dryRun?: boolean; warning?: string | null }>(`/api/admin/floors/${encodeURIComponent(floorId)}/units`, { method: 'POST', body: j(body) });

export const uploadFloorPlan = (floorId: string, body: { file: string; source?: string; width: number; height: number }) => apiFetch<{ data: { id: string; version: number; fileUrl: string; shapes: PlanShape[] } }>(`/api/admin/floors/${encodeURIComponent(floorId)}/plan`, { method: 'POST', body: j(body) }).then((r) => r.data);

/** แบบห้องแต่ละไทป์ของชั้นนั้น (Layout Reference) — ส่งค่าว่างเพื่อล้างกลับไปใช้ของทั้งตึก */
export const uploadFloorLayout = (floorId: string, file: string) =>
  apiFetch<{ data: { id: string; layoutUrl: string } }>(`/api/admin/floors/${encodeURIComponent(floorId)}/layout`, { method: 'POST', body: j({ file }) }).then((r) => r.data);

/** คัดลอกแปลนจากชั้นอื่นที่ผังเหมือนกัน — คัดลอกรูป + กรอบห้อง แล้วแปลงเลขห้องให้ตรงชั้นปลายทาง */
export const copyFloorPlanFrom = (floorId: string, fromFloorId: string) =>
  apiFetch<{
    data: { id: string; version: number; fileUrl: string; shapes: PlanShape[] };
    from: { floorId: string; label: string; building: string; version: number };
    mapped: number; unmapped: string[]; shapes: number;
  }>(`/api/admin/floors/${encodeURIComponent(floorId)}/plan/copy`, { method: 'POST', body: j({ fromFloorId }) });
export const getFloorPlan = (id: string) => apiFetch<{ data: FloorPlanDetail }>(`/api/admin/floor-plans/${encodeURIComponent(id)}`).then((r) => r.data);
export const saveFloorPlanShapes = (id: string, shapes: PlanShape[], size?: { width: number; height: number }) => apiFetch<{ data: { id: string; version: number; shapes: PlanShape[] } }>(`/api/admin/floor-plans/${encodeURIComponent(id)}`, { method: 'PATCH', body: j({ shapes, ...(size || {}) }) }).then((r) => r.data);
export const deleteFloorPlan = (id: string) => apiFetch(`/api/admin/floor-plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const fetchPublicFloorPlans = (projectName: string) => apiFetch<{ data: PublicFloorPlans }>(`/api/floor-plans?project=${encodeURIComponent(projectName)}`).then((r) => r.data);

/** แบบห้องที่สรุปจากห้องจริง ยังไม่ได้เขียนลงฐานข้อมูล (POST .../room-types/generate) */
export interface PlannedRoomType {
  name: string;
  type: string;
  units: number;
  sqm: number | null;
  sqmRange: { min: number; max: number } | null;
  standardPrice: number | null;
  bedrooms: number | null;
  missingSize: number;
  missingPrice: number;
  buildings: string[];
  exists: boolean;
}

export interface RoomTypePlan {
  types: PlannedRoomType[];
  skipped: { nonSellable: number; noType: number };
  created: number;
  applied: boolean;
}

/** apply=false คือดูแผนอย่างเดียว ไม่เขียนอะไร · perBuilding=true แยกแบบห้องตามตึก */
export const generateRoomTypes = (projectId: string, apply: boolean, perBuilding = false) =>
  apiFetch<{ data: RoomTypePlan }>(`/api/admin/projects/${encodeURIComponent(projectId)}/room-types/generate`, { method: 'POST', body: j({ apply, perBuilding }) }).then((r) => r.data);

export const createRoomType = (projectId: string, body: Record<string, unknown>) => apiFetch<{ data: RoomTypeInfo }>(`/api/admin/projects/${encodeURIComponent(projectId)}/room-types`, { method: 'POST', body: j(body) });
/** `renamed` = จำนวนห้องที่ตามไปเปลี่ยนชื่อประเภทให้ · `applied` = จำนวนห้องว่างที่ปรับขนาด/ราคาตามแม่แบบ */
export const updateRoomType = (id: string, body: Record<string, unknown>) => apiFetch<{ data: RoomTypeInfo; applied: number; renamed: number; imagesApplied: number }>(`/api/admin/room-types/${encodeURIComponent(id)}`, { method: 'PATCH', body: j(body) });
export const deleteRoomType = (id: string) => apiFetch(`/api/admin/room-types/${encodeURIComponent(id)}`, { method: 'DELETE' });

/** เลขห้องที่ใช้ประเภทนี้ — ดึงตอนกดดูเท่านั้น ไม่โหลดมารอไว้ทุกแบบ */
export const listRoomCodesByType = (project: string, type: string) =>
  apiFetch<{ data: { Room: string; Building: string; Floor: string; Status: string }[]; total: number }>(
    `/api/admin/rooms/list?${new URLSearchParams({ project, type, limit: '500', sort: 'room', order: 'asc' })}`,
  ).then((r) => ({ rooms: r.data ?? [], total: r.total ?? 0 }));

export const previewImport = (rows: Record<string, unknown>[], project?: string) => apiFetch<ImportPreview>('/api/admin/projects/import-preview', { method: 'POST', body: j({ rows, project }) });
export const importRooms = (rows: Record<string, unknown>[], mode: 'upsert' | 'update' | 'replace') => apiFetch<{ created: number; updated: number; deleted: number; skipped: number; total: number; prefixed?: number; prefixes?: Record<string, Record<string, string>> }>('/api/admin/rooms/import', { method: 'POST', body: j({ rooms: rows, mode }) });

/** สี/ป้ายของสถานะกลาง (ใช้ในการ์ด แปลน แดชบอร์ด) */
export const STATUS_COLORS: Record<string, { fill: string; text: string; label: string }> = {
  AVAILABLE: { fill: '#10b981', text: '#065f46', label: 'Available' },
  HOLDING: { fill: '#f59e0b', text: '#78350f', label: 'Holding' },
  RESERVED: { fill: '#f97316', text: '#7c2d12', label: 'Reserved' },
  BOOKED: { fill: '#3b82f6', text: '#1e3a8a', label: 'Booked' },
  SOLD: { fill: '#ef4444', text: '#7f1d1d', label: 'Sold' },
  BLOCKED: { fill: '#64748b', text: '#0f172a', label: 'Blocked' },
  NO_ACTIVE: { fill: '#94a3b8', text: '#1e293b', label: 'Inactive' },
  MAINTENANCE: { fill: '#a855f7', text: '#581c87', label: 'Maintenance' },
};

/** สถานะห้องในระบบ → สถานะกลาง (ตรรกะเดียวกับ server/lib/projects.ts) */
/**
 * กติกาเดียวกับ unifiedStatus() ฝั่งเซิร์ฟเวอร์ (server/lib/projects.ts)
 * คำสถานะนับเฉพาะเมื่ออยู่ต้นแท็ก (หมายเหตุคั่นแท็กด้วย "|") เพราะหมายเหตุส่วนใหญ่
 * เป็นเงื่อนไขการขายที่พิมพ์เอง เช่น "Free 1 year Maintenance fee" ซึ่งต้องไม่ถูกนับ
 */
const hasStatusTag = (note: string | undefined, re: RegExp): boolean =>
  String(note || '').split('|').some((tag) => re.test(tag.trim()));

export function unifiedStatusOf(room: { Status?: string; Note?: string }): keyof typeof STATUS_COLORS {
  // MAINTENANCE เข้มกว่าคำอื่น — "Maintenance fee 1 Year" เป็นเงื่อนไขการขาย ไม่ใช่สถานะห้อง
  if (hasStatusTag(room.Note, /^MAINTENANCE(?:$|\s*[-–—:;,.()/])/i)) return 'MAINTENANCE';
  if (hasStatusTag(room.Note, /^BLOCKED\b/i)) return 'BLOCKED';
  if (hasStatusTag(room.Note, /^(?:NO\s*ACT(?:IVE|ICE|VE)?|NOT\s*ACTIVE|IN\s*ACTIVE)\b/i)) return 'NO_ACTIVE';
  switch (room.Status) {
    case 'Booked': return 'SOLD';
    case 'Waiting Payment': return 'BOOKED';
    case 'Reserved': return 'RESERVED';
    case 'Pending': return 'HOLDING';
    default: return 'AVAILABLE';
  }
}

/** ห้องที่ปิดไม่ให้ซื้อขาย (หมายเหตุ NO ACTIVE / BLOCKED / MAINTENANCE) — เหมือน isClosedRoom ฝั่งเซิร์ฟเวอร์ */
export const isClosedRoom = (room: { Status?: string; Note?: string }): boolean => {
  const u = unifiedStatusOf(room);
  return u === 'NO_ACTIVE' || u === 'BLOCKED' || u === 'MAINTENANCE';
};
