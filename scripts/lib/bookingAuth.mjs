/**
 * ตรวจค่าที่ส่งมาเป็นรหัสผ่าน/โทเค็นก่อนยิง API
 *
 * เหตุที่ต้องมี: คำสั่งตัวอย่างในคู่มือเขียนว่า `BOOKING_TOKEN="<token>"` เวลาคัดลอกไปรัน
 * บางครั้งลืมแทนค่าจริง สคริปต์ก็ยิงไปด้วยคำว่า "<token>" แล้วได้ 401 Unauthorized กลับมา
 * ซึ่งอ่านแล้วเข้าใจผิดว่าโทเค็นหมดอายุหรือบัญชีไม่มีสิทธิ์ ทั้งที่ยังไม่ได้ใส่โทเค็นเลย
 * (และการเดารหัสซ้ำๆ ยังไปโดนตัวจำกัดจำนวนครั้งล็อกอินของเซิร์ฟเวอร์ด้วย)
 *
 * โทเค็นของระบบเป็น JWT จึงเป็นสามส่วนคั่นด้วยจุดเสมอ — อะไรที่ไม่ใช่รูปนี้ไม่ต้องยิงไปให้เสียเวลา
 */

/** ค่าที่หน้าตาเหมือนที่เว้นไว้ให้แทน ไม่ใช่ค่าจริง เช่น <token> · … · your-password · xxxx */
export function isPlaceholder(value) {
  const v = String(value ?? "").trim();
  if (!v) return true;
  if (/^[<[{(].*[>\]})]$/.test(v)) return true; // <token> [token] {token} (token)
  if (/^[.…]+$/.test(v)) return true; // … หรือ ...
  if (/^x+$/i.test(v)) return true; // xxxx
  return /^(token|user|username|password|pass|secret|your[-_ ]?\w+|change[-_ ]?me|todo)$/i.test(v);
}

/** โทเค็นต้องเป็น JWT สามส่วน (header.payload.signature) */
export function looksLikeJwt(value) {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(String(value ?? "").trim());
}

const HOW_TO_GET_TOKEN =
  'เอาโทเค็นจริงจากเบราว์เซอร์: เปิดหน้าเว็บที่ล็อกอินแล้ว กด F12 › Console พิมพ์ localStorage.getItem("app_token")\n' +
  "หรือใช้รหัสผ่านแทน: export BOOKING_USER=… BOOKING_PASSWORD=… แล้ว unset BOOKING_TOKEN";

/**
 * บอกว่าข้อมูลยืนยันตัวตนใช้ได้ไหม
 * @returns null = ใช้ได้ · string = ข้อความบอกปัญหาให้เอาไปแสดงแล้วออกจากโปรแกรม
 */
export function credentialProblem({ token, user, password } = {}) {
  const t = String(token ?? "").trim();
  const u = String(user ?? "").trim();
  const p = String(password ?? "").trim();

  if (t) {
    if (isPlaceholder(t)) {
      return `BOOKING_TOKEN ยังเป็นค่าตัวอย่าง "${t}" ไม่ใช่โทเค็นจริง\n${HOW_TO_GET_TOKEN}`;
    }
    if (!looksLikeJwt(t)) {
      return `BOOKING_TOKEN ไม่ใช่รูปแบบโทเค็นของระบบ (ต้องเป็นสามส่วนคั่นด้วยจุด) ที่ให้มายาว ${t.length} ตัวอักษร\n${HOW_TO_GET_TOKEN}`;
    }
    return null;
  }

  if (!u && !p) return "ต้องมี BOOKING_TOKEN หรือ BOOKING_USER + BOOKING_PASSWORD";
  const missing = [!u && "BOOKING_USER", !p && "BOOKING_PASSWORD"].filter(Boolean);
  if (missing.length) return `ขาด ${missing.join(" และ ")}`;
  const fake = [isPlaceholder(u) && `BOOKING_USER ("${u}")`, isPlaceholder(p) && "BOOKING_PASSWORD"].filter(Boolean);
  if (fake.length) return `${fake.join(" และ ")} ยังเป็นค่าตัวอย่าง ไม่ใช่ค่าจริง — การล็อกอินผิดซ้ำๆ จะถูกระบบจำกัดจำนวนครั้ง`;
  return null;
}

/**
 * บัญชี Mango — แยกฟังก์ชันไว้เพราะข้อความต่างกัน และ Mango ไม่มีโทเค็นให้ใช้แทน
 * @returns null = ใช้ได้ · string = ข้อความบอกปัญหา
 */
export function mangoCredentialProblem({ user, password } = {}) {
  const u = String(user ?? "").trim();
  const p = String(password ?? "").trim();
  const missing = [!u && "MANGO_USER", !p && "MANGO_PASS"].filter(Boolean);
  if (missing.length) return `ต้องมี ${missing.join(" / ")} (ใส่ผ่าน environment variable ห้ามฝังในโค้ด)`;
  const fake = [isPlaceholder(u) && `MANGO_USER ("${u}")`, isPlaceholder(p) && "MANGO_PASS"].filter(Boolean);
  if (fake.length) {
    return `${fake.join(" และ ")} ยังเป็นค่าตัวอย่าง ไม่ใช่ค่าจริง\n` +
      "บัญชีที่ใช้ได้อยู่ใน Secret Manager: gcloud secrets versions access latest --secret=mango-sync-user";
  }
  return null;
}
