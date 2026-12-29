import { isValidEmail, isValidPhone } from './userContact';

/** ส่วนลดสูงสุดที่ใส่ได้ในใบเสนอราคา (บาท) */
export const MAX_DISCOUNT = 100000;

/** ปัดเป็นจำนวนเต็ม บังคับช่วง 0..MAX_DISCOUNT (ค่าที่ไม่ใช่ตัวเลข = 0) */
export const clampDiscount = (v: number) => Math.min(MAX_DISCOUNT, Math.max(0, Math.round(Number.isFinite(v) ? v : 0)));

/** อ่านส่วนลดกลับจาก Remark ที่บันทึกไว้ ("Unit: 927, Quota: Thai, Discount: 50000") */
export const parseDiscountFromRemark = (remark?: string | null) => {
  const m = /Discount:\s*([\d,]+)/i.exec(remark || '');
  return m ? clampDiscount(Number(m[1].replace(/,/g, ''))) : 0;
};

/** ราคาพิเศษ = ราคาขาย − ส่วนลด (ส่วนลดใช้จริงไม่เกินราคาขาย) */
export const applyDiscount = (sellingPrice: number, discount: number) => {
  const applied = Math.min(clampDiscount(discount), Math.max(0, sellingPrice));
  return { applied, specialPrice: Math.max(0, sellingPrice - applied) };
};

/**
 * ชื่อเต็มของลูกค้า: อย่างน้อยสองคำ (ชื่อ + นามสกุล) แต่ละคำอย่างน้อย 2 ตัวอักษร และมีตัวอักษรจริง ไม่ใช่ตัวเลขล้วน
 * ใบเสนอราคาเก็บข้อมูลลูกค้าแค่ชื่อเต็มเท่านั้น (ไม่เก็บเบอร์/อีเมลลูกค้า) จึงต้องแน่ใจว่าชื่อระบุตัวตนได้
 */
export const isFullName = (v: unknown): boolean => {
  const parts = String(v ?? '').trim().split(/\s+/).filter(Boolean);
  return parts.length >= 2 && parts.every((p) => [...p].length >= 2) && parts.every((p) => /\p{L}/u.test(p));
};

/**
 * ตรวจข้อมูลก่อนออกใบเสนอราคา — ใช้ทั้งหน้าจอและเซิร์ฟเวอร์ (เซิร์ฟเวอร์ตรวจซ้ำเสมอ)
 * - ชื่อลูกค้าต้องเป็นชื่อเต็ม
 * - เบอร์โทรและอีเมลในใบคือของ "เอเจนซี่/ผู้ขายที่ออกใบ" ไม่ใช่ของลูกค้า และต้องกรอกทุกใบ
 * @returns ข้อความผิดพลาด หรือ null ถ้าผ่าน
 */
export const quotationContactError = (f: { customerName?: unknown; phone?: unknown; email?: unknown }): string | null => {
  if (!isFullName(f.customerName)) return 'Customer full name (first and last name) is required';
  if (!isValidPhone(f.phone)) return 'Agency telephone number is required';
  if (!isValidEmail(f.email)) return 'Agency email is required';
  return null;
};

/** ช่องที่ต้องกรอกก่อนบันทึกใบเสนอราคา */
export type QuotationFormInput = {
  isAgency: boolean;
  customerName: string;
  telNo: string;
  email: string;
  salesPerson: string;
  room: string;
  project: string;
  deposit: number;
  minDeposit: number;
  installmentsCount: number;
};

/**
 * ทุกคนต้องกรอก: ชื่อเต็มลูกค้า, เบอร์โทรและอีเมลของเอเจนซี่/ผู้ขาย (ไม่ใช่ของลูกค้า), ห้อง, เงินจอง
 * ผู้ใช้ภายในต้องกรอกชื่อผู้ขายด้วย (เอเจนซี่ใช้ชื่อบัญชีของตัวเอง)
 */
export const isQuotationFormValid = (f: QuotationFormInput) => {
  const filled = (v: string) => v.trim() !== '';
  const common = quotationContactError({ customerName: f.customerName, phone: f.telNo, email: f.email }) === null
    && filled(f.room) && filled(f.project) && f.deposit >= f.minDeposit && f.installmentsCount > 0;
  if (f.isAgency) return common;
  return common && filled(f.salesPerson);
};

/**
 * เอเจนซี่ออกใบเสนอราคาราคามาตรฐานได้เองทันที (BK-04, BK-05)
 * ถ้ามีส่วนลด ต้องส่งขออนุมัติแทน เพราะเอเจนซี่ให้ส่วนลดเองไม่ได้
 */
export const agencyQuotationAction = (discount: number): 'issue' | 'request-approval' =>
  clampDiscount(discount) > 0 ? 'request-approval' : 'issue';

// ---------- คำขอส่วนลดของเอเจนซี่ (BK-06, BK-07) ----------

/** สถานะคำขอส่วนลด — adjusted = อนุมัติแต่ปรับตัวเลขส่วนลด (ดู approvedDiscount) */
export type DiscountRequestStatus = 'pending' | 'approved' | 'rejected' | 'adjusted';
export const DISCOUNT_REQUEST_STATUSES: readonly DiscountRequestStatus[] = ['pending', 'approved', 'rejected', 'adjusted'];

/** โควตาในใบเสนอราคา (Foreigner / Thai / Thai Company) → รหัสโควตาของห้อง (FQ / TQ / TC) */
export const quotaCode = (quota?: string | null): string => {
  const q = String(quota || '').trim();
  const lower = q.toLowerCase();
  if (lower === 'foreigner') return 'FQ';
  if (lower === 'thai') return 'TQ';
  if (lower === 'thai company') return 'TC';
  return q.toUpperCase();
};

type RequestData = Record<string, unknown> | null | undefined;

const numberOf = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/**
 * ส่วนลดที่เอเจนซี่ขอ — อ่านจากช่อง requestedDiscount
 * คำขอรุ่นเก่า (ก่อนมีช่องนี้) เก็บส่วนลดไว้ใน pdfData.Remark จึงอ่านจากตรงนั้นแทน
 */
export const requestedDiscountOf = (data: RequestData): number => {
  const direct = clampDiscount(numberOf(data?.requestedDiscount));
  if (direct > 0) return direct;
  const pdf = data?.pdfData as Record<string, unknown> | undefined;
  return parseDiscountFromRemark(typeof pdf?.Remark === 'string' ? pdf.Remark : '');
};

/**
 * ส่วนลดที่อนุมัติแล้ว (0 = ยังไม่อนุมัติ/ไม่อนุมัติ)
 * approved = ตามที่ขอ (หรือ approvedDiscount ถ้าบันทึกไว้), adjusted = ตัวเลขที่ผู้อนุมัติปรับ
 */
export const approvedDiscountOf = (status: string, data: RequestData): number => {
  const stored = clampDiscount(numberOf(data?.approvedDiscount));
  if (status === 'adjusted') return stored;
  if (status === 'approved') return stored > 0 ? stored : requestedDiscountOf(data);
  return 0;
};

/** เลขใบเสนอราคาที่ออกจากคำขอนี้แล้ว (ว่าง = ยังไม่ได้ใช้) — คำขอหนึ่งใบใช้ออกใบเสนอราคาได้ครั้งเดียว */
export const usedQuotationNoOf = (data: RequestData): string =>
  typeof data?.usedQuotationNo === 'string' ? data.usedQuotationNo : '';

/** เอเจนซี่กดออกใบเสนอราคาที่มีส่วนลดจากคำขอนี้ได้หรือยัง */
export const canIssueFromRequest = (status: string, data: RequestData): boolean =>
  (status === 'approved' || status === 'adjusted') && approvedDiscountOf(status, data) > 0 && !usedQuotationNoOf(data);

/** เทียบชื่อลูกค้าแบบไม่สนช่องว่างซ้ำ/ตัวพิมพ์ */
export const sameCustomerName = (a?: unknown, b?: unknown) =>
  String(a ?? '').trim().replace(/\s+/g, ' ').toLowerCase() === String(b ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

// ---------- ห้องที่ออกใบเสนอราคาได้ ----------

/** ข้อความ/รหัสที่เซิร์ฟเวอร์ตอบเมื่อห้องไม่ว่างแล้ว — หน้าเว็บแสดงข้อความเดียวกัน */
export const QUOTATION_UNAVAILABLE_MESSAGE = 'This unit is no longer available for quotation.';
export const QUOTATION_UNAVAILABLE_CODE = 'UNIT_NOT_AVAILABLE_FOR_QUOTATION';

/**
 * ออกใบเสนอราคาใหม่ได้เฉพาะห้องที่ว่าง (Available)
 * Reserved / Pending / Waiting Payment / Booked(ขายแล้ว) ออกใหม่ไม่ได้ — ใบเดิมและประวัติยังอยู่ครบ
 */
export const canQuoteUnit = (status: unknown): boolean => String(status ?? '').trim() === 'Available';

/** โลโก้ที่พิมพ์บนหัวใบเสนอราคา ตามชื่อโครงการของห้อง (ชื่อตรงกับข้อมูลห้อง/แท็บโครงการ) — ไม่รู้จักโครงการ = โลโก้บริษัท */
export const QUOTATION_FALLBACK_LOGO = '/favicon.jpg';
export const quotationLogoFor = (project?: string | null): string => {
  const p = String(project ?? '').toUpperCase().trim();
  if (!p) return QUOTATION_FALLBACK_LOGO;
  // ชื่อโครงการหลายแห่งลงท้ายด้วย "PATTAYA" (Marina Golden Bay Pattaya, The Cloud Pattaya, Harmonia ... Pattaya)
  // จึงเช็คชื่อแบรนด์ที่เฉพาะเจาะจงก่อน และเช็ค City Garden Pattaya เป็นอย่างสุดท้าย ไม่งั้นโครงการอื่นจะได้โลโก้ Pattaya
  if (p === 'PROJECT LOVEIT' || p === 'LOVEIT' || p === 'LOVE IT') return '/LOVE.jpg';
  if (p.includes('LUMINA')) return '/LUMI.png';
  if (p.includes('HARMONIA')) return '/hamologo.jpg';
  if (p.includes('OLYMPUS')) return '/OPL.jpg';
  if (p.includes('MARINA')) return '/MGB.png';
  if (p.includes('PARADISE')) return '/Paradise.svg';
  if (p.includes('TROPICANA')) return '/Tropicana.png';
  if (p.includes('PRATUMNAK')) return '/CGP.jpg';
  if (p.includes('CLOUD')) return '/TC.jpg';
  if (p.includes('TOWER')) return '/Tower.png'; // โลโก้ City Garden Tower จาก Sale Kit (คนละโลโก้กับ City Garden Pattaya)
  if (p.includes('PATTAYA')) return '/CGT.jpg'; // โลโก้ City Garden Pattaya (ผีเสื้อ)
  return QUOTATION_FALLBACK_LOGO;
};


// ---------- ข้อความคุ้มครองข้อมูลส่วนบุคคล (PDPA) ----------
// ข้อความภายในหน้าจอ (ผู้ออกใบเห็นตอนกรอกชื่อลูกค้า) และบรรทัดสั้นท้ายใบเสนอราคาที่พิมพ์/ส่งให้ลูกค้า
// ระบุเฉพาะสิ่งที่ระบบทำจริง: เก็บชื่อลูกค้าเพื่อออกใบ ไม่เก็บเบอร์/อีเมลลูกค้า และจำกัดผู้เข้าถึง
// ข้อความนี้ควรให้ฝ่ายกฎหมาย/DPO ของบริษัทตรวจก่อนใช้จริง

export const PRIVACY_NOTICE_EN =
  "Collect only the customer's name, and only to prepare this quotation (Personal Data Protection Act B.E. 2562). Do not write down the customer's phone, email, ID or passport on the quotation. Customer names are kept confidential and visible only to authorised staff and the issuing agency; do not share them outside the sales process.";
export const PRIVACY_NOTICE_TH =
  'เก็บเฉพาะชื่อ-นามสกุลลูกค้า และใช้เพื่อจัดทำใบเสนอราคานี้เท่านั้น (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562) ห้ามระบุเบอร์โทร อีเมล เลขบัตรประชาชน หรือพาสปอร์ตของลูกค้าลงในใบเสนอราคา ชื่อลูกค้าเป็นความลับ เข้าถึงได้เฉพาะเจ้าหน้าที่ที่ได้รับอนุญาตและเอเจนซี่ผู้ออกใบ ห้ามนำไปเปิดเผยนอกกระบวนการขาย';

export const PRIVACY_FOOTER_EN =
  "Privacy: the customer's personal data on this quotation is used only to prepare this offer, kept confidential and accessible only to authorised persons, in line with the Personal Data Protection Act B.E. 2562.";
export const PRIVACY_FOOTER_TH =
  'ความเป็นส่วนตัว: ข้อมูลส่วนบุคคลของลูกค้าในใบเสนอราคานี้ใช้เพื่อจัดทำข้อเสนอนี้เท่านั้น เก็บรักษาเป็นความลับ และเข้าถึงได้เฉพาะผู้ที่ได้รับอนุญาต ตามพ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562';
