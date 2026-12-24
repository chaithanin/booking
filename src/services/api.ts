import { apiFetch, getToken } from '../lib/apiClient';
import { Room, RoomStatus } from '../types';
import { langHeaders } from '../lib/langHeader';

/**
 * ดึงข้อมูลห้องทั้งหมดจาก API ของระบบ (ฐานข้อมูล PostgreSQL)
 * รูปแบบข้อมูลเหมือน Google Sheet เดิม จึงใช้กับทุกหน้าจอได้ทันที
 */
// ETag ของรอบล่าสุด + ข้อมูลที่แปลงแล้ว — ถ้าเซิร์ฟเวอร์ตอบ 304 ใช้ชุดเดิมได้เลย (ประหยัด ~500 KB ต่อการ poll)
let roomsEtag = '';
let roomsCache: Room[] | null = null;

/** ล้าง cache (เรียกตอนล็อกอิน/ออก เพราะข้อมูลที่เห็นต่างกัน) */
export const resetRoomsCache = () => {
  roomsEtag = '';
  roomsCache = null;
};

export const fetchRooms = async (retries = 2): Promise<Room[]> => {
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (roomsEtag && roomsCache) headers['If-None-Match'] = roomsEtag;
    const response = await fetch('/api/rooms', { headers, cache: 'no-store' });
    if (response.status === 304 && roomsCache) return roomsCache;
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    const res = (await response.json()) as { data: any[] };
    const data = Array.isArray(res?.data) ? res.data : [];
    const rooms = data.map((item) => {
      const room: Room = {
        ...item,
        Project: String(item.Project || ''),
        Building: String(item.Building || ''),
        Floor: String(item.Floor || ''),
        Room: String(item.Room || '').trim().toUpperCase(),
        Status: (item.Status as RoomStatus) || 'Available',
        Size: String(item.Size || ''),
        SizeValue: Number(item.SizeValue) || 0,
        View: String(item.View || ''),
        Price: Number(item.Price) || 0,
        PriceTC: Number(item.PriceTC) || Number(item.Price) || 0,
        PriceFQ: Number(item.PriceFQ) || Number(item.Price) || 0,
        PriceTQ: Number(item.PriceTQ) || Number(item.Price) || 0,
        Type: String(item.Type || ''),
        LastUpdate: String(item.LastUpdate || ''),
        Note: String(item.Note || ''),
        Customer: String(item.Customer || ''),
        Mobile: String(item.Mobile || ''),
        Sale: String(item.Sale || ''),
        Agency: String(item.Agency || ''),
        Quota: (item.Quota || undefined) as any,
        Payment: (item.Payment || undefined) as any,
        BookingID: String(item.BookingID || ''),
        BookingTime: String(item.BookingTime || ''),
      };
      return room;
    });
    roomsEtag = response.headers.get('ETag') || '';
    roomsCache = roomsEtag ? rooms : null;
    return rooms;
  } catch (error) {
    if (retries > 0) {
      await new Promise((r) => setTimeout(r, 1000));
      return fetchRooms(retries - 1);
    }
    console.error('API Error in fetchRooms:', error);
    return [];
  }
};

export interface RoomUpdateData {
  Building?: string;
  Project?: string;
  Status?: RoomStatus;
  Customer?: string;
  Mobile?: string;
  Sale?: string;
  Agency?: string;
  Quota?: string;
  Payment?: string;
  BookingID?: string | number;
  Note?: string;
  timestamp?: string;
}

export interface QuotationData {
  Project: string;
  QuotationNo: string;
  Date: string;
  Agency: string;
  CustomerID?: string;
  ContactName: string;
  Email: string;
  Quota: string;
  Phone: string;
  Status: string;
  ExpireDate: string;
  SalesPerson: string;
  Unit: string;
  Remark: string;
  agency_id?: string;
  created_by?: string;
  /** คำขอส่วนลดที่อนุมัติแล้ว ซึ่งใช้ออกใบนี้ (เอเจนซี่เท่านั้น — เซิร์ฟเวอร์ตรวจว่าส่วนลดตรงกับที่อนุมัติ) */
  discountRequestId?: string;
}

export const getQuotations = async (): Promise<QuotationData[]> => {
  try {
    const res = await apiFetch<{ data: QuotationData[] }>('/api/quotations');
    return Array.isArray(res?.data) ? res.data : [];
  } catch (e) {
    console.warn('getQuotations failed', e);
    return [];
  }
};

export const checkQuotationExists = async (quotationNo: string): Promise<boolean> => {
  try {
    const res = await apiFetch<{ exists: boolean }>(`/api/quotations/exists?no=${encodeURIComponent(quotationNo)}`);
    return !!res?.exists;
  } catch {
    return false;
  }
};

export interface MangoRoomStatus {
  checked: boolean;
  available: boolean | null;
  mangoStatus: string;
  status: string | null;
  reason: string;
  mode: 'on' | 'off' | 'strict';
  /** สถานะห้องในฐานข้อมูล Booking (null = ไม่มีห้องนี้ในระบบ) */
  dbStatus?: string | null;
  /** ออกใบเสนอราคาใหม่ให้ห้องนี้ได้ไหม (ห้องที่จอง/ขายแล้ว = false) */
  quotable?: boolean;
}

/** ถามเซิร์ฟเวอร์ว่าห้องนี้ยังว่างใน Mango ไหม ใช้เตือนผู้ใช้ก่อนกรอกใบเสนอราคาจนจบ */
export const checkRoomStatusInMango = async (project: string, unit: string, building = ''): Promise<MangoRoomStatus | null> => {
  if (!project || !unit) return null;
  try {
    const qs = new URLSearchParams({ project, unit, ...(building ? { building } : {}) });
    const res = await apiFetch<{ data: MangoRoomStatus }>(`/api/quotations/room-status?${qs}`);
    return res?.data ?? null;
  } catch (e) {
    console.warn('checkRoomStatusInMango failed', e);
    return null;
  }
};

export const saveQuotation = async (data: QuotationData): Promise<boolean> => {
  try {
    await apiFetch('/api/quotations', { method: 'POST', body: JSON.stringify(data) });
    return true;
  } catch (e) {
    console.error('saveQuotation failed', e);
    alert((e as Error).message || 'Failed to save quotation');
    return false;
  }
};

/** เรียก AIP / Allkons API ผ่าน proxy ของ backend (หน้า Mango Data) */
export const fetchAipRoomStatus = async (path: string = '', payload: any = {}, method: string = 'GET'): Promise<any> => {
  const baseUrl = '/api/allkons';
  const url = path ? `${baseUrl}/${path.replace(/^\//, '')}` : baseUrl;
  const options: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...langHeaders(),
      Authorization: `Bearer ${getToken()}`,
    },
  };
  if (method !== 'GET' && method !== 'HEAD') options.body = JSON.stringify(payload);
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type');
  const result = contentType && contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}, message: ${typeof result === 'string' ? result : JSON.stringify(result)}`);
  }
  return result;
};

/**
 * อัปเดตสถานะ/ข้อมูลการจองของห้อง — backend ทำ transaction ล็อกห้องกันจองซ้ำและตรวจโควตา 49% ให้
 */
export const updateRoomStatus = async (roomId: string, data: RoomUpdateData): Promise<boolean> => {
  try {
    await apiFetch('/api/rooms/update', {
      method: 'POST',
      body: JSON.stringify({ roomId, data, building: data.Building || '', project: data.Project || '' }),
    });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to update room';
    if (message.includes('currently being booked')) {
      alert('This room is currently being booked by someone else. Please wait a moment and refresh.');
    } else if (message.includes('Foreign Quota Exceeded')) {
      alert(message);
    } else {
      alert(message);
    }
    console.warn(`[API] Update failed for room ${roomId}:`, error);
    return false;
  }
};
