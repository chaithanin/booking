import { describe, expect, it } from "vitest";
import { hasThai, localizeBody, localizeText, translateThai } from "./thaiText";
import { langOf } from "./lang";
import { AUDIT_ACTIONS } from "./auditLog";
import { AUDIT_ACTIONS_EN } from "./auditLabelsEn";
import { READ_ONLY_MESSAGE } from "./readOnly";
import { SESSION_REPLACED_MESSAGE } from "./singleSession";
import { PASSWORD_CHANGE_REQUIRED_MESSAGE } from "./passwordChange";
import { agencyDirectIssueError } from "../routes/quotations";
import { checkApprovedDiscountUse } from "./discountRequests";
import { unitCodeShapeWarning } from "./projects";
import { checkProject } from "./projectCheck";

/** ข้อความจริงที่โค้ดฝั่งเซิร์ฟเวอร์สร้างขึ้น (คัดลอกรูปแบบจาก routes) — แปลแล้วต้องไม่เหลือภาษาไทย */
const SAMPLES = [
  "บัญชีนี้อยู่ในโหมดตรวจสอบ (Audit) ดูข้อมูลได้ทั้งหมดแต่แก้ไขไม่ได้",
  "คำขอส่วนลดนี้ถูกใช้ออกใบเสนอราคาไปแล้ว",
  "คำขอส่วนลดนี้ใช้ออกใบเสนอราคา QT-001 ไปแล้ว",
  "คำขอนี้ออกใบเสนอราคา QT-001 ไปแล้ว เปลี่ยนผลไม่ได้",
  "คำขอนี้ถูกแก้ไขพร้อมกันจากที่อื่น กรุณาโหลดใหม่",
  "ออกใบเสนอราคาไม่ได้ ห้อง A101 ห้องนี้ไม่ว่างแล้วใน Mango (สถานะ Reserved)",
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ไม่พบห้อง A101 ใน Mango)",
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (เรียก Mango ไม่สำเร็จ: timeout)",
  'ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (Mango ส่งสถานะ "X" ที่ระบบยังไม่รู้จัก)',
  'ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ไม่พบโครงการ "LOVEIT" ใน Mango)',
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ไม่พบห้อง A101 ของ LOVEIT ใน Mango)",
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ยังไม่ได้ตั้งค่าบัญชี Mango ให้บริการเว็บ)",
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ปิดการตรวจสอบกับ Mango ไว้ (MANGO_CHECK=off))",
  "ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ (ไม่ได้ระบุห้อง)",
  "ห้องยังว่างใน Mango",
  // audit summary
  "รหัสผ่านไม่ถูกต้อง (somchai.k)",
  "ชื่อผู้ใช้ไม่พบในระบบ",
  "Somchai K เข้าสู่ระบบ",
  "Somchai K เข้าสู่ระบบ (เครื่องเดิมที่ค้างอยู่ถูกเตะออก)",
  "รหัสผ่านเดิมไม่ถูกต้อง",
  "เปลี่ยนรหัสผ่านของตัวเอง",
  "ขอเข้า Agency Care ผ่าน SSO",
  "ดาวน์โหลด Audit log 120 แถว",
  "บันทึกผู้ใช้: เพิ่ม 3, ลบ 1, เปลี่ยนสิทธิ์/ธง 2, ตั้งรหัสผ่านใหม่ 0",
  "สร้างผู้ใช้ somchai.k",
  "สร้างผู้ใช้ somchai.k (บทบาท SALES)",
  "ลบผู้ใช้ somchai.k",
  "ระงับบัญชี siam01",
  "เปิดบัญชี siam01 คืน",
  "บัญชีถูกระงับ (siam01)",
  "เปลี่ยนรูปโปรไฟล์ของตัวเอง",
  "ลบรูปโปรไฟล์ของตัวเอง",
  "เปลี่ยนรูปโปรไฟล์ของ somchai.k",
  "ลบรูปโปรไฟล์ของ somchai.k",
  "แก้ไขสิทธิ์ผู้ใช้ somchai.k",
  "แก้ไขสิทธิ์ผู้ใช้หลายคน (5 คน)",
  'บันทึก template สิทธิ์ "SALES"',
  'ลบ template สิทธิ์ "SALES"',
  'สร้าง API key "Mango"',
  'แก้ไข API key "Mango"',
  'เพิกถอน API key "Mango"',
  "ห้อง A101: Available → Reserved",
  "แก้ไขข้อมูลห้อง A101",
  "Import ห้อง (merge): สร้าง 10, แก้ 5, ลบ 0, ข้าม 2",
  "แก้ไขห้อง A101 (Admin): status, price",
  "ลบห้อง A101",
  "ลบห้องทั้งโครงการ LOVEIT (120 ห้อง)",
  "เปลี่ยนรหัสห้อง 12 ห้อง",
  "ออกใบเสนอราคา QT-001 ห้อง A101 (TC)",
  "ขออนุมัติส่วนลด 5% (QT-002)",
  "ส่งคำขออนุมัติใบเสนอราคา (QT-002)",
  "ตั้งสถานะคำขอ QT-002 เป็น approved",
  "ดาวน์โหลด/พิมพ์ Price list LOVEIT (pdf)",
  "ดาวน์โหลด/พิมพ์ใบเสนอราคา QT-001 (pdf)",
  "ดาวน์โหลด/พิมพ์รายงาน Sales (xlsx)",
  "Export ข้อมูล rooms (csv)",
];

describe("translateThai", () => {
  it.each(SAMPLES)("แปลแล้วไม่เหลือภาษาไทย: %s", (s) => {
    const out = translateThai(s);
    expect(hasThai(out), out).toBe(false);
    expect(out).not.toBe(s);
  });

  it("ข้อความจริงจากโค้ดแปลได้ครบ", () => {
    const real = [
      READ_ONLY_MESSAGE,
      SESSION_REPLACED_MESSAGE,
      PASSWORD_CHANGE_REQUIRED_MESSAGE,
      agencyDirectIssueError(true, "Discount: 5000")?.error ?? "",
      checkApprovedDiscountUse({ request: null, user: { uid: "u", name: "n" }, discount: 1, project: "p", unit: "u", quota: "q", customerName: "c" })?.error ?? "",
      unitCodeShapeWarning(["101", "102", "103"], ["0101", "0102"]) ?? "",
    ];
    for (const r of real) {
      expect(hasThai(r), "ต้นฉบับต้องเป็นไทย").toBe(true);
      expect(hasThai(translateThai(r)), translateThai(r)).toBe(false);
    }
  });

  it("ข้อความที่ไม่รู้จักคืนค่าเดิม และข้อความอังกฤษไม่ถูกแตะ", () => {
    expect(translateThai("ข้อความใหม่ที่ยังไม่มีกฎ")).toBe("ข้อความใหม่ที่ยังไม่มีกฎ");
    expect(translateThai("Project not found")).toBe("Project not found");
  });

  it("ชื่อเหตุการณ์ดาวน์โหลดตรงกับ AUDIT_ACTIONS (กฎที่ขึ้นต้นด้วยชื่อเหตุการณ์ไม่หลุดจากกัน)", () => {
    for (const code of ["download.pricelist", "download.quotation", "download.report", "download.export"] as const) {
      const out = translateThai(`${AUDIT_ACTIONS[code]} x (pdf)`);
      expect(hasThai(out), `${code} → ${out}`).toBe(false);
      expect(AUDIT_ACTIONS_EN[code]).toBeTruthy();
    }
  });
});

describe("localizeText / localizeBody", () => {
  it("th ไม่เปลี่ยนอะไร", () => {
    expect(localizeText("th", "ลบห้อง A1")).toBe("ลบห้อง A1");
    const body = { error: "ลบห้อง A1" };
    expect(localizeBody("th", body)).toBe(body);
  });

  it("en แปลเฉพาะช่อง error/message/warning/note ระดับบนสุด", () => {
    const body = { error: READ_ONLY_MESSAGE, warning: "ลบห้อง A1", data: { name: "ลบห้อง A1" }, code: "READ_ONLY_MODE" };
    const out = localizeBody("en", body);
    expect(hasThai(out.error)).toBe(false);
    expect(out.warning).toBe("Deleted unit A1");
    expect(out.data.name).toBe("ลบห้อง A1");
    expect(out.code).toBe("READ_ONLY_MODE");
  });

  it("body ที่ไม่ใช่ object (array/null/string) ผ่านไปเฉย ๆ", () => {
    expect(localizeBody("en", null)).toBeNull();
    expect(localizeBody("en", [{ error: "ลบห้อง A1" }])).toEqual([{ error: "ลบห้อง A1" }]);
  });
});

describe("langOf", () => {
  it("อ่านจากหัว X-App-Lang เท่านั้น ไม่ส่ง = ไทย", () => {
    expect(langOf({ headers: { "x-app-lang": "en" } })).toBe("en");
    expect(langOf({ headers: { "x-app-lang": "EN" } })).toBe("en");
    expect(langOf({ headers: { "x-app-lang": "th" } })).toBe("th");
    expect(langOf({ headers: { "x-app-lang": "fr" } })).toBe("th");
    expect(langOf({ headers: {} })).toBe("th");
  });
});

describe("checkProject ภาษาอังกฤษ", () => {
  it("ทุกข้อความผลตรวจเป็นอังกฤษ และไทยยังเป็นไทยเหมือนเดิม", () => {
    const types = [{ name: "A · T1", sqm: 20, standardPrice: 0, bathrooms: 0, imageUrl: "" }, { name: "A · T9", sqm: 30, standardPrice: 1, bathrooms: 1, imageUrl: "x" }];
    const rooms = [
      { Room: "A101", Building: "A", Type: "A · T1", SizeValue: 25 },
      { Room: "A0102", Building: "A", Type: "Ghost", SizeValue: 20 },
      { Room: "A103", Building: "A", Type: "" , SizeValue: 20 },
      { Room: "A104", Building: "A", Type: "A · T1", SizeValue: 20 },
    ];
    const plan = { project: "P", types: [{ building: "A", type: "T1", sqm: 22, bedrooms: 1 }], suffixMap: { A: { "01": "T1", "03": "T1" } } };
    const en = checkProject(rooms, types, plan, "en");
    const th = checkProject(rooms, types, plan);
    const flat = (r: ReturnType<typeof checkProject>) => JSON.stringify([r.checks, r.problemRooms]);
    expect(hasThai(flat(en)), flat(en)).toBe(false);
    expect(hasThai(flat(th))).toBe(true);
    expect(en.problems).toBe(th.problems);
    expect(checkProject(rooms, types, null, "en").checks.some((c) => hasThai(c.name + c.detail))).toBe(false);
  });
});
