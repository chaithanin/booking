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

export const filterRoomsByUserPermission = (rooms: Room[], userConfig: UserPermissionConfig | null, activeProjectId: string): Room[] => {
  if (!userConfig) return rooms; // If no config is loaded yet, maybe default to allow or default to existing logic. Let's just return rooms for safety until loaded.
  
  if (activeProjectId === 'ALL') {
    return rooms.filter(room => {
      // Find which project this room belongs to (simplified heuristic for permissions)
      const p = String(room.Project || "").toUpperCase().trim();
      const b = String(room.Building || "").toUpperCase().trim();
      let roomProj = 'other';
      if (p.includes("LOVEIT") || p.includes("LOVE IT") || ["A","B","C","D"].includes(b)) roomProj = 'loveit';
      else if (p.includes("LUMINA") || b.includes("LUMINA") || b === "HOUSE") roomProj = 'lumina';
      else if (p.includes("OLYMPUS") || p.includes("OPL")) roomProj = 'olympus';
      else if (p.includes("HARMONIA") || p.includes("HAR")) roomProj = 'harmonia';
      else if (p.includes("TOWER") || p.includes("CGT")) roomProj = 'cgt';
      else if (p.includes("MARINA")) roomProj = 'marina';
      
      const projectConfig = userConfig.projects[roomProj];
      if (projectConfig && projectConfig.enabled === false) return false;
      if (projectConfig && projectConfig.buildings && projectConfig.buildings[b] === false) return false;
      return true;
    });
  }

  const projectConfig = userConfig.projects[activeProjectId.toLowerCase()];

  
  // If project is explicitly disabled in config, return empty array.
  if (projectConfig && projectConfig.enabled === false) {
    return [];
  }

  // If project is enabled or no config exists for this project (default allow), check buildings.
  return rooms.filter(room => {
    const bldg = String(room.Building || '').toUpperCase().trim();
    if (projectConfig && projectConfig.buildings) {
      // If building is explicitly defined in config as false, hide it.
      if (projectConfig.buildings[bldg] === false) {
        return false;
      }
    }
    return true;
  });
};

export const ALL_FUNCTIONS = [
  // General
  { id: 'inventory.view', label: 'View Inventory', group: 'General' },
  { id: 'inventory.unit_detail', label: 'View Unit Detail', group: 'General' },
  { id: 'inventory.download', label: 'Download', group: 'General' },
  { id: 'inventory.print', label: 'Print', group: 'General' },
  // Sales
  { id: 'quotation.view', label: 'View Quotation', group: 'Sales' },
  { id: 'quotation.create', label: 'Create Quotation', group: 'Sales' },
  { id: 'quotation.edit', label: 'Edit Quotation', group: 'Sales' },
  { id: 'reservation.reserve', label: 'Reserve Unit', group: 'Sales' },
  { id: 'reservation.cancel', label: 'Cancel Reservation', group: 'Sales' },
  { id: 'booking.create', label: 'Create Booking', group: 'Sales' },
  { id: 'booking.confirm', label: 'Confirm Booking', group: 'Sales' },
  { id: 'booking.change_unit', label: 'Change Unit', group: 'Sales' },
  { id: 'booking.transfer', label: 'Transfer Reservation', group: 'Sales' },
  // Finance
  { id: 'payment.view', label: 'View Payment', group: 'Finance' },
  { id: 'payment.add', label: 'Add Payment', group: 'Finance' },
  { id: 'payment.refund', label: 'Refund', group: 'Finance' },
  // Price
  { id: 'price.view', label: 'View Price', group: 'Price' },
  { id: 'price.edit', label: 'Edit Price', group: 'Price' },
  { id: 'promotion.view', label: 'View Promotion', group: 'Price' },
  { id: 'promotion.edit', label: 'Edit Promotion', group: 'Price' },
  // Customer
  { id: 'customer.view', label: 'View Customer', group: 'Customer' },
  { id: 'customer.edit', label: 'Edit Customer', group: 'Customer' },
  { id: 'customer.export', label: 'Export Customer', group: 'Customer' },
  // Reports
  { id: 'report.view', label: 'View Reports', group: 'Reports' },
  { id: 'report.export_excel', label: 'Export Excel', group: 'Reports' },
  { id: 'report.export_pdf', label: 'Export PDF', group: 'Reports' },
  // Administration
  { id: 'room.view', label: 'Room Management — View', group: 'Room Management' },
  { id: 'room.edit', label: 'Room Management — Edit Room Info', group: 'Room Management' },
  { id: 'room.price_edit', label: 'Room Management — Edit Price', group: 'Room Management' },
  { id: 'room.status_edit', label: 'Room Management — Edit Status', group: 'Room Management' },
  { id: 'room.delete', label: 'Room Management — Delete Room', group: 'Room Management' },
  { id: 'project.view', label: 'Project Management — View', group: 'Project Management' },
  { id: 'project.manage', label: 'Project Management — Create / Edit / Delete', group: 'Project Management' },

  { id: 'admin.users', label: 'Manage Users', group: 'Administration' },
  { id: 'admin.permissions', label: 'Permission Settings', group: 'Administration' },
  { id: 'admin.project', label: 'Project Settings', group: 'Administration' },
];

export const PERMISSION_TEMPLATES: Record<string, Partial<UserPermissionConfig>> = {
  'Sales': {
    functions: {
      'inventory.view': true, 'inventory.unit_detail': true, 'inventory.download': true, 'inventory.print': true,
      'quotation.view': true, 'quotation.create': true, 'quotation.edit': true,
      'reservation.reserve': true, 'reservation.cancel': true,
      'booking.create': true, 'booking.confirm': true,
      'price.view': true, 'promotion.view': true,
      'customer.view': true, 'customer.edit': true,
    }
  },
  'Senior Sales': {
    functions: {
      'inventory.view': true, 'inventory.unit_detail': true, 'inventory.download': true, 'inventory.print': true,
      'quotation.view': true, 'quotation.create': true, 'quotation.edit': true,
      'reservation.reserve': true, 'reservation.cancel': true,
      'booking.create': true, 'booking.confirm': true, 'booking.change_unit': true, 'booking.transfer': true,
      'price.view': true, 'promotion.view': true,
      'customer.view': true, 'customer.edit': true, 'customer.export': true,
      'report.view': true,
      'room.view': true, 'room.status_edit': true,
    }
  },
  'Manager': {
    functions: ALL_FUNCTIONS.reduce((acc, f) => {
      if (!f.id.startsWith('admin.')) acc[f.id] = true;
      return acc;
    }, {} as Record<string, boolean>)
  },
  'Agency': {
    functions: {
      'inventory.view': true, 'inventory.unit_detail': true, 'inventory.download': true, 'inventory.print': true,
      'quotation.view': true, 'quotation.create': true,
      'price.view': true, 'promotion.view': true,
    }
  },
  'Quotation Only': {
    functions: {
      'inventory.view': true, 'inventory.unit_detail': true, 'inventory.download': true, 'inventory.print': true,
      'quotation.view': true, 'quotation.create': true,
      'price.view': true, 'promotion.view': true,
    }
  },
  'Finance': {
    functions: {
      'inventory.view': true,
      'payment.view': true, 'payment.add': true, 'payment.refund': true,
      'report.view': true, 'report.export_excel': true,
    }
  },
  'Admin': {
    functions: ALL_FUNCTIONS.reduce((acc, f) => {
      acc[f.id] = true;
      return acc;
    }, {} as Record<string, boolean>)
  },
  'Read Only': {
    functions: {
      'inventory.view': true, 'inventory.unit_detail': true,
      'price.view': true, 'promotion.view': true,
    }
  }
};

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
