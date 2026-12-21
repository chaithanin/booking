import { createPublicKey, createSign, createVerify, randomBytes } from "node:crypto";

/**
 * SSO ticket: Booking → Agency Care (Marketing Materials). JWT ES256, อายุสั้น ใช้ได้ครั้งเดียว
 *
 * เขียนด้วย node:crypto ตรง ๆ (ไม่เพิ่ม dependency) — รูปแบบเดียวกับที่ Agency Care ตรวจ (ฝั่งนั้นมีสำเนาของ
 * verifyTicket ด้านล่าง): header {alg:ES256, typ:JWT, kid} · payload {iss, aud, sub, agc, jti, iat, exp}
 *   iss  = "booking.chaithanin.com"           aud = "agency-care"
 *   sub  = username ของบัญชีใน Booking          agc = Agency.code ที่บัญชีนี้ผูกอยู่
 *   jti  = เลขสุ่มใช้ครั้งเดียว (Agency Care จำไว้จนหมดอายุ ใช้ซ้ำไม่ได้)
 * ลายเซ็นเป็นรูปแบบ IEEE-P1363 (r||s) ตามที่ JWS ES256 กำหนด ไม่ใช่ DER ของ OpenSSL
 *
 * ไม่มีข้อมูลส่วนตัวในตั๋ว: ไม่มีอีเมล เบอร์ ชื่อ หรือรหัสผ่าน และตั๋วอยู่ใน URL fragment เท่านั้น (ไม่เข้า log)
 */
export const SSO_ISSUER = "booking.chaithanin.com";
export const SSO_AUDIENCE = "agency-care";
export const SSO_DEFAULT_TTL_SEC = 60;
export const SSO_MAX_TTL_SEC = 120;

export interface SsoClaims { iss: string; aud: string; sub: string; agc: string; jti: string; iat: number; exp: number }

const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");

export interface SignOptions {
  privateKeyPem: string;
  kid: string;
  ttlSec?: number;
  now?: number; // ms
  issuer?: string;
  audience?: string;
}

export function signTicket(input: { sub: string; agencyCode: string }, o: SignOptions): { ticket: string; claims: SsoClaims } {
  if (!input.sub || !input.agencyCode) throw new Error("sub and agencyCode are required");
  const ttl = Math.min(Math.max(Math.floor(o.ttlSec ?? SSO_DEFAULT_TTL_SEC), 1), SSO_MAX_TTL_SEC);
  const iat = Math.floor((o.now ?? Date.now()) / 1000);
  const claims: SsoClaims = {
    iss: o.issuer ?? SSO_ISSUER, aud: o.audience ?? SSO_AUDIENCE, sub: input.sub, agc: input.agencyCode,
    jti: randomBytes(16).toString("base64url"), iat, exp: iat + ttl,
  };
  const signingInput = `${b64(JSON.stringify({ alg: "ES256", typ: "JWT", kid: o.kid }))}.${b64(JSON.stringify(claims))}`;
  const signature = createSign("SHA256").update(signingInput).sign({ key: o.privateKeyPem, dsaEncoding: "ieee-p1363" });
  return { ticket: `${signingInput}.${b64(signature)}`, claims };
}

export type VerifyResult = { ok: true; claims: SsoClaims } | { ok: false; reason: string };

/** ตรวจตั๋ว (ใช้ในเทสต์และเป็นต้นแบบให้ Agency Care) — ไม่เชื่ออะไรจาก header ยกเว้น alg ที่ต้องเป็น ES256 พอดี */
export function verifyTicket(ticket: string, publicKeyPem: string, o: { now?: number; issuer?: string; audience?: string; skewSec?: number } = {}): VerifyResult {
  const parts = String(ticket ?? "").split(".");
  if (parts.length !== 3 || parts.some((p) => !p)) return { ok: false, reason: "malformed" };
  const [h, p, s] = parts;
  let header: { alg?: string; typ?: string }; let claims: SsoClaims;
  try { header = JSON.parse(Buffer.from(h, "base64url").toString("utf8")); claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8")); }
  catch { return { ok: false, reason: "malformed" }; }
  if (header?.alg !== "ES256") return { ok: false, reason: "alg" }; // กัน alg=none และการสลับอัลกอริทึม
  try {
    const sig = Buffer.from(s, "base64url");
    if (sig.length !== 64) return { ok: false, reason: "signature" };
    const good = createVerify("SHA256").update(`${h}.${p}`).verify({ key: createPublicKey(publicKeyPem), dsaEncoding: "ieee-p1363" }, sig);
    if (!good) return { ok: false, reason: "signature" };
  } catch { return { ok: false, reason: "signature" }; }
  const now = Math.floor((o.now ?? Date.now()) / 1000);
  const skew = o.skewSec ?? 5;
  if (claims.iss !== (o.issuer ?? SSO_ISSUER)) return { ok: false, reason: "issuer" };
  if (claims.aud !== (o.audience ?? SSO_AUDIENCE)) return { ok: false, reason: "audience" };
  if (typeof claims.sub !== "string" || !claims.sub || typeof claims.agc !== "string" || !claims.agc || typeof claims.jti !== "string" || !claims.jti) return { ok: false, reason: "claims" };
  if (!Number.isFinite(claims.exp) || !Number.isFinite(claims.iat)) return { ok: false, reason: "claims" };
  if (claims.exp - claims.iat > SSO_MAX_TTL_SEC) return { ok: false, reason: "lifetime" };
  if (now > claims.exp + skew) return { ok: false, reason: "expired" };
  if (claims.iat > now + skew) return { ok: false, reason: "not-yet-valid" };
  return { ok: true, claims };
}

export interface SsoConfig { privateKeyPem: string; kid: string; targetUrl: string }

/** ตั้งค่าจากตัวแปรสภาพแวดล้อม — ไม่ครบ = null (ปิดอยู่) · \n ที่เป็นตัวอักษรถูกแปลงเป็นขึ้นบรรทัด เพราะ Secret Manager/env ใส่ PEM หลายบรรทัดลำบาก */
export function ssoConfig(env: NodeJS.ProcessEnv = process.env): SsoConfig | null {
  const key = String(env.SSO_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").trim();
  const target = String(env.AGENCY_CARE_SSO_URL ?? "").trim();
  if (!key || !target) return null;
  let u: URL;
  try { u = new URL(target); } catch { return null; }
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null; // ตั๋วไม่ส่งผ่านเส้นทางที่ไม่เข้ารหัส
  if (u.hash || u.username || u.password) return null;
  return { privateKeyPem: key, kid: String(env.SSO_KEY_ID ?? "").trim() || "booking-1", targetUrl: u.toString() };
}

/** ตั๋วอยู่ใน fragment (#) เพื่อไม่ถูกส่งไปกับ Referer หรือเข้า access log */
export const ssoRedirectUrl = (targetUrl: string, ticket: string) => `${targetUrl.replace(/#.*$/, "")}#ticket=${ticket}`;
