export const PROJECT_TYPES = {
  HIGH_RISE: "ไฮไรส์ (High-rise)",
  LOW_RISE: "โลว์ไรส์ (Low-rise)",
  HOUSE: "บ้าน / วิลล่า",
} as const;

export const PROJECT_STATUS = {
  SELLING: "กำลังขาย",
  COMPLETED: "สร้างเสร็จแล้ว",
  SOLD_OUT: "ขายหมดแล้ว",
} as const;

export const LOCATIONS = [
  "Centre",
  "Pratumnak",
  "Naklua",
  "Sea-side / Banglamung Soi 16",
  "Jomtien",
  "อื่นๆ",
] as const;

export const UNIT_TYPES = {
  STUDIO: "สตูดิโอ",
  ONE_BED: "1 ห้องนอน",
  TWO_BED: "2 ห้องนอน",
  THREE_BED: "3 ห้องนอน",
  PENTHOUSE: "เพนท์เฮาส์",
  HOUSE: "บ้าน",
} as const;

export const UNIT_STATUS = {
  AVAILABLE: "ว่าง",
  RESERVED: "จองแล้ว",
  SOLD: "ขายแล้ว",
} as const;

export const BOOKING_STATUS = {
  PENDING: "รอยืนยัน",
  CONFIRMED: "ยืนยันแล้ว (วางเงินจอง)",
  COMPLETED: "โอนกรรมสิทธิ์แล้ว",
  CANCELLED: "ยกเลิก",
} as const;

export type UnitStatus = keyof typeof UNIT_STATUS;
export type BookingStatus = keyof typeof BOOKING_STATUS;

/** สถานะถัดไปที่อนุญาตให้เปลี่ยนได้ */
export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

/** สถานะยูนิตที่สอดคล้องกับสถานะการจอง */
export const UNIT_STATUS_FOR_BOOKING: Record<BookingStatus, UnitStatus> = {
  PENDING: "RESERVED",
  CONFIRMED: "RESERVED",
  COMPLETED: "SOLD",
  CANCELLED: "AVAILABLE",
};

export const ROLES = {
  ADMIN: "ผู้ดูแลระบบ",
  CLOSER: "Closer / ผู้จัดการ",
  SALES: "Sales Rep",
} as const;

export const FOLLOWUP_TYPES = {
  CALL: "โทรติดตาม",
  VIDEO_CALL: "วิดีโอคอล",
  APPOINTMENT: "นัดเข้าออฟฟิศ",
  VISIT: "พาชมโครงการ",
  NOTE: "บันทึก",
} as const;
