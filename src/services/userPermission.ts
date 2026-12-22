import { apiFetch } from '../lib/apiClient';
import { Room } from '../types';

export type VisibilityMode = 'view' | 'create' | 'edit' | 'delete' | 'approve';

export interface ProjectPermissionConfig {
  enabled: boolean;
  buildings: {
    [buildingName: string]: boolean;
  };
}

export interface UserPermissionConfig {
  user_id: string;
  projects: {
    [projectId: string]: ProjectPermissionConfig;
  };
  functions: {
    [functionKey: string]: boolean;
  };
}

/* ------------------------------------------------------------------ */
/* โครงการ                                                             */
/* ------------------------------------------------------------------ */

/** โครงการหลักที่มีแท็บของตัวเอง — id ใช้เป็น key ใน UserPermissionConfig.projects */
export const PERMISSION_PROJECTS: { id: string; label: string; match: (p: string, b: string, room: string) => boolean }[] = [
  { id: 'lumina', label: 'Project LUMINA', match: (p, b, room) => p.includes('LUMINA') || b.includes('LUMINA') || b === 'HOUSE' || room.startsWith('L') },
  { id: 'olympus', label: 'OLYMPUS CITY GARDEN', match: (p, b, room) => p.includes('OLYMPUS') || p.includes('OPL') || b.includes('OLYMPUS') || ['APOLLO', 'BARCELON', 'CORSICA', 'DELOS', 'EDEN', 'FLORENCE'].some((x) => b.includes(x) || room.includes(x)) },
  { id: 'harmonia', label: 'HARMONIA CITY GARDEN', match: (p, b) => p.includes('HARMONIA') || p.includes('HAR') || b.includes('HARMONIA') || ['APUS', 'BELLA', 'CASTRO', 'DIAMOND'].some((x) => b.includes(x)) },
  { id: 'cgt', label: 'CITY GARDEN TOWER', match: (p, b) => p.includes('TOWER') || p.includes('CGT') || b.includes('TOWER') },
  { id: 'marina', label: 'MARINA GOLDEN BAY VICTORIA', match: (p, b) => p.includes('MARINA') || b.includes('MARINA') || b === 'MGB' },
  { id: 'loveit', label: 'Project LOVEIT', match: (p, b) => p.includes('LOVEIT') || p.includes('LOVE IT') || b.includes('LOVEIT') || (!p && (['A', 'B', 'C', 'D'].includes(b) || b.startsWith('BUILDING '))) },
];

/** id โครงการของห้องสำหรับระบบสิทธิ์: โครงการหลักใช้ id คงที่ (loveit, marina …) โครงการอื่นใช้ชื่อโครงการตัวพิมพ์เล็ก */
export const permissionProjectIdOf = (room: Pick<Room, 'Project' | 'Building' | 'Room'>): string => {
  const p = String(room.Project || '').toUpperCase().trim();
  const b = String(room.Building || '').toUpperCase().trim();
  const r = String(room.Room || '').toUpperCase().trim();
  const hit = PERMISSION_PROJECTS.find((x) => x.match(p, b, r));
  if (hit) return hit.id;
  if (p && !['UNDEFINED', 'NULL', 'FALSE'].includes(p)) return p.toLowerCase();
  return 'loveit';
};

/** โครงการ + ตึกที่มีอยู่จริงในข้อมูลห้อง (ใช้สร้างรายการในหน้าจัดการสิทธิ์) */
export interface ProjectCatalogEntry { id: string; label: string; buildings: { name: string; rooms: number }[]; rooms: number }
export const buildProjectCatalog = (rooms: Pick<Room, 'Project' | 'Building' | 'Room'>[]): ProjectCatalogEntry[] => {
  const map = new Map<string, ProjectCatalogEntry>();
  for (const r of rooms) {
    const id = permissionProjectIdOf(r);
    const known = PERMISSION_PROJECTS.find((x) => x.id === id);
    const entry = map.get(id) || { id, label: known?.label || String(r.Project || id).trim(), buildings: [], rooms: 0 };
    entry.rooms++;
    const b = String(r.Building || '').toUpperCase().trim();
    if (b) {
      const bl = entry.buildings.find((x) => x.name === b);
      if (bl) bl.rooms++; else entry.buildings.push({ name: b, rooms: 1 });
    }
    map.set(id, entry);
  }
  const order = PERMISSION_PROJECTS.map((x) => x.id);
  return [...map.values()]
    .map((e) => ({ ...e, buildings: e.buildings.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) }))
    .sort((a, b) => {
      const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.label.localeCompare(b.label);
    });
};

/** ห้องที่ผู้ใช้เห็นได้ตามสิทธิ์โครงการ/ตึก — ไม่มีการตั้งค่า = เห็นทั้งหมด, ปิดโครงการ = ไม่เห็น, ปิดตึก (false) = ไม่เห็นตึกนั้น */
export const filterRoomsByUserPermission = (rooms: Room[], userConfig: UserPermissionConfig | null, activeProjectId: string): Room[] => {
  if (!userConfig) return rooms;
  const allowed = (room: Room): boolean => {
    const id = permissionProjectIdOf(room);
    const cfg = userConfig.projects[id];
    if (!cfg) return true;
    if (cfg.enabled === false) return false;
    const b = String(room.Building || '').toUpperCase().trim();
    if (cfg.buildings && b && cfg.buildings[b] === false) return false;
    return true;
  };
  if (activeProjectId === 'ALL' || activeProjectId === 'other') return rooms.filter(allowed);
  const projectConfig = userConfig.projects[activeProjectId.toLowerCase()];
  if (projectConfig && projectConfig.enabled === false) return [];
  return rooms.filter(allowed);
};

/* ------------------------------------------------------------------ */
/* ฟังก์ชัน                                                             */
/* ------------------------------------------------------------------ */

export interface PermissionFunction {
  id: string;
  label: string;
  group: string;
  /** คำอธิบายว่าเปิดแล้วทำอะไรได้ (ไทย) */
  desc: string;
  /** บังคับใช้ที่ไหน: ui = ซ่อน/แสดงปุ่มและเมนู, api = เซิร์ฟเวอร์ตรวจด้วย */
  enforced: ('ui' | 'api')[];
}

export const FUNCTION_GROUPS = ['General', 'Sales', 'Quotation', 'Reports', 'Room Management', 'Project Management', 'Administration'] as const;

export const ALL_FUNCTIONS: PermissionFunction[] = [
  // General
  { id: 'inventory.view', label: 'View Inventory', group: 'General', desc: 'ดูผังห้อง แปลน และสถานะห้องของโครงการที่ได้รับสิทธิ์', enforced: ['ui'] },
  { id: 'inventory.unit_detail', label: 'View Unit Detail', group: 'General', desc: 'เปิดรายละเอียดห้อง (ราคา ขนาด รูป)', enforced: ['ui', 'api'] },
  { id: 'inventory.download', label: 'Download Matrix', group: 'General', desc: 'ดาวน์โหลด/พิมพ์ตาราง matrix เป็นไฟล์', enforced: ['ui'] },
  { id: 'inventory.print', label: 'Print', group: 'General', desc: 'สั่งพิมพ์ผังห้องและ matrix', enforced: ['ui'] },
  { id: 'customer.view', label: 'View Customer Info', group: 'General', desc: 'เห็นชื่อลูกค้า เบอร์โทร และเซลส์ผู้จองในรายละเอียดห้อง', enforced: ['api'] },
  // Sales
  { id: 'reservation.reserve', label: 'Hold / Reserve Unit', group: 'Sales', desc: 'เลือกห้องเพื่อกันห้อง (Pending) และจองห้อง (Reserved)', enforced: ['api'] },
  { id: 'reservation.cancel', label: 'Cancel Reservation', group: 'Sales', desc: 'ยกเลิกการกันห้อง/การจองของตนเอง', enforced: ['api'] },
  { id: 'booking.create', label: 'Create Booking', group: 'Sales', desc: 'บันทึกข้อมูลลูกค้าและทำรายการจอง (Waiting Payment)', enforced: ['api'] },
  { id: 'booking.confirm', label: 'Confirm Booking (Sold)', group: 'Sales', desc: 'ยืนยันการขาย เปลี่ยนสถานะห้องเป็น Booked/Sold', enforced: ['api'] },
  // Quotation
  { id: 'quotation.view', label: 'View Quotations', group: 'Quotation', desc: 'ดูใบเสนอราคาที่เคยสร้าง', enforced: ['ui'] },
  { id: 'quotation.create', label: 'Create Quotation', group: 'Quotation', desc: 'สร้างใบเสนอราคาจากหน้ารายละเอียดห้อง', enforced: ['ui'] },
  { id: 'quotation.discount', label: 'Special Price / Discount', group: 'Quotation', desc: 'ใส่ส่วนลด (Special Price) ในใบเสนอราคาได้ ไม่เกินเพดานที่กำหนด', enforced: ['ui'] },
  { id: 'quotation.approve', label: 'Approve Quotations', group: 'Quotation', desc: 'เมนู Quotation Approvals: อนุมัติ/ปฏิเสธคำขอใบเสนอราคา', enforced: ['ui', 'api'] },
  // Reports
  { id: 'report.view', label: 'Manager Dashboard', group: 'Reports', desc: 'เมนู Manager Dashboard: ยอดขาย สรุปสถานะ และรายงาน', enforced: ['ui', 'api'] },
  { id: 'report.export', label: 'Export Reports', group: 'Reports', desc: 'ส่งออกรายงานเป็น Excel/PDF', enforced: ['ui'] },
  // Room Management
  { id: 'room.view', label: 'Room Management — View', group: 'Room Management', desc: 'เมนู Room Management: ดูรายการห้องทั้งหมดแบบตาราง', enforced: ['ui', 'api'] },
  { id: 'room.edit', label: 'Room Management — Edit Room Info', group: 'Room Management', desc: 'แก้ไขข้อมูลห้อง (ประเภท ขนาด วิว ทิศ หมายเหตุ)', enforced: ['ui', 'api'] },
  { id: 'room.price_edit', label: 'Room Management — Edit Price', group: 'Room Management', desc: 'แก้ไขราคา TC / FQ / TQ', enforced: ['ui', 'api'] },
  { id: 'room.status_edit', label: 'Room Management — Edit Status', group: 'Room Management', desc: 'เปลี่ยนสถานะห้องและข้อมูลลูกค้าจากหน้า Room Management', enforced: ['ui', 'api'] },
  { id: 'room.delete', label: 'Room Management — Delete Room', group: 'Room Management', desc: 'ลบห้อง หรือลบทั้งโครงการ', enforced: ['ui', 'api'] },
  { id: 'room.import_export', label: 'Room Management — Import / Export', group: 'Room Management', desc: 'นำเข้าไฟล์ Excel/CSV และส่งออกรายการห้อง', enforced: ['ui', 'api'] },
  { id: 'room.images', label: 'Edit Room Images & Description', group: 'Room Management', desc: 'อัปโหลด/แก้ไขรูปและคำอธิบายในหน้ารายละเอียดห้อง', enforced: ['ui', 'api'] },
  // Project Management
  { id: 'project.view', label: 'Project Management — View', group: 'Project Management', desc: 'เมนู Project Management: ดูโครงการ อาคาร ชั้น แปลน', enforced: ['ui', 'api'] },
  { id: 'project.manage', label: 'Project Management — Create / Edit / Delete', group: 'Project Management', desc: 'สร้าง/แก้ไข/ลบโครงการ อาคาร ชั้น อัปโหลดแปลน นำเข้ายูนิต', enforced: ['ui', 'api'] },
  // Administration
  { id: 'admin.users', label: 'Manage Users', group: 'Administration', desc: 'เมนู User Management: เพิ่ม/แก้ไข/ลบผู้ใช้และรหัสผ่าน', enforced: ['ui', 'api'] },
  { id: 'admin.permissions', label: 'Permission Management', group: 'Administration', desc: 'เมนูจัดการสิทธิ์ผู้ใช้และ templates', enforced: ['ui', 'api'] },
  { id: 'admin.agency_permissions', label: 'Agency Permission Settings', group: 'Administration', desc: 'เมนู Permission Settings ของเอเจนซี่ (โครงการที่เอเจนซี่เห็น)', enforced: ['ui', 'api'] },
  { id: 'admin.integrations', label: 'Integrations / API Keys', group: 'Administration', desc: 'เมนู Integrations: สร้างและเพิกถอน API key สำหรับระบบภายนอก', enforced: ['ui', 'api'] },
  { id: 'admin.audit', label: 'Audit Log', group: 'Administration', desc: 'เมนู Audit Log: ดูและดาวน์โหลดประวัติการเข้าสู่ระบบ ออกใบเสนอราคา ดาวน์โหลด และงานผู้ดูแล', enforced: ['ui', 'api'] },
];

export const FUNCTION_IDS = new Set(ALL_FUNCTIONS.map((f) => f.id));

/**
 * โหมดตรวจสอบ (Audit) — เห็นทุกฟังก์ชันแต่แก้ไขอะไรไม่ได้เลย
 *
 * ตั้งใจไม่ใส่ไว้ใน ALL_FUNCTIONS เพราะนี่ไม่ใช่ "สิทธิ์ที่ได้เพิ่ม" แต่เป็นข้อจำกัดที่ครอบทับ
 * ถ้าใส่รวมไว้ template ที่เปิดทุกฟังก์ชัน (เช่น Admin) จะกวาดคีย์นี้ติดไปด้วยโดยไม่ตั้งใจ
 * ค่านี้ต้องตรงกับ READ_ONLY_FUNCTION ใน server/lib/readOnly.ts ซึ่งเป็นด่านที่บังคับจริง
 */
export const READ_ONLY_FUNCTION = 'system.read_only';

/**
 * ล็อกอินได้ทีละเครื่อง — ล็อกอินเครื่องใหม่แล้วเครื่องเดิมถูกเตะออก (กันใช้บัญชีเดียวกันพร้อมกัน)
 * ไม่ใส่ใน ALL_FUNCTIONS ด้วยเหตุผลเดียวกับโหมดตรวจสอบ: เป็นข้อจำกัด ไม่ใช่สิทธิ์ที่ได้เพิ่ม
 * ค่านี้ต้องตรงกับ SINGLE_DEVICE_FUNCTION ใน server/lib/singleSession.ts ซึ่งเป็นด่านที่บังคับจริง
 */
export const SINGLE_DEVICE_FUNCTION = 'system.single_device';

export const isSingleDeviceConfig = (config: Pick<UserPermissionConfig, 'functions'> | null | undefined): boolean =>
  config?.functions?.[SINGLE_DEVICE_FUNCTION] === true;

/** config นี้อยู่ในโหมดตรวจสอบหรือไม่ */
export const isReadOnlyConfig = (config: Pick<UserPermissionConfig, 'functions'> | null | undefined): boolean =>
  config?.functions?.[READ_ONLY_FUNCTION] === true;

export const functionsFrom = (ids: string[]): Record<string, boolean> => Object.fromEntries(ids.map((id) => [id, true]));
const GROUP = (g: string) => ALL_FUNCTIONS.filter((f) => f.group === g).map((f) => f.id);

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export interface PermissionTemplate {
  name: string;
  description: string;
  functions: Record<string, boolean>;
  /** ขอบเขตโครงการ (ถ้ามี) — ใช้แทนค่าเดิมเมื่อกดใช้ template */
  projects?: UserPermissionConfig['projects'];
  /** template ที่ผู้ใช้สร้างเอง (บันทึกในฐานข้อมูล) */
  custom?: boolean;
  id?: string;
}

const VIEW_BASE = ['inventory.view', 'inventory.unit_detail', 'inventory.download', 'inventory.print'];
const SALES_BASE = [...VIEW_BASE, 'customer.view', 'reservation.reserve', 'reservation.cancel', 'booking.create', 'quotation.view', 'quotation.create'];

export const PERMISSION_TEMPLATES: Record<string, PermissionTemplate> = {
  'Sales': { name: 'Sales', description: 'เซลส์ทั่วไป: ดูห้อง กันห้อง/จอง สร้างใบเสนอราคา (ไม่มีส่วนลด ไม่ยืนยันขาย)', functions: functionsFrom(SALES_BASE) },
  'Senior Sales': { name: 'Senior Sales', description: 'เซลส์อาวุโส: เหมือน Sales + ยืนยันขาย ใส่ส่วนลด และดู Dashboard', functions: functionsFrom([...SALES_BASE, 'booking.confirm', 'quotation.discount', 'report.view']) },
  'Closer': { name: 'Closer', description: 'ผู้ปิดการขาย: ยืนยันขาย ส่วนลด อนุมัติใบเสนอราคา และแก้สถานะห้องใน Room Management', functions: functionsFrom([...SALES_BASE, 'booking.confirm', 'quotation.discount', 'quotation.approve', 'report.view', 'room.view', 'room.status_edit']) },
  'Sales Admin': { name: 'Sales Admin', description: 'แอดมินฝ่ายขาย: Room Management ครบ (ยกเว้นลบ) นำเข้า/ส่งออก แก้รูปห้อง และดู Dashboard', functions: functionsFrom([...SALES_BASE, 'booking.confirm', 'report.view', 'report.export', 'room.view', 'room.edit', 'room.price_edit', 'room.status_edit', 'room.import_export', 'room.images', 'project.view']) },
  'Manager': { name: 'Manager', description: 'ผู้จัดการ: ทุกอย่างยกเว้นหมวด Administration', functions: functionsFrom(ALL_FUNCTIONS.filter((f) => !f.id.startsWith('admin.')).map((f) => f.id)) },
  'Project Manager': { name: 'Project Manager', description: 'ผู้ดูแลโครงการ: Project Management + Room Management ครบ ไม่ทำรายการขาย', functions: functionsFrom([...VIEW_BASE, 'customer.view', 'report.view', 'report.export', ...GROUP('Room Management'), ...GROUP('Project Management')]) },
  'Finance': { name: 'Finance', description: 'บัญชี/การเงิน: ดูห้อง ลูกค้า Dashboard และส่งออกรายงาน ไม่ทำรายการขาย', functions: functionsFrom([...VIEW_BASE, 'customer.view', 'quotation.view', 'report.view', 'report.export', 'room.view']) },
  'Marketing': { name: 'Marketing', description: 'การตลาด: ดูห้อง ดาวน์โหลด/พิมพ์ matrix แก้รูปและคำอธิบายห้อง', functions: functionsFrom([...VIEW_BASE, 'room.images', 'report.view']) },
  'Agency': { name: 'Agency', description: 'เอเจนซี่: ดูห้องและสร้างใบเสนอราคา (ไม่เห็นข้อมูลลูกค้า ไม่กันห้อง)', functions: functionsFrom([...VIEW_BASE, 'quotation.view', 'quotation.create']) },
  'Quotation Only': { name: 'Quotation Only', description: 'ออกใบเสนอราคาอย่างเดียว', functions: functionsFrom([...VIEW_BASE, 'quotation.view', 'quotation.create']) },
  'Read Only': { name: 'Read Only', description: 'ดูอย่างเดียว: ผังห้องและรายละเอียด ไม่ดาวน์โหลด ไม่ทำรายการ', functions: functionsFrom(['inventory.view', 'inventory.unit_detail']) },
  'Admin': { name: 'Admin', description: 'ทุกฟังก์ชัน รวม Administration', functions: functionsFrom(ALL_FUNCTIONS.map((f) => f.id)) },
  'Audit': {
    name: 'Audit',
    description: 'ผู้ตรวจสอบ: เห็นทุกฟังก์ชันและทุกข้อมูลในระบบ แต่แก้ไข/เพิ่ม/ลบอะไรไม่ได้เลย (เซิร์ฟเวอร์ปฏิเสธทุกคำขอที่เขียนข้อมูล)',
    functions: { ...functionsFrom(ALL_FUNCTIONS.map((f) => f.id)), [READ_ONLY_FUNCTION]: true },
  },
};

/** สรุปสิทธิ์ที่มีผลจริงของ config (ใช้แสดงในแท็บ Advanced และ tooltip) */
export const summarizePermissions = (config: UserPermissionConfig, catalog: ProjectCatalogEntry[] = []) => {
  const enabledFns = ALL_FUNCTIONS.filter((f) => config.functions[f.id]);
  const byGroup = FUNCTION_GROUPS.map((g) => ({ group: g, enabled: enabledFns.filter((f) => f.group === g).length, total: ALL_FUNCTIONS.filter((f) => f.group === g).length })).filter((g) => g.total);
  const projects = (catalog.length ? catalog.map((c) => c.id) : Object.keys(config.projects)).map((id) => {
    const cfg = config.projects[id];
    const entry = catalog.find((c) => c.id === id);
    const disabledBuildings = cfg?.buildings ? Object.entries(cfg.buildings).filter(([, v]) => v === false).map(([k]) => k) : [];
    return { id, label: entry?.label || id, access: !cfg || cfg.enabled !== false, disabledBuildings };
  });
  const unknown = Object.keys(config.functions).filter((k) => config.functions[k] && k !== READ_ONLY_FUNCTION && k !== SINGLE_DEVICE_FUNCTION && !FUNCTION_IDS.has(k));
  return { functions: enabledFns.length, totalFunctions: ALL_FUNCTIONS.length, byGroup, projects, unknownFunctions: unknown, readOnly: isReadOnlyConfig(config), singleDevice: isSingleDeviceConfig(config) };
};

/* ------------------------------------------------------------------ */
/* API                                                                 */
/* ------------------------------------------------------------------ */

export const getUserPermissionsFromFirebase = async (userId: string): Promise<UserPermissionConfig | null> => {
  try {
    const res = await apiFetch<{ data: UserPermissionConfig | null }>(`/api/users/${encodeURIComponent(userId)}/permissions`);
    return res?.data || null;
  } catch (e) {
    console.warn('User permission fetch warning (ignored)');
  }
  return null;
};

export const saveUserPermissionsToFirebase = async (userId: string, config: UserPermissionConfig) => {
  await apiFetch(`/api/users/${encodeURIComponent(userId)}/permissions`, {
    method: 'PUT',
    body: JSON.stringify({ projects: config.projects, functions: config.functions }),
  });
};

/** กำหนดสิทธิ์ชุดเดียวกันให้ผู้ใช้หลายคน */
export const bulkSaveUserPermissions = async (userIds: string[], config: Pick<UserPermissionConfig, 'projects' | 'functions'>) => {
  return apiFetch<{ message: string; data: unknown[] }>(`/api/users/permissions/bulk`, {
    method: 'PUT',
    body: JSON.stringify({ userIds, permissions: { projects: config.projects, functions: config.functions } }),
  });
};

/** templates ที่ผู้ดูแลสร้างเอง (เก็บในฐานข้อมูล) */
export const listCustomTemplates = async (): Promise<PermissionTemplate[]> => {
  const res = await apiFetch<{ data: { id: string; name: string; description: string; projects: UserPermissionConfig['projects']; functions: Record<string, boolean> }[] }>('/api/admin/permission-templates');
  return (res?.data || []).map((t) => ({ ...t, custom: true }));
};
export const saveCustomTemplate = async (t: { name: string; description: string; projects?: UserPermissionConfig['projects']; functions: Record<string, boolean> }) => {
  return apiFetch<{ data: { id: string } }>('/api/admin/permission-templates', { method: 'POST', body: JSON.stringify(t) });
};
export const deleteCustomTemplate = async (id: string) => apiFetch(`/api/admin/permission-templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
