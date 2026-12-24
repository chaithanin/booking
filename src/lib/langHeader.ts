/**
 * ภาษาที่ผู้ใช้เลือกในหน้าเว็บ (TH/EN) — ส่งไปกับทุก request ในหัว X-App-Lang
 * เพื่อให้เซิร์ฟเวอร์ตอบข้อความ error / ผลตรวจ / Audit log เป็นภาษาเดียวกับหน้าจอ
 * (ค่าเริ่มต้นเหมือน i18n.tsx: ที่เลือกไว้ → ภาษาของเบราว์เซอร์)
 */
export const LANG_STORAGE_KEY = 'booking_lang';
export const LANG_HEADER = 'X-App-Lang';

export type AppLang = 'th' | 'en';

export function currentAppLang(): AppLang {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'th') return saved;
  } catch { /* ignore */ }
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return nav.toLowerCase().startsWith('th') ? 'th' : 'en';
}

export const langHeaders = (): Record<string, string> => ({ [LANG_HEADER]: currentAppLang() });
