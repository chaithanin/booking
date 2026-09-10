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
