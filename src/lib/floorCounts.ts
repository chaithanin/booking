import { Room } from '../types';

/**
 * นับห้องว่าง / ห้องทั้งหมด สำหรับแถบเลือกชั้น
 *
 * เดิมแถบชั้นโชว์แค่จำนวนห้องทั้งหมด ซึ่งเท่ากันทุกชั้นเกือบตลอด (เช่น LOVEIT ตึก A
 * มี 24 ห้องทุกชั้น) เลขเดียวกันแปดครั้งจึงไม่ได้บอกอะไรกับคนขายเลย
 * สิ่งที่อยากรู้ตอนยืนหน้าจอคือชั้นไหนยังมีของเหลือ
 */
export interface FloorTally {
  available: number;
  total: number;
}

/** ห้องที่ขายไม่ได้ (ล็อบบี้) ไม่ควรถูกนับว่า "ไม่ว่าง" เพราะมันไม่เคยมีไว้ขาย */
export const isSellableUnit = (room: Pick<Room, 'Type'>): boolean =>
  !/^(lobby|robby)$/i.test(String(room?.Type ?? '').trim());

/** ห้องว่างคือห้องที่ยังจองได้จริง — สถานะอื่นถือว่ามีคนถืออยู่แล้ว */
export const isAvailableUnit = (room: Pick<Room, 'Status'>): boolean =>
  String(room?.Status ?? '').trim().toLowerCase() === 'available';

export function tallyFloor(rooms: Room[]): FloorTally {
  const sellable = (Array.isArray(rooms) ? rooms : []).filter(isSellableUnit);
  return { available: sellable.filter(isAvailableUnit).length, total: sellable.length };
}

/** ข้อความที่แสดงใต้เลขชั้น — "3/24" */
export const formatTally = (t: FloorTally): string => `${t.available}/${t.total}`;
