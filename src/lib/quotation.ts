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
