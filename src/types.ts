
export type RoomStatus = 'Available' | 'Reserved' | 'Pending' | 'Waiting Payment' | 'Booked';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}


export interface Room {
  Project?: string; // Project identifier (Loveit or Lumina)
  Building: string;
  Floor: string;
  Room: string;
  Status: RoomStatus;
  Size: string;
  View: string;
  Price: number;
  PriceTC?: number;
  PriceFQ?: number;
  PriceTQ?: number;
  Type: string;
  LastUpdate: string;
  Note: string;
  Customer?: string;
  Mobile?: string;
  Sale?: string;
  Agency?: string;
  Quota?: 'TC' | 'FQ' | 'TQ';
  Payment?: 'CASH' | 'QR Code' | 'Credit Card' | 'Transfer';
  BookingID?: string;
  BookingTime?: string;
  SizeValue?: number; // Numeric value for quota calculation
  Direction?: string; // ทิศ (North / South / ...)
  ImageUrl?: string; // รูปห้อง (Project Management)
  TypeImageUrl?: string; // รูปของแบบห้องที่ห้องนี้ใช้ — เซิร์ฟเวอร์แนบมาให้ ไม่ได้เก็บที่ห้อง
  Bedrooms?: number; // จำนวนห้องนอนของแบบห้องที่ห้องนี้ใช้ (0 = สตูดิโอ) — เซิร์ฟเวอร์แนบมาให้จากแม่แบบ
  locked_by?: string;
  lock_expires_at?: number; // Internal addition for 10-min countdown
}

export interface MapCoordinate {
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  lx?: number; // Label X percentage
  ly?: number; // Label Y percentage
  ux?: number; // Unit Plan X percentage
  uy?: number; // Unit Plan Y percentage
}

export interface RoomMap {
  [roomId: string]: MapCoordinate;
}

export interface Project {
  id: string;
  name: string;
  type: 'condo' | 'house';
  buildings?: string[];
  floors?: number;
}

/** adjusted = อนุมัติแต่ปรับตัวเลขส่วนลด (ดู approvedDiscount) */
export type QuotationStatus = 'pending' | 'approved' | 'rejected' | 'adjusted';

export interface AuditLogEntry {
  status: QuotationStatus | 'submitted' | 'pdf_generated' | 'issued';
  timestamp: string;
  user: string;
  reason?: string;
  source?: 'booking' | 'agency-care';
  approvedDiscount?: number;
  quotationNo?: string;
}

export interface QuotationRequest {
  id: string; // e.g., QT-20260722-001
  quotationNo: string;
  room: string;
  project: string;
  agency: string;
  salesPerson: string;
  customerName: string;
  /** เบอร์/อีเมลของเอเจนซี่หรือผู้ขายที่ออกใบ (ไม่ใช่ของลูกค้า) */
  agencyPhone?: string;
  agencyEmail?: string;
  /** @deprecated คำขอเก่าเคยเก็บเบอร์/อีเมลลูกค้า — ไม่เก็บแล้ว แสดงเฉพาะคำขอเก่า */
  customerPhone?: string;
  customerEmail?: string;
  customerPassport: string;
  customerIDCard: string;
  nationality: 'Thai' | 'Foreigner';
  price: number;
  currentPrice: number;
  status: QuotationStatus;
  rejectReason?: string;
  createdAt: string;
  createdBy: string;
  auditLog: AuditLogEntry[];
  pdfData?: any; // To store data needed for PDF generation later
  /** โควตาตามใบเสนอราคา (Foreigner / Thai / Thai Company) */
  quota?: string;
  /** ส่วนลดที่เอเจนซี่ขอ (BK-06) — เป็นแค่คำขอ ไม่ได้ใช้กับใบเสนอราคาจนกว่าจะอนุมัติ */
  requestedDiscount?: number;
  /** ส่วนลดที่อนุมัติแล้ว (BK-07) — 0 ถ้ายังไม่อนุมัติ/ไม่อนุมัติ (เซิร์ฟเวอร์คำนวณให้) */
  approvedDiscount?: number;
  /** เหตุผลของผู้อนุมัติ (อนุมัติ/ปรับตัวเลข/ไม่อนุมัติ) */
  decisionReason?: string | null;
  decidedBy?: { id: string; name: string } | null;
  decidedAt?: string | null;
  decisionSource?: 'booking' | 'agency-care' | null;
  /** เลขใบเสนอราคาที่ออกจากคำขอนี้แล้ว (ใช้ได้ครั้งเดียว) */
  usedQuotationNo?: string | null;
}

export interface SaleUser {
  id: string;
  name: string;
  password?: string;
  isAdmin?: boolean;
  isAgency?: boolean;
  /** Agency.code ของ Agency Care — ผูกบัญชีเอเจนซี่กับทะเบียนเอเจนซี่ (Admin เท่านั้นที่ตั้งได้) */
  agencyCode?: string | null;
  /** ระงับบัญชีชั่วคราว (Admin เห็นเท่านั้น) — null = ใช้งานได้ */
  suspendedAt?: string | null;
  suspendReason?: string | null;
  /** รูปโปรไฟล์ (data URI) — ว่าง/ไม่มี = แสดงอักษรย่อชื่อ; รายชื่อผู้ใช้ทั้งหมดส่งมาให้เฉพาะผู้ดูแลผู้ใช้ */
  avatar?: string | null;
  /** ข้อมูลติดต่อสำหรับทะเบียนผู้ใช้ (ไม่บังคับ) — เซิร์ฟเวอร์ส่งให้เฉพาะผู้ดูแลผู้ใช้ */
  agencyName?: string | null;
  phone?: string | null;
  email?: string | null;
  /** บัญชีที่ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน (สร้างด้วยรหัสเริ่มต้น) — เซิร์ฟเวอร์ส่งมาตอนล็อกอิน */
  mustChangePassword?: boolean;
}
