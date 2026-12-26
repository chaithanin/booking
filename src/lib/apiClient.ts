import { langHeaders } from "./langHeader";
/** ตัวช่วยเรียก API ของระบบ (แทน Firebase / Google Sheets เดิม) */

export const TOKEN_KEY = "app_token";
/** ยิงเมื่อเซิร์ฟเวอร์ตอบ 401 ทั้งที่มีโทเค็น (หมดอายุ / secret เปลี่ยน) */
export const AUTH_EXPIRED_EVENT = "booking:auth-expired";
export const SESSION_EXPIRED_MESSAGE = "Your session has expired. Please log in again.";
/** เซิร์ฟเวอร์ตอบ 401 พร้อม code นี้เมื่อบัญชีที่ตั้งให้ล็อกอินได้ทีละเครื่องถูกเข้าสู่ระบบจากเครื่องอื่น */
export const SESSION_REPLACED_CODE = "SESSION_REPLACED";
/** เซิร์ฟเวอร์ตอบ code นี้เมื่อบัญชีถูกระงับ (server/lib/suspension.ts) */
export const ACCOUNT_SUSPENDED_CODE = "ACCOUNT_SUSPENDED";
export const ACCOUNT_SUSPENDED_MESSAGE = "This account is suspended. Please contact Agency Support.";
/** เซิร์ฟเวอร์ตอบ 403 พร้อม code นี้เมื่อบัญชียังไม่ได้เปลี่ยนรหัสผ่านเริ่มต้น — หน้าจอเปิดหน้าเปลี่ยนรหัสที่ปิดไม่ได้ */
export const PASSWORD_CHANGE_REQUIRED_CODE = "PASSWORD_CHANGE_REQUIRED";
export const PASSWORD_CHANGE_REQUIRED_EVENT = "booking:password-change-required";

export const getToken = (): string => {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
};

export const setToken = (token: string | null) => {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
};

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...langHeaders(),
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };
  const token = getToken();
  if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers, cache: "no-store" });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    if (res.status === 401 && token) {
      // โทเค็นหมดอายุ / ไม่ถูกต้อง — ล้าง session ฝั่ง client
      setToken(null);
      try { localStorage.removeItem("current_sale_user"); } catch { /* ignore */ }
      // แจ้งแอปให้ออกจากระบบทันที (state ผู้ใช้ยังค้างอยู่) และเปิดหน้าล็อกอิน
      // detail = ข้อความจากเซิร์ฟเวอร์เมื่อถูกเตะเพราะล็อกอินจากเครื่องอื่น หรือบัญชีถูกระงับ (แสดงในหน้าล็อกอินแทนข้อความหมดอายุ)
      const detail = json?.code === SESSION_REPLACED_CODE || json?.code === ACCOUNT_SUSPENDED_CODE ? String(json?.error ?? "") : undefined;
      try { window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT, { detail })); } catch { /* ignore */ }
    }
    if (res.status === 403 && json?.code === PASSWORD_CHANGE_REQUIRED_CODE) {
      try { window.dispatchEvent(new CustomEvent(PASSWORD_CHANGE_REQUIRED_EVENT)); } catch { /* ignore */ }
    }
    throw new ApiError(res.status, json?.error || json?.message || `Request failed (${res.status})`, typeof json?.code === "string" ? json.code : undefined);
  }
  return json as T;
}
