import { apiFetch } from '../lib/apiClient';
import type { SalesSupportInput } from '../lib/salesSupport';

/** ส่งคำขอ Sales Support ของห้องนี้ → เซลส์ที่ดูแลเอเจนซี่และผู้จัดการ (Agency Care) */
export const requestSalesSupport = (input: SalesSupportInput) =>
  apiFetch<{ status: string; requestId: string }>('/api/sales-support-requests', { method: 'POST', body: JSON.stringify(input) });
