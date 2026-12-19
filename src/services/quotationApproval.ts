import { apiFetch } from '../lib/apiClient';
import { QuotationRequest, QuotationStatus } from '../types';

type NewRequest = Omit<
  QuotationRequest,
  'id' | 'createdAt' | 'status' | 'auditLog' | 'approvedDiscount' | 'decisionReason' | 'decidedBy' | 'decidedAt' | 'decisionSource' | 'usedQuotationNo'
>;

/** ส่งคำขอ (ส่วนลด) ให้ทีมอนุมัติ — สถานะเริ่มที่ pending เสมอ เซิร์ฟเวอร์เป็นคนกำหนด */
export const submitQuotationApproval = async (requestData: NewRequest) => {
  const id = `QT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;

  const newRequest = {
    ...requestData,
    id,
    status: 'pending' as const,
    createdAt: new Date().toISOString(),
    auditLog: [{ status: 'submitted', timestamp: new Date().toISOString(), user: requestData.createdBy }],
  };

  await apiFetch('/api/quotation-requests', { method: 'POST', body: JSON.stringify(newRequest) });

  // แจ้งเตือนผู้อนุมัติผ่าน LINE (ข้ามอัตโนมัติถ้ายังไม่ได้ตั้งค่า LINE บน server)
  try {
    await apiFetch('/api/line-notify', {
      method: 'POST',
      body: JSON.stringify({
        type: 'flex',
        altText: 'Quotation Waiting Approval',
        contents: {
          type: 'bubble',
          header: {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#c9a84c',
            contents: [{ type: 'text', text: 'Waiting Approval', weight: 'bold', color: '#ffffff' }],
          },
          body: {
            type: 'box',
            layout: 'vertical',
            contents: [
              { type: 'text', text: 'Quotation Request', weight: 'bold', size: 'xl' },
              { type: 'separator', margin: 'md' },
              ...[
                ['Project', requestData.project],
                ['Room', requestData.room],
                ['Customer', requestData.customerName],
                ['Agency', requestData.agency],
                ['Price', requestData.price.toLocaleString()],
                ...(requestData.requestedDiscount ? [['Discount', requestData.requestedDiscount.toLocaleString()]] : []),
              ].map(([label, value]) => ({
                type: 'box',
                layout: 'horizontal',
                margin: 'sm',
                contents: [
                  { type: 'text', text: label, color: '#aaaaaa', size: 'sm', flex: 1 },
                  { type: 'text', text: String(value || '-'), wrap: true, color: label === 'Price' ? '#c9a84c' : '#333333', size: 'sm', flex: 2, weight: 'bold' },
                ],
              })),
            ],
          },
        },
      }),
    });
  } catch (e) {
    console.warn('LINE notify skipped', e);
  }

  return id;
};

export const getPendingQuotations = async (): Promise<QuotationRequest[]> => {
  const res = await apiFetch<{ data: QuotationRequest[] }>('/api/quotation-requests?status=pending');
  return (res?.data || []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

/** คำขอทุกสถานะที่ผู้ใช้เห็นได้ (เอเจนซี่เห็นเฉพาะของตัวเอง — กรองที่เซิร์ฟเวอร์) */
export const getQuotationRequests = async (): Promise<QuotationRequest[]> => {
  const res = await apiFetch<{ data: QuotationRequest[] }>('/api/quotation-requests');
  return (res?.data || []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

export const updateQuotationStatus = async (id: string, status: QuotationStatus, userName: string, reason?: string, approvedDiscount?: number) => {
  await apiFetch(`/api/quotation-requests/${encodeURIComponent(id)}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status, user: userName, ...(reason ? { reason } : {}), ...(approvedDiscount !== undefined ? { approvedDiscount } : {}) }),
  });
};
