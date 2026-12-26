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
 * เอเจนซี่บังคับกรอกชื่อลูกค้าอย่างเดียว (BK-03) — เบอร์โทร อีเมล และเซลส์ไม่บังคับ
 * ผู้ใช้ภายในยังต้องกรอกครบเหมือนเดิม
 */
export const isQuotationFormValid = (f: QuotationFormInput) => {
  const filled = (v: string) => v.trim() !== '';
  const common = filled(f.customerName) && filled(f.room) && filled(f.project) && f.deposit >= f.minDeposit && f.installmentsCount > 0;
  if (f.isAgency) return common;
  return common && filled(f.telNo) && filled(f.email) && filled(f.salesPerson);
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
  if (p === 'PROJECT LOVEIT' || p === 'LOVEIT' || p === 'LOVE IT') return '/LOVE.jpg';
  if (p.includes('LUMINA')) return '/LUMI.png';
  if (p.includes('HARMONIA')) return '/hamologo.jpg';
  if (p.includes('PRATUMNAK')) return '/CGP.jpg';
  // ต้องมาก่อน PATTAYA: "THE CLOUD PATTAYA" มีคำว่า PATTAYA ด้วย
  if (p.includes('CLOUD')) return '/TC.jpg';
  if (p.includes('PATTAYA')) return '/CGT.jpg'; // City Garden Pattaya ใช้โลโก้ชุดเดียวกับ Tower (เหมือนแท็บโครงการ)
  if (p.includes('TOWER')) return '/CGT.jpg';
  if (p.includes('OLYMPUS')) return '/OPL.jpg';
  if (p.includes('MARINA')) return '/MGB.png';
  if (p.includes('PARADISE')) return '/Paradise.svg';
  if (p.includes('TROPICANA')) return '/Tropicana.png';
  return QUOTATION_FALLBACK_LOGO;
};
