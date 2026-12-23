import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * ระบบสองภาษา (EN / TH) แบบเบา ๆ — ใช้ `const { t, lang, setLang } = useT()` แล้วเรียก t('key')
 * คีย์ที่ไม่มีคำแปลจะคืนค่า key เดิม (ข้อความอังกฤษ) จึงเพิ่มทีละส่วนได้โดยไม่พังหน้าอื่น
 */
export type Lang = 'en' | 'th';

const TH: Record<string, string> = {
  // header / menu
  'Menu': 'เมนู',
  'Login': 'เข้าสู่ระบบ',
  'Logout': 'ออกจากระบบ',
  'Dashboard': 'หน้าหลัก',
  'Change Password': 'เปลี่ยนรหัสผ่าน',
  'Room Management': 'จัดการห้อง',
  'Project Management': 'จัดการโครงการ',
  'Integrations': 'เชื่อมต่อระบบภายนอก',
  'Audit Log': 'ประวัติการใช้งาน (Audit Log)',
  'Users': 'ผู้ใช้',
  'Permission Settings': 'ตั้งค่าสิทธิ์',
  'Executive': 'รายงานผู้บริหาร',
  'Quotation': 'ใบเสนอราคา',
  'Language': 'ภาษา',
  'Refresh': 'รีเฟรช',
  'Last sync': 'ซิงก์ล่าสุด',
  'Unit ID...': 'เลขห้อง...',
  'All Prices': 'ทุกราคา',
  'All Types': 'ทุกประเภท',
  'No room matches': 'ไม่พบห้องที่ตรงกับ',
  'Agency Permissions': 'สิทธิ์เอเจนซี่',
  'Clear search': 'ล้างคำค้น',
  'All Quotas': 'ทุกโควตา',
  'All Status': 'ทุกสถานะ',
  'Available Only': 'เฉพาะว่าง',
  'Status': 'สถานะ',
  'ALL PROJECTS': 'ทุกโครงการ',
  'ALL BUILDINGS MATRIX': 'MATRIX ทุกตึก',
  'Home': 'หน้าแรก',
  'You are offline — showing the last loaded data': 'ออฟไลน์อยู่ — แสดงข้อมูลล่าสุดที่โหลดไว้',

  // statuses
  'Available': 'ว่าง',
  'Reserved': 'จองแล้ว',
  'Pending': 'รอยืนยัน',
  'Waiting Payment': 'รอชำระเงิน',
  'Booked': 'ขายแล้ว',
  'Sold': 'ขายแล้ว',
  'SOLD': 'ขายแล้ว',

  // seller view
  'ALL': 'ทั้งหมด',
  'ALL FLOORS': 'ทุกชั้น',
  'FLOOR': 'ชั้น',
  'Floor': 'ชั้น',
  'Floor:': 'ชั้น:',
  'Building:': 'ตึก:',
  'Building': 'ตึก',
  'All Buildings': 'ทุกตึก',
  'Total Units': 'ห้องทั้งหมด',
  'Total:': 'ทั้งหมด:',
  'Available:': 'ว่าง:',
  'Print Matrix': 'พิมพ์ Matrix',
  'Price by Floor': 'ราคารายชั้น',
  'Preparing Word file…': 'กำลังสร้างไฟล์ Word…',
  'Preparing PDF…': 'กำลังสร้าง PDF…',
  'Preparing pages for printing…': 'กำลังเตรียมหน้าสำหรับพิมพ์…',
  'Allow pop-ups for this site to print.': 'อนุญาตป๊อปอัปของเว็บนี้ก่อน จึงจะพิมพ์ได้',
  'Live data': 'ข้อมูล ณ',
  'available': 'ห้องว่าง',
  'No units to show.': 'ไม่มีห้องให้แสดง',
  'Price List': 'รายการราคา',
  'Building the report…': 'กำลังสร้างรายงาน…',
  'Print': 'พิมพ์',
  'All': 'ทั้งหมด',
  'Plan View': 'แผนผัง',
  'Legend': 'คำอธิบายสี',
  'Filtering room units in': 'กรองห้องในตึก',
  'Layout Reference': 'แบบแปลนอ้างอิง',

  // room modal
  'Unit': 'ห้อง',
  'Unit Number': 'เลขห้อง',
  'Type': 'ประเภท',
  'Size': 'ขนาด',
  'View': 'วิว',
  'Price & Quota': 'ราคาและโควตา',
  'sqm': 'ตร.ม.',
  'Booking Fee': 'ค่าจอง',
  'Quota Fee Info': 'ค่าจองตามโควตา',
  'Copy link to this unit': 'คัดลอกลิงก์ห้องนี้',
  'Link copied': 'คัดลอกลิงก์แล้ว',
  'Booking Status': 'สถานะการจอง',
  'Customer Name': 'ชื่อลูกค้า',
  'Mobile Number': 'เบอร์โทร',
  'Close': 'ปิด',
  'Close Preview': 'ปิดหน้าต่าง',
  'Click to expand': 'กดเพื่อขยาย',
  'Generate Quotation': 'สร้างใบเสนอราคา',
  'Reserve': 'จอง',

  // login
  'Sales Login': 'เข้าสู่ระบบพนักงานขาย',
  'Access Private Dashboard': 'เข้าใช้งานระบบภายใน',
  'Username': 'ชื่อผู้ใช้',
  'Password': 'รหัสผ่าน',
  'Authenticate': 'เข้าสู่ระบบ',
  'Invalid username or password': 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
  'Sign in to continue': 'เข้าสู่ระบบเพื่อใช้งาน',
  'Rooms, prices and customer data are available to signed-in staff only.': 'ข้อมูลห้อง ราคา และลูกค้า เปิดให้เฉพาะพนักงานที่เข้าสู่ระบบ',
  'Please enter your username and password': 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน',
  'Show password': 'แสดงรหัสผ่าน',
  'Hide password': 'ซ่อนรหัสผ่าน',
  'Signing in…': 'กำลังเข้าสู่ระบบ…',
  'Network error. Please try again.': 'เชื่อมต่อไม่ได้ กรุณาลองใหม่อีกครั้ง',
  'Forgot your password? Contact your administrator.': 'ลืมรหัสผ่าน? ติดต่อผู้ดูแลระบบ',
  'Your session has expired. Please log in again.': 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',
  'This account is suspended. Please contact Agency Support.': 'บัญชีนี้ถูกระงับ กรุณาติดต่อ Agency Support',
  'Suspended': 'ถูกระงับ',
  'Suspend account': 'ระงับบัญชี',
  'Reactivate account': 'เปิดบัญชีคืน',

  // change password
  'Current password': 'รหัสผ่านปัจจุบัน',
  'New password': 'รหัสผ่านใหม่',
  'Confirm new password': 'ยืนยันรหัสผ่านใหม่',
  'At least 8 characters': 'อย่างน้อย 8 ตัวอักษร',
  'Passwords do not match': 'รหัสผ่านใหม่ไม่ตรงกัน',
  'Password changed successfully': 'เปลี่ยนรหัสผ่านเรียบร้อย',
  'Save': 'บันทึก',
  'Cancel': 'ยกเลิก',
  'Saving…': 'กำลังบันทึก…',

  // room management
  'Inventory': 'คลังห้อง',
  'Search room, project, building...': 'ค้นหาห้อง โครงการ ตึก...',
  'Export': 'ส่งออก',
  'Template': 'เทมเพลต',
  'Import': 'นำเข้า',
  'All Projects': 'ทุกโครงการ',
  'All Floors': 'ทุกชั้น',
  'All Room Types': 'ทุกประเภทห้อง',
  'Clear filters': 'ล้างตัวกรอง',
  'Rows per page': 'แถวต่อหน้า',
  'Page': 'หน้า',
  'of': 'จาก',
  'rooms': 'ห้อง',
  'No rooms': 'ไม่พบห้อง',
  'Showing': 'แสดง',
  'Room': 'ห้อง',
  'Project': 'โครงการ',
  'Room Type': 'ประเภทห้อง',
  'Bed': 'ห้องนอน',
  'Quota': 'โควตา',
  'Customer': 'ลูกค้า',
  'Updated By': 'แก้ไขโดย',
  'Last Updated': 'แก้ไขล่าสุด',
  'Edit Room': 'แก้ไขห้อง',
  'Edit': 'แก้ไข',
  'Delete': 'ลบ',
  'History': 'ประวัติ',
  'Save Changes': 'บันทึกการแก้ไข',
  'General Information': 'ข้อมูลทั่วไป',
  'Pricing': 'ราคา',
  'Ownership & Status': 'โควตาและสถานะ',
  'Booking Information': 'ข้อมูลการจอง',
  'Other Information': 'ข้อมูลอื่น ๆ',
  'Remark / Note': 'หมายเหตุ',
  'Change history': 'ประวัติการแก้ไข',
  'No changes recorded yet.': 'ยังไม่มีประวัติการแก้ไข',
  'Loading rooms…': 'กำลังโหลดห้อง…',
  'No rooms match the current filters.': 'ไม่พบห้องตามตัวกรอง',
};

const STORAGE_KEY = 'booking_lang';

const detectLang = (): Lang => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'th') return saved;
  } catch { /* ignore */ }
  const nav = typeof navigator !== 'undefined' ? navigator.language || '' : '';
  return nav.toLowerCase().startsWith('th') ? 'th' : 'en';
};

const THAI = /[\u0E00-\u0E7F]/;
const hasLatin = (s: string) => /[A-Za-z]/.test(s);

/**
 * ข้อความสองภาษาที่เขียนไว้ในหน้าจอ ("Project / โครงการ:", "Create Quotation (สร้างใบเสนอราคา)", "ห้องไม่ว่าง (Room not available)")
 * → เหลือเฉพาะภาษาอังกฤษเมื่อผู้ใช้เลือก EN; โหมด TH แสดงตามเดิม
 */
export function stripThai(text: string): string {
  if (!THAI.test(text)) return text;
  let s = text;
  // ทั้งข้อความอยู่ในวงเล็บ → จัดการข้างในแล้วใส่วงเล็บคืน
  const wrapped = s.match(/^\s*\((.*)\)\s*$/);
  if (wrapped) return `(${stripThai(wrapped[1])})`;
  // "ไทย (English)" → English
  const thaiThenEn = s.match(/^([^()]*)\(([^()]+)\)\s*$/);
  if (thaiThenEn && THAI.test(thaiThenEn[1]) && !/\s\/\s/.test(thaiThenEn[1]) && !THAI.test(thaiThenEn[2]) && hasLatin(thaiThenEn[2])) return thaiThenEn[2].trim();
  // "English (ไทย)" → English — ตัดวงเล็บที่เป็นคำแปลไทย (หรือมีอังกฤษที่ซ้ำกับข้อความหน้าวงเล็บ)
  s = s.replace(/\s*\(([^()]*)\)/g, (m, inner: string, offset: number) => {
    if (!THAI.test(inner)) return m;
    const rest = inner.replace(/[\u0E00-\u0E7F]+/g, ' ').replace(/\s+/g, ' ').trim();
    const before = s.slice(0, offset).toLowerCase();
    return !hasLatin(rest) || before.includes(rest.toLowerCase()) ? '' : ` (${rest})`;
  });
  // "English / ไทย" → English (คงเครื่องหมาย : ท้ายข้อความ)
  if (THAI.test(s) && /\s\/\s/.test(s)) {
    const tail = s.match(/\s*[:：]\s*$/)?.[0]?.trimEnd() ?? '';
    const parts = s.split(/\s+\/\s+/).map((p) => p.replace(/\s*[:：]\s*$/, ''));
    const kept = parts.filter((p) => !THAI.test(p));
    // ส่วนไทยที่ถูกตัดอาจลงท้ายด้วยวงเล็บภาษาอังกฤษ เช่น "ราคาพิเศษ (net)" → เก็บ "(net)" ไว้
    const suffix = parts.filter((p) => THAI.test(p)).map((p) => p.match(/\(([^()\u0E00-\u0E7F]+)\)\s*$/)?.[0] ?? '').filter(Boolean);
    if (kept.length) s = [...kept, ...suffix].join(' ') + tail;
  }
  // ที่เหลือเป็นไทยล้วน → ตัดออก
  if (THAI.test(s)) s = s.replace(/[\u0E00-\u0E7F]+/g, '');
  return s.replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/\s{2,}/g, ' ').replace(/^\s*[|·,]\s*|\s*[|·,]\s*$/g, '').trim();
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string) => string; bi: (text: string, en?: string) => string };
const LangContext = createContext<Ctx>({ lang: 'en', setLang: () => {}, t: (k) => k, bi: (text, en) => en ?? stripThai(text) });

export const LangProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(detectLang);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem(STORAGE_KEY, l); } catch { /* ignore */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const t = useCallback((key: string) => (lang === 'th' ? TH[key] ?? key : key), [lang]);
  /** ข้อความสองภาษา/ไทยที่เขียนตายตัว: EN → เฉพาะอังกฤษ (หรือคำแปลที่ให้มา), TH → ตามเดิม */
  const bi = useCallback((text: string, en?: string) => (lang === 'th' ? text : en ?? stripThai(text)), [lang]);
  const value = useMemo(() => ({ lang, setLang, t, bi }), [lang, setLang, t, bi]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
};

export const useT = () => useContext(LangContext);

/** แปลสถานะห้องสำหรับป้าย/ตัวกรอง (คงค่าเดิมในฐานข้อมูล) */
export const statusLabel = (t: (k: string) => string, status: string) => t(status);
