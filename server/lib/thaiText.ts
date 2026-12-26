/**
 * แปลข้อความไทยที่เซิร์ฟเวอร์สร้างเป็นอังกฤษ ตอนส่งออก (ไม่แตะข้อมูลที่เก็บใน DB)
 *  - ข้อความ error/warning ที่ตอบกลับหน้าเว็บ
 *  - สรุปรายการ (summary) ใน Audit log — แถวเก่าก็แปลได้ เพราะแปลตอนอ่าน
 * ข้อความที่ไม่รู้จักคืนค่าเดิม (ยังเป็นไทย ไม่ทำให้ระบบพัง) — ข้อความใหม่ที่เพิ่มในโค้ดต้องเพิ่มกฎที่นี่
 */
export type Lang = "th" | "en";

type Rule = [RegExp, (m: RegExpMatchArray) => string];

const THAI = /[\u0E00-\u0E7F]/;
export const hasThai = (s: unknown): boolean => typeof s === "string" && THAI.test(s);

// ข้อความที่ประกอบเข้าด้วยกัน (ส่วนท้ายเป็นเหตุผลจาก Mango) ต้องแปลซ้อน
const RULES: Rule[] = [
  // ── ข้อความคงที่ ──
  [/^บัญชีนี้อยู่ในโหมดตรวจสอบ \(Audit\) ดูข้อมูลได้ทั้งหมดแต่แก้ไขไม่ได้$/, () => "This account is in Audit mode: you can view everything but cannot make changes."],
  [/^บัญชีนี้ถูกเข้าสู่ระบบจากเครื่องอื่น — บัญชีนี้ใช้ได้ทีละเครื่องเท่านั้น กรุณาเข้าสู่ระบบใหม่$/, () => "This account was signed in on another device — it can only be used on one device at a time. Please sign in again."],
  [/^ต้องเปลี่ยนรหัสผ่านก่อนใช้งาน — กรุณาตั้งรหัสผ่านใหม่$/, () => "You must change your password before continuing — please set a new password."],
  [/^เอเจนซี่ออกใบเสนอราคาที่มีส่วนลดเองไม่ได้ ต้องส่งขออนุมัติส่วนลด$/, () => "Agencies cannot issue a quotation with a discount themselves — submit a discount approval request."],
  [/^คำขอส่วนลดนี้ถูกใช้ออกใบเสนอราคาไปแล้ว$/, () => "This discount request has already been used to issue a quotation."],
  [/^ไม่พบคำขอส่วนลดนี้$/, () => "Discount request not found."],
  [/^คำขอส่วนลดนี้ยังไม่ได้รับอนุมัติ$/, () => "This discount request has not been approved yet."],
  [/^ส่วนลดในใบเสนอราคาต้องเท่ากับส่วนลดที่อนุมัติ$/, () => "The discount on the quotation must equal the approved discount."],
  [/^โครงการ ห้อง โควตา หรือชื่อลูกค้าไม่ตรงกับคำขอส่วนลดที่อนุมัติ$/, () => "The project, unit, quota or customer name does not match the approved discount request."],
  [/^คำขอนี้ถูกแก้ไขพร้อมกันจากที่อื่น กรุณาโหลดใหม่$/, () => "This request was modified elsewhere at the same time — please reload."],
  [/^ตั้ง TRUST_PROXY_HOPS ให้ตรงกับ hopsFromRight ของ IP จริงของคุณ$/, () => "Set TRUST_PROXY_HOPS to match the hopsFromRight of your real IP."],
  [/^ห้องยังว่างใน Mango$/, () => "The unit is available in Mango"],
  [/^ปิดการตรวจสอบกับ Mango ไว้ \(MANGO_CHECK=off\)$/, () => "The Mango check is turned off (MANGO_CHECK=off)"],
  [/^ยังไม่ได้ตั้งค่าบัญชี Mango ให้บริการเว็บ$/, () => "The web service's Mango account is not configured"],
  [/^ไม่ได้ระบุห้อง$/, () => "No unit specified"],

  // ── ข้อความที่มีตัวแปร ──
  [/^คำขอส่วนลดนี้ใช้ออกใบเสนอราคา (.+) ไปแล้ว$/, (m) => `This discount request was already used for quotation ${m[1]}.`],
  [/^คำขอนี้ออกใบเสนอราคา (.+) ไปแล้ว เปลี่ยนผลไม่ได้$/, (m) => `This request was already used for quotation ${m[1]}; its decision cannot be changed.`],
  [/^ออกใบเสนอราคาไม่ได้ ห้อง (\S+) ([\s\S]+)$/, (m) => `Cannot issue a quotation for unit ${m[1]}: ${translateThai(m[2])}`],
  [/^ตรวจสถานะห้องกับ Mango ไม่ได้ จึงยังออกใบเสนอราคาไม่ได้ \(([\s\S]+)\)$/, (m) => `Could not check the unit status with Mango, so the quotation cannot be issued yet (${translateThai(m[1])})`],
  [/^ไม่พบห้อง (.+) ของ (.+) ใน Mango$/, (m) => `Unit ${m[1]} of ${m[2]} not found in Mango`],
  [/^ไม่พบห้อง (.+) ใน Mango$/, (m) => `Unit ${m[1]} not found in Mango`],
  [/^ไม่พบโครงการ "(.*)" ใน Mango$/, (m) => `Project "${m[1]}" not found in Mango`],
  [/^Mango ส่งสถานะ "(.*)" ที่ระบบยังไม่รู้จัก$/, (m) => `Mango returned status "${m[1]}" which the system does not recognise`],
  [/^ห้องนี้ไม่ว่างแล้วใน Mango \(สถานะ (.*)\)$/, (m) => `This unit is no longer available in Mango (status ${m[1]})`],
  [/^เรียก Mango ไม่สำเร็จ: ([\s\S]*)$/, (m) => `Mango call failed: ${m[1]}`],
  [/^ชั้นนี้มีห้องอยู่แล้ว (\d+) ห้อง รหัส (.+) \(ยาว (\d+) หลัก\) แต่รหัสที่จะสร้างคือ (.+) \(ยาว (\d+) หลัก\) — มักเกิดจากตั้ง prefix ของชั้นผิด ตรวจก่อนสร้าง$/,
    (m) => `This floor already has ${m[1]} unit(s) with codes ${m[2]} (${m[3]} digits), but the codes to be created are ${m[4]} (${m[5]} digits) — usually caused by a wrong floor prefix. Check before creating.`],

  // ── สรุปรายการใน Audit log ──
  [/^รหัสผ่านไม่ถูกต้อง \((.*)\)$/, (m) => `Wrong password (${m[1]})`],
  [/^ชื่อผู้ใช้ไม่พบในระบบ$/, () => "Username not found"],
  [/^([\s\S]*?) เข้าสู่ระบบ( \(เครื่องเดิมที่ค้างอยู่ถูกเตะออก\))?$/, (m) => `${m[1]} signed in${m[2] ? " (the previous device was signed out)" : ""}`],
  [/^รหัสผ่านเดิมไม่ถูกต้อง$/, () => "Current password was incorrect"],
  [/^เปลี่ยนรหัสผ่านของตัวเอง$/, () => "Changed own password"],
  [/^ขอเข้า Agency Care ผ่าน SSO$/, () => "Requested Agency Care access via SSO"],
  [/^ดาวน์โหลด Audit log (\d+) แถว$/, (m) => `Downloaded the audit log (${m[1]} rows)`],
  [/^บันทึกผู้ใช้: เพิ่ม (\d+), ลบ (\d+), เปลี่ยนสิทธิ์\/ธง (\d+), ตั้งรหัสผ่านใหม่ (\d+)$/, (m) => `Saved users: added ${m[1]}, removed ${m[2]}, permission/flag changes ${m[3]}, password resets ${m[4]}`],
  [/^สร้างผู้ใช้ (.+?)(?: \(บทบาท (.*)\))?$/, (m) => `Created user ${m[1]}${m[2] !== undefined ? ` (role ${m[2]})` : ""}`],
  [/^ลบผู้ใช้ (.+)$/, (m) => `Deleted user ${m[1]}`],
  [/^ระงับบัญชี (.+)$/, (m) => `Suspended account ${m[1]}`],
  [/^เปิดบัญชี (.+) คืน$/, (m) => `Reactivated account ${m[1]}`],
  [/^บัญชีถูกระงับ \((.+)\)$/, (m) => `Account suspended (${m[1]})`],
  [/^เปลี่ยนรูปโปรไฟล์ของตัวเอง$/, () => "Changed own profile picture"],
  [/^ลบรูปโปรไฟล์ของตัวเอง$/, () => "Removed own profile picture"],
  [/^เปลี่ยนรูปโปรไฟล์ของ (.+)$/, (m) => `Changed the profile picture of ${m[1]}`],
  [/^ลบรูปโปรไฟล์ของ (.+)$/, (m) => `Removed the profile picture of ${m[1]}`],
  [/^แก้ไขสิทธิ์ผู้ใช้หลายคน \((\d+) คน\)$/, (m) => `Edited permissions of ${m[1]} users`],
  [/^แก้ไขสิทธิ์ผู้ใช้ (.+)$/, (m) => `Edited permissions of user ${m[1]}`],
  [/^บันทึก template สิทธิ์ "(.*)"$/, (m) => `Saved permission template "${m[1]}"`],
  [/^ลบ template สิทธิ์ "(.*)"$/, (m) => `Deleted permission template "${m[1]}"`],
  [/^สร้าง API key "(.*)"$/, (m) => `Created API key "${m[1]}"`],
  [/^แก้ไข API key "(.*)"$/, (m) => `Edited API key "${m[1]}"`],
  [/^เพิกถอน API key "(.*)"$/, (m) => `Revoked API key "${m[1]}"`],
  [/^ห้อง (.+?): (.*) → (.*)$/, (m) => `Unit ${m[1]}: ${m[2]} → ${m[3]}`],
  [/^แก้ไขข้อมูลห้อง (.+)$/, (m) => `Edited unit ${m[1]}`],
  [/^Import ห้อง \((.*)\): สร้าง (\d+), แก้ (\d+), ลบ (\d+), ข้าม (\d+)$/, (m) => `Import units (${m[1]}): created ${m[2]}, updated ${m[3]}, deleted ${m[4]}, skipped ${m[5]}`],
  [/^แก้ไขห้อง (.+?) \(Admin\): ([\s\S]*)$/, (m) => `Edited unit ${m[1]} (Admin): ${m[2]}`],
  [/^ลบห้องทั้งโครงการ (.+) \((\d+) ห้อง\)$/, (m) => `Deleted all units of project ${m[1]} (${m[2]} units)`],
  [/^ลบห้อง (.+)$/, (m) => `Deleted unit ${m[1]}`],
  [/^เปลี่ยนรหัสห้อง (\d+) ห้อง$/, (m) => `Renumbered ${m[1]} unit(s)`],
  [/^ออกใบเสนอราคา (\S+) ห้อง (.+?) \((.*)\)$/, (m) => `Issued quotation ${m[1]} for unit ${m[2]} (${m[3]})`],
  [/^ขออนุมัติส่วนลด (.+?)% \((.*)\)$/, (m) => `Requested ${m[1]}% discount approval (${m[2]})`],
  [/^ส่งคำขออนุมัติใบเสนอราคา \((.*)\)$/, (m) => `Submitted a quotation approval request (${m[1]})`],
  [/^ตั้งสถานะคำขอ (\S+) เป็น (.+)$/, (m) => `Set request ${m[1]} to ${m[2]}`],
  // ดาวน์โหลดจากหน้าเว็บ: "<ชื่อเหตุการณ์> <ชื่อไฟล์> (<รูปแบบ>)"
  [/^ดาวน์โหลด\/พิมพ์ Price list([\s\S]*)$/, (m) => `Downloaded / printed a price list${m[1]}`],
  [/^ดาวน์โหลด\/พิมพ์ใบเสนอราคา([\s\S]*)$/, (m) => `Downloaded / printed a quotation${m[1]}`],
  [/^ดาวน์โหลด\/พิมพ์รายงาน([\s\S]*)$/, (m) => `Downloaded / printed a report${m[1]}`],
  [/^Export ข้อมูล([\s\S]*)$/, (m) => `Exported data${m[1]}`],
];

/** คืนข้อความอังกฤษ ถ้าไม่มีกฎที่ตรงก็คืนข้อความเดิม */
export function translateThai(text: string): string {
  if (!hasThai(text)) return text;
  for (const [re, fn] of RULES) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  return text;
}

/** ตัวช่วยแปลงข้อความตามภาษา — th คืนเดิม */
export const localizeText = (lang: Lang, text: string): string => (lang === "en" ? translateThai(text) : text);

/** แปลช่อง error/warning/message ระดับบนสุดของ response (ไม่แตะข้อมูลอื่น) */
export function localizeBody<T>(lang: Lang, body: T): T {
  if (lang !== "en" || !body || typeof body !== "object" || Array.isArray(body)) return body;
  const out: Record<string, unknown> = { ...(body as Record<string, unknown>) };
  for (const k of ["error", "message", "warning", "note"]) if (typeof out[k] === "string") out[k] = translateThai(out[k] as string);
  return out as T;
}
