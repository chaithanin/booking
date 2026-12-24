import type { SaleUser } from '../types';

/** กลุ่มบัญชีในหน้า Users & Permissions: พนักงาน / เอเจนซี่ / ผู้ดูแลระบบ (Admin มาก่อน ตรงกับป้ายบทบาทเดิม) */
export type UserGroup = 'staff' | 'agency' | 'admin';
export type UserGroupFilter = UserGroup | 'all';

export const USER_GROUPS: { id: UserGroupFilter; label: string; labelEn: string }[] = [
  { id: 'all', label: 'ทั้งหมด', labelEn: 'All' },
  { id: 'staff', label: 'พนักงาน', labelEn: 'Staff' },
  { id: 'agency', label: 'Agency', labelEn: 'Agency' },
  { id: 'admin', label: 'Admin', labelEn: 'Admin' },
];

export const userGroupOf = (u: Pick<SaleUser, 'isAdmin' | 'isAgency'>): UserGroup => (u.isAdmin ? 'admin' : u.isAgency ? 'agency' : 'staff');

export function countUserGroups(users: Pick<SaleUser, 'isAdmin' | 'isAgency'>[]): Record<UserGroupFilter, number> {
  const out: Record<UserGroupFilter, number> = { all: users.length, staff: 0, agency: 0, admin: 0 };
  for (const u of users) out[userGroupOf(u)]++;
  return out;
}

/** กรองตามกลุ่มและคำค้น (ชื่อ username ชื่อเอเจนซี่ อีเมล หรือเบอร์โทร ไม่สนตัวพิมพ์) */
export function filterUsers<T extends Pick<SaleUser, 'id' | 'name' | 'isAdmin' | 'isAgency'> & Partial<Pick<SaleUser, 'agencyName' | 'phone' | 'email'>>>(users: T[], group: UserGroupFilter, query: string): T[] {
  const q = query.trim().toLowerCase();
  return users.filter((u) => (group === 'all' || userGroupOf(u) === group) && (!q || [u.name, u.id, u.agencyName, u.email, u.phone].some((f) => !!f && f.toLowerCase().includes(q))));
}
