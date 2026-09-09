import { SaleUser } from '../types';
import { apiFetch } from '../lib/apiClient';

/** รายชื่อผู้ใช้สำรอง (ใช้เมื่อยังไม่ได้ล็อกอินหรือ API ล้มเหลว) */
export const DEFAULT_SALES_USERS: SaleUser[] = [
  { id: 'admin', name: 'Admin', isAdmin: true },
];

export const getSalesUsers = async (): Promise<SaleUser[]> => {
  try {
    const res = await apiFetch<{ data: SaleUser[] }>('/api/users');
    return Array.isArray(res?.data) && res.data.length > 0 ? res.data : DEFAULT_SALES_USERS;
  } catch (e) {
    console.warn('Failed to fetch users from API, falling back to default');
    return DEFAULT_SALES_USERS;
  }
};

/**
 * บันทึกรายชื่อผู้ใช้ทั้งชุด (Admin เท่านั้น) — ผู้ใช้ที่หายไปจากรายการจะถูกลบ
 * ฟิลด์ password ใส่เฉพาะเมื่อต้องการตั้ง/เปลี่ยนรหัสผ่าน
 */
export const saveSalesUsers = async (users: SaleUser[]): Promise<void> => {
  await apiFetch('/api/users', { method: 'PUT', body: JSON.stringify({ users }) });
};
