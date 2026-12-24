/**
 * รูปโปรไฟล์ผู้ใช้ — เก็บเป็น data URI ในคอลัมน์ User.avatar
 * หน้าเว็บย่อรูปเหลือประมาณ 256px (JPEG) ก่อนส่ง เซิร์ฟเวอร์ตรวจซ้ำเสมอ ไม่เชื่อ client:
 *  - ชนิดต้องเป็น jpeg / png / webp เท่านั้น (ไม่รับ SVG เพราะแทรกสคริปต์ได้)
 *  - ต้องเป็น base64 ที่ถูกต้อง และขนาดจริงไม่เกิน AVATAR_MAX_BYTES (body ของ /api จำกัดที่ 256kb)
 *  - ไบต์แรกต้องตรงกับชนิดที่อ้าง (กันส่งไฟล์อื่นมาปลอมเป็นรูป)
 */
export const AVATAR_MAX_BYTES = 100 * 1024;

const DATA_URI = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;

const hasMagic = (type: string, b: Buffer): boolean => {
  if (type === "jpeg") return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (type === "png") return b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return b.length > 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP";
};

export type AvatarResult = { ok: true; value: string | null } | { ok: false; error: string };

/** null / ว่าง = ลบรูป */
export function parseAvatar(raw: unknown): AvatarResult {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "avatar must be a data URI string or null" };
  const m = DATA_URI.exec(raw);
  if (!m) return { ok: false, error: "avatar must be a base64 data URI of a JPEG, PNG or WebP image" };
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > AVATAR_MAX_BYTES) return { ok: false, error: `Image is too large (max ${Math.round(AVATAR_MAX_BYTES / 1024)} KB after resizing)` };
  if (!hasMagic(m[1], bytes)) return { ok: false, error: "File content does not match the image type" };
  return { ok: true, value: raw };
}
