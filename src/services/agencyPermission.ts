
import { apiFetch, getToken } from '../lib/apiClient';

/** ดึงสิทธิ์ของเอเจนซี่ที่ล็อกอินอยู่จาก API แล้วเก็บไว้ใน localStorage */
export const syncMyAgencyPermissions = async (): Promise<void> => {
  if (!getToken()) return;
  try {
    const { data } = await apiFetch<{ data: AgencyProjectPermission[] }>('/api/agency/my-permissions');
    if (Array.isArray(data) && data.length > 0) {
      const mine = data[0].agency_id;
      const others = getAgencyProjectPermissions().filter(p => p.agency_id !== mine);
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...others, ...data]));
    }
  } catch (e) {
    console.error("Failed to sync my agency permissions", e);
  }
};
import { Room, SaleUser } from '../types';
import { PROJECTS } from '../constants';

export interface UnitVisibilityConfig {
  mode: 'ALL' | 'AVAILABLE_ONLY' | 'EXCLUDE_VIP' | 'CUSTOM';
  allowedBuildings?: string[]; // e.g. ['A', 'B']
  allowedFloors?: string[]; // e.g. ['1', '2', '3']
  allowedTypes?: string[]; // e.g. ['Studio', '1 Bed']
}

export type ProjectActionPermission = 
  | 'view' 
  | 'download' 
  | 'reserve' 
  | 'cancel_reservation' 
  | 'create_lead' 
  | 'view_promotion' 
  | 'view_commission' 
  | 'upload_documents'
  | 'create_quotation';

export interface AgencyProjectPermission {
  id: string; // `${agency_id}_${project_id}`
  agency_id: string; // matches SaleUser.id
  project_id: string; // e.g., 'loveit', 'lumina', 'olympus', 'harmonia', 'cgt', 'other'
  status: 'active' | 'disabled';
  created_at: string;
  updated_at: string;
  assigned_by: string; // admin user name
  roles: ProjectActionPermission[];
  unit_visibility: UnitVisibilityConfig;
}

export interface ProjectSummary {
  id: string;
  name: string;
  type: string;
  image: string;
  totalUnits: number;
  availableUnits: number;
  bookableUnits: number;
  lastUpdated: string;
  latestPromotion: string;
  permissions: ProjectActionPermission[];
}

const STORAGE_KEY = 'agency_project_permissions';

export const ALL_ACTION_PERMISSIONS: { id: ProjectActionPermission; label: string; desc: string }[] = [
  { id: 'view', label: 'View Project (ดูข้อมูลโครงการ)', desc: 'Access project details, matrix, floor plans, and unit status' },
  { id: 'create_quotation', label: 'Can Create Quotation (สร้างใบเสนอราคา)', desc: 'Generate, print PDF, and share quotations via Email, LINE, WhatsApp without reservation rights' },
  { id: 'download', label: 'Download Price List (ดาวน์โหลด)', desc: 'Export and print price lists and brochures' },
  { id: 'reserve', label: 'Reserve Unit (จองห้อง)', desc: 'Make unit reservations and hold bookings' },
  { id: 'cancel_reservation', label: 'Cancel Reservation (ยกเลิกการจอง)', desc: 'Cancel pending or waiting bookings' },
  { id: 'create_lead', label: 'Create Lead (สร้าง Lead)', desc: 'Register new customer leads for project' },
  { id: 'view_promotion', label: 'View Promotion (ดูโปรโมชัน)', desc: 'Access active sales promotions and discounts' },
  { id: 'view_commission', label: 'View Commission (ดูคอมมิชชัน)', desc: 'View agency commission rates and structures' },
  { id: 'upload_documents', label: 'Upload Documents (อัปโหลดเอกสาร)', desc: 'Upload customer identification & contract files' },
];

export const DEFAULT_FULL_PERMISSIONS: ProjectActionPermission[] = [
  'view', 'create_quotation', 'download', 'reserve', 'create_lead', 'view_promotion', 'upload_documents'
];

// Helper to seed initial permissions for existing agencies if not set
export const getAgencyProjectPermissions = (): AgencyProjectPermission[] => {
  if (typeof window === 'undefined') return [];
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      // Ensure risingstar is in the list
      const hasRisingStar = parsed.some(p => p.agency_id === 'risingstar');
      if (!hasRisingStar) {
        const newPerms = [];
        ['loveit', 'lumina', 'olympus'].forEach(projId => {
          newPerms.push({
            id: 'risingstar_' + projId,
            agency_id: 'risingstar',
            project_id: projId,
            status: 'active',
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            assigned_by: 'System Admin',
            roles: [...DEFAULT_FULL_PERMISSIONS],
            unit_visibility: { mode: 'ALL' }
          });
        });
        const combined = [...parsed, ...newPerms];
        saveAgencyProjectPermissions(combined);
        return combined;
      }
      return parsed;
    } catch (e) {
      console.error('Failed to parse agency permissions', e);
    }
  }

  // Default seed data for existing agency accounts so they work out of the box
  const seedAgencies = ['risingstar', 'anna', 'dee', 'taya', 'park', 'oleg', 'harry', 'acc'];
  const defaultPermissions: AgencyProjectPermission[] = [];
  
  seedAgencies.forEach((agencyId) => {
    // Grant LoveIt and Lumina as default active projects
    const projectsToAssign = ['loveit', 'lumina', 'olympus'];
    projectsToAssign.forEach((projId) => {
      defaultPermissions.push({
        id: `${agencyId}_${projId}`,
        agency_id: agencyId,
        project_id: projId,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        assigned_by: 'System Admin',
        roles: [...DEFAULT_FULL_PERMISSIONS],
        unit_visibility: { mode: 'ALL' }
      });
    });
  });

  saveAgencyProjectPermissions(defaultPermissions);
  return defaultPermissions;
};

export const saveAgencyProjectPermissions = (perms: AgencyProjectPermission[]) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(perms));
  // บันทึกลงฐานข้อมูลผ่าน API (ต้องเป็น Admin; ถ้าไม่ใช่ backend จะปฏิเสธและเราเก็บไว้เฉพาะเครื่องนี้)
  if (getToken()) {
    apiFetch('/api/admin/agency-permissions', { method: 'POST', body: JSON.stringify({ permissions: perms }) })
      .catch((e) => console.warn('Agency permission save skipped:', (e as Error).message));
  }
};

/** โหลดสิทธิ์เอเจนซี่ทั้งหมดจากฐานข้อมูล (ต้องล็อกอิน) */
export const syncAgencyPermissionsFromFirebase = async () => {
  if (!getToken()) return null;
  try {
    const { data } = await apiFetch<{ data: AgencyProjectPermission[] }>('/api/admin/agency-permissions');
    if (Array.isArray(data)) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return data;
    }
  } catch (e) {
    console.warn('Agency permission sync warning (ignored)', (e as Error).message);
  }
  return null;
};

export const getAssignedProjectsForAgency = (agencyId: string): AgencyProjectPermission[] => {
  const all = getAgencyProjectPermissions();
  return all.filter((p) => p.agency_id === agencyId && p.status === 'active');
};

export const setAgencyProjectPermission = (perm: AgencyProjectPermission) => {
  const all = getAgencyProjectPermissions();
  const existingIndex = all.findIndex((p) => p.id === perm.id);
  if (existingIndex >= 0) {
    all[existingIndex] = { ...perm, updated_at: new Date().toISOString() };
  } else {
    all.push({ ...perm, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  }
  saveAgencyProjectPermissions(all);
};

export const deleteAgencyProjectPermission = (agencyId: string, projectId: string) => {
  const all = getAgencyProjectPermissions();
  const filtered = all.filter((p) => !(p.agency_id === agencyId && p.project_id === projectId));
  saveAgencyProjectPermissions(filtered);
};

export const bulkAssignAgencyProjects = (
  agencyIds: string[],
  projectIds: string[],
  roles: ProjectActionPermission[],
  unitVisibility: UnitVisibilityConfig,
  assignedBy: string = 'Admin'
) => {
  const all = getAgencyProjectPermissions();
  const now = new Date().toISOString();

  agencyIds.forEach((agencyId) => {
    projectIds.forEach((projectId) => {
      const id = `${agencyId}_${projectId}`;
      const idx = all.findIndex((p) => p.id === id);
      if (idx >= 0) {
        all[idx] = {
          ...all[idx],
          status: 'active',
          roles: [...roles],
          unit_visibility: { ...unitVisibility },
          updated_at: now,
          assigned_by: assignedBy
        };
      } else {
        all.push({
          id,
          agency_id: agencyId,
          project_id: projectId,
          status: 'active',
          created_at: now,
          updated_at: now,
          assigned_by: assignedBy,
          roles: [...roles],
          unit_visibility: { ...unitVisibility }
        });
      }
    });
  });

  saveAgencyProjectPermissions(all);
};

export const hasAgencyProjectPermission = (
  agencyId: string | undefined,
  projectId: string,
  action: ProjectActionPermission = 'view'
): boolean => {
  if (!agencyId) return true; // Non-agency staff or guest
  const perms = getAssignedProjectsForAgency(agencyId);
  const matched = perms.find((p) => p.project_id === projectId);
  if (!matched || matched.status !== 'active') return false;
  return matched.roles ? matched.roles.includes(action) : true;
};

export const filterUnitsByAgencyPermission = (
  units: Room[],
  agencyId: string | undefined,
  projectId: string
): Room[] => {
  if (!agencyId) return units;
  
  if (projectId === 'ALL') {
    return units.filter(u => {
      const p = String(u.Project || "").toUpperCase().trim();
      const b = String(u.Building || "").toUpperCase().trim();
      let roomProj = 'other';
      if (p.includes("LOVEIT") || p.includes("LOVE IT") || ["A","B","C","D"].includes(b)) roomProj = 'loveit';
      else if (p.includes("LUMINA") || b.includes("LUMINA") || b === "HOUSE") roomProj = 'lumina';
      else if (p.includes("OLYMPUS") || p.includes("OPL")) roomProj = 'olympus';
      else if (p.includes("HARMONIA") || p.includes("HAR")) roomProj = 'harmonia';
      else if (p.includes("TOWER") || p.includes("CGT")) roomProj = 'cgt';
      else if (p.includes("MARINA")) roomProj = 'marina';
      
      const perms = getAssignedProjectsForAgency(agencyId);
      const matched = perms.find((p) => p.project_id === roomProj);
      if (!matched || matched.status !== 'active') return false;
      const config = matched.unit_visibility || { mode: 'ALL' };
      
      // Mode filter
      if (config.mode === 'AVAILABLE_ONLY' && u.Status !== 'Available') return false;
      if (config.mode === 'EXCLUDE_VIP' && (u.Note?.toLowerCase().includes('vip') || u.Note?.toLowerCase().includes('hold'))) return false;
      
      // Buildings filter
      if (config.allowedBuildings && config.allowedBuildings.length > 0) {
        const ub = String(u.Building || '').toUpperCase().trim();
        const match = config.allowedBuildings.some((ab) => ub === ab.toUpperCase() || ub === `BUILDING ${ab.toUpperCase()}`);
        if (!match) return false;
      }
      return true;
    });
  }

  const perms = getAssignedProjectsForAgency(agencyId);

  const matched = perms.find((p) => p.project_id === projectId);
  if (!matched || matched.status !== 'active') return [];

  const config = matched.unit_visibility || { mode: 'ALL' };

  return units.filter((u) => {
    // Mode filter
    if (config.mode === 'AVAILABLE_ONLY' && u.Status !== 'Available') {
      return false;
    }
    if (config.mode === 'EXCLUDE_VIP' && (u.Note?.toLowerCase().includes('vip') || u.Note?.toLowerCase().includes('hold'))) {
      return false;
    }

    // Buildings filter
    if (config.allowedBuildings && config.allowedBuildings.length > 0) {
      const b = String(u.Building || '').toUpperCase().trim();
      const match = config.allowedBuildings.some((ab) => b === ab.toUpperCase() || b === `BUILDING ${ab.toUpperCase()}`);
      if (!match) return false;
    }

    // Floor filter
    if (config.allowedFloors && config.allowedFloors.length > 0) {
      const f = String(u.Floor || '').trim();
      if (!config.allowedFloors.includes(f)) return false;
    }

    // Unit type filter
    if (config.allowedTypes && config.allowedTypes.length > 0) {
      const t = String(u.Type || '').toLowerCase();
      const match = config.allowedTypes.some((at) => t.includes(at.toLowerCase()));
      if (!match) return false;
    }

    return true;
  });
};

export const getProjectSummaryData = (projectId: string, rooms: Room[]): ProjectSummary => {
  const projMeta = PROJECTS.find((p) => p.id === projectId) || {
    id: projectId,
    name: projectId.toUpperCase(),
    type: 'condo'
  };

  const projectRooms = rooms.filter((r) => {
    const p = String(r.Project || '').toLowerCase();
    const b = String(r.Building || '').toUpperCase();
    if (projectId === 'loveit') return p.includes('loveit') || p.includes('love it') || ['A', 'B', 'C', 'D'].includes(b);
    if (projectId === 'lumina') return p.includes('lumina') || b.includes('LUMINA') || b === 'HOUSE';
    if (projectId === 'olympus') return p.includes('olympus') || p.includes('opl');
    if (projectId === 'harmonia') return p.includes('harmonia') || p.includes('har');
    if (projectId === 'cgt') return p.includes('tower') || p.includes('cgt');
    if (projectId === 'marina') return p.includes('marina');
    return true;
  });

  const totalUnits = projectRooms.length || 80;
  const availableUnits = projectRooms.filter((r) => r.Status === 'Available').length;
  const bookableUnits = availableUnits;

  let image = '/LOVE.jpg';
  let promo = 'Special Cashback & Free Transfer Fee Available';

  if (projectId === 'loveit') {
    image = '/LOVE.jpg';
    promo = 'Beachfront Condo • Special Foreign Quota Discount';
  } else if (projectId === 'lumina') {
    image = '/LUMI.png';
    promo = 'Luxury Pool Villa • 0% Down Payment Scheme';
  } else if (projectId === 'olympus') {
    image = '/OPL.jpg';
    promo = 'Resort Style Condominium • Ready to Move In';
  } else if (projectId === 'harmonia') {
    image = '/CGP.jpg';
    promo = 'Wellness Residence • Free Furniture Package';
  } else if (projectId === 'cgt') {
    image = '/CGT.jpg';
    promo = 'City Center High-Rise • Prime Investment';
  } else if (projectId === 'marina') {
    image = '/MGB.png';
    promo = 'Marina Golden Bay Pattaya • Sea View Residences';
  }

  return {
    id: projectId,
    name: projMeta.name,
    type: projMeta.type,
    image,
    totalUnits,
    availableUnits,
    bookableUnits,
    lastUpdated: 'Today at ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    latestPromotion: promo,
    permissions: DEFAULT_FULL_PERMISSIONS
  };
};
