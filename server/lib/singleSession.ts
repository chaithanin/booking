import { randomBytes } from "node:crypto";

/**
 * ล็อกอินได้ทีละเครื่อง — กันการใช้บัญชีเดียวกันพร้อมกันหลายเครื่อง
 *
 * ผู้ดูแลเปิดธงนี้รายบัญชีในหน้า User Permissions (เก็บใน UserPermission.functions เหมือนโหมดตรวจสอบ)
 * เมื่อบัญชีที่เปิดธงล็อกอิน เซิร์ฟเวอร์ออกรหัสเซสชันใหม่ (sid) เก็บไว้ที่ User.activeSessionId
 * และฝัง sid เดียวกันไว้ใน token — เครื่องที่ล็อกอินก่อนหน้าถือ sid เก่า จึงถูกปฏิเสธ (401 SESSION_REPLACED)
 * ในคำขอถัดไปและถูกพากลับหน้าล็อกอิน "ล็อกอินล่าสุดชนะ" ไม่ใช่ปฏิเสธผู้ล็อกอินใหม่ เพราะถ้าปิดเบราว์เซอร์
 * โดยไม่ออกจากระบบ (token อายุ 7 วัน) ผู้ใช้จะถูกล็อกไม่ให้เข้าเครื่องใหม่จนกว่าผู้ดูแลมาปลดให้
 *
 * ค่านี้ต้องตรงกับ SINGLE_DEVICE_FUNCTION ใน src/services/userPermission.ts
 */
export const SINGLE_DEVICE_FUNCTION = "system.single_device";

export const SESSION_REPLACED_CODE = "SESSION_REPLACED";
export const SESSION_REPLACED_MESSAGE = "บัญชีนี้ถูกเข้าสู่ระบบจากเครื่องอื่น — บัญชีนี้ใช้ได้ทีละเครื่องเท่านั้น กรุณาเข้าสู่ระบบใหม่";

/** บัญชีนี้ถูกตั้งให้ล็อกอินได้ทีละเครื่องไหม */
export const hasSingleDeviceFlag = (functions: unknown): boolean =>
  !!functions && typeof functions === "object" && (functions as Record<string, unknown>)[SINGLE_DEVICE_FUNCTION] === true;

export const newSessionId = (): string => randomBytes(16).toString("hex");

/**
 * เส้นทางที่ไม่ตรวจเซสชัน: ล็อกอินต้องผ่านได้เสมอ (ไม่งั้นเครื่องที่ถูกเตะเข้าระบบใหม่ไม่ได้)
 * และเปลี่ยนรหัสผ่านยังต้องให้ทำได้เหมือนเดิม
 */
const EXEMPT = [/^\/api\/auth\/(login|logout|refresh)\/?$/i];
export const isSessionCheckedPath = (path: string): boolean => !EXEMPT.some((re) => re.test(String(path ?? "")));

export type SessionState = { singleDevice: boolean; activeSessionId: string | null; mustChangePassword?: boolean };

/**
 * token นี้ยังเป็นเซสชันปัจจุบันของบัญชีไหม
 * - ไม่ได้เปิดธง → ผ่านเสมอ
 * - เปิดธง → token ต้องมี sid และตรงกับ activeSessionId (token เก่าที่ไม่มี sid ถูกบังคับให้ล็อกอินใหม่
 *   เพื่อให้การเปิดธงมีผลทันที ไม่ต้องรอ token หมดอายุ)
 */
export function sessionAllowed(state: SessionState | null, tokenSid: string | undefined): boolean {
  if (!state || !state.singleDevice) return true;
  return !!tokenSid && !!state.activeSessionId && tokenSid === state.activeSessionId;
}

/**
 * แคชสถานะสั้นๆ ต่อผู้ใช้ — กันการ query ฐานข้อมูลทุกคำขอ
 * ล้างแคชของผู้ใช้เมื่อล็อกอินหรือเมื่อผู้ดูแลแก้สิทธิ์ (มีผลทันทีบน instance นั้น)
 * instance อื่นเห็นการเปลี่ยนภายใน ttl (ค่าเริ่มต้น 5 วินาที) — แคชแยกต่อ instance ตามหมายเหตุใน rateLimit.ts
 */
export class SessionStateCache {
  private map = new Map<string, { at: number; state: SessionState | null }>();
  constructor(private ttlMs = 5000, private now: () => number = Date.now, private maxEntries = 5000) {}

  async get(uid: string, load: () => Promise<SessionState | null>): Promise<SessionState | null> {
    const hit = this.map.get(uid);
    const t = this.now();
    if (hit && t - hit.at < this.ttlMs) return hit.state;
    const state = await load();
    if (this.map.size >= this.maxEntries) this.map.clear();
    this.map.set(uid, { at: t, state });
    return state;
  }

  invalidate(uid: string): void {
    this.map.delete(uid);
  }
}

export const sessionStateCache = new SessionStateCache();
