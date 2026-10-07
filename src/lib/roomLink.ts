import { sameRoomCode } from './utils';

/**
 * ลิงก์ตรงไปห้อง — ตัดสินว่า URL (`?project=&room=`) กับห้องที่เปิดอยู่บนจอต่างกันแล้วต้องทำอะไร
 *
 * แยกออกมาเป็นฟังก์ชันบริสุทธิ์เพราะการซิงก์สองทาง (URL ↔ state) พลาดง่ายมาก
 * สามกับดักที่เทสไฟล์คู่กันคุมไว้
 *   1. เปิดห้องจากการคลิก แล้วเอฟเฟกต์เห็นว่า URL ยังไม่มี ?room= จึงปิดห้องทิ้งทันที
 *      → ปิดได้เฉพาะเมื่อ URL "เพิ่งเปลี่ยน" จากมี ?room= เป็นไม่มี ไม่ใช่ทุกครั้งที่ไม่มีพารามิเตอร์
 *   2. ลิงก์ชี้ไปโครงการอื่นที่ไม่ใช่แท็บที่เปิดอยู่ แต่รายการห้องถูกกรองตามแท็บ จึงหาห้องไม่เจอตลอดไป
 *      → ต้องสลับแท็บก่อน แล้วรอบถัดไปที่รายการห้องอัปเดตค่อยเปิดห้อง
 *   3. รหัสโครงการใน URL เป็นค่าที่ใครพิมพ์อะไรมาก็ได้ ตั้งทั้งที่ไม่มีจริงแล้วหน้าเว็บพังทั้งหน้า
 *      → ต้องอยู่ในรายการโครงการที่รู้จักเท่านั้น
 */
export type RoomLinkAction<T> =
  | { action: 'none' }
  | { action: 'close' }
  | { action: 'switchProject'; project: string }
  | { action: 'open'; room: T };

export interface RoomLinkInput<T> {
  /** `?room=` ของรอบนี้ */
  roomParam: string;
  /** `?project=` ของรอบนี้ (ว่างได้ — จะหาห้องในโครงการที่เปิดอยู่) */
  projectParam: string;
  /** `?room=` ของรอบก่อน ใช้แยก "เพิ่งกดย้อนกลับ" ออกจาก "ยังไม่ได้เขียน URL" */
  previousRoomParam: string;
  /** รหัสห้องที่เปิดอยู่บนจอ (null = ไม่มีหน้าต่างห้องเปิด) */
  openRoomCode: string | null;
  /** แท็บโครงการที่เปิดอยู่ */
  activeProject: string;
  /** รหัสโครงการที่มีจริงในระบบ */
  knownProjects: readonly string[];
  /** ห้องที่ผู้ใช้คนนี้เห็นได้ — ต้องกรองสิทธิ์มาแล้ว ลิงก์ต้องไม่พาข้ามสิทธิ์ */
  rooms: readonly T[];
  codeOf: (room: T) => string;
  projectOf: (room: T) => string;
}

export function resolveRoomLink<T>(input: RoomLinkInput<T>): RoomLinkAction<T> {
  const { roomParam, projectParam, previousRoomParam, openRoomCode, activeProject, knownProjects, rooms, codeOf, projectOf } = input;

  if (!roomParam) {
    return previousRoomParam && openRoomCode ? { action: 'close' } : { action: 'none' };
  }
  if (openRoomCode && sameRoomCode(openRoomCode, roomParam)) return { action: 'none' };

  if (projectParam && projectParam !== activeProject) {
    if (!knownProjects.includes(projectParam)) return { action: 'none' };
    return { action: 'switchProject', project: projectParam };
  }

  const hit = rooms.find((r) => sameRoomCode(codeOf(r), roomParam) && (!projectParam || projectOf(r) === projectParam));
  // ไม่พบห้องก็ไม่ล้าง URL ทิ้ง เพราะอาจเป็นแค่ข้อมูลยังโหลดไม่เสร็จ รอบถัดไปจะเจอเอง
  return hit ? { action: 'open', room: hit } : { action: 'none' };
}
