/**
 * รูปโปรไฟล์ฝั่งหน้าเว็บ: ย่อ/ครอปรูปเป็นสี่เหลี่ยมจัตุรัสแล้วแปลงเป็น data URI (JPEG)
 * ก่อนส่งให้เซิร์ฟเวอร์ — เซิร์ฟเวอร์ตรวจชนิดและขนาดซ้ำอีกชั้น (server/lib/avatar.ts)
 * ส่วนที่คำนวณล้วน ๆ แยกไว้ทดสอบได้ ส่วนที่ใช้ canvas อยู่ท้ายไฟล์
 */

/** ขนาดด้านของรูปที่บันทึก (px) — พอสำหรับแสดงสูงสุด ~96px บนจอ retina */
export const AVATAR_SIZE = 256;
/** เพดานก่อนส่ง (ไบต์จริง) — ต่ำกว่าที่เซิร์ฟเวอร์รับ (100KB) เผื่อไว้ */
export const AVATAR_TARGET_BYTES = 60 * 1024;
/** ไฟล์ต้นฉบับที่รับ — ใหญ่กว่านี้ไม่เปิดอ่าน (กันเบราว์เซอร์ค้าง) */
export const AVATAR_MAX_SOURCE_BYTES = 15 * 1024 * 1024;

/** ครอปกึ่งกลางเป็นสี่เหลี่ยมจัตุรัส: คืนมุมซ้ายบนและความยาวด้านในรูปต้นฉบับ */
export function cropSquare(width: number, height: number): { sx: number; sy: number; side: number } {
  const side = Math.max(1, Math.min(width, height));
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
}

/** ขนาดไบต์จริงของ data URI (base64) */
export function dataUriBytes(uri: string): number {
  const i = uri.indexOf(',');
  const b64 = i >= 0 ? uri.slice(i + 1) : uri;
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - pad);
}

/** อักษรย่อสำหรับวงกลมเมื่อไม่มีรูป: "Somchai Kaew" → "SK", "ploy" → "P", ชื่อไทยใช้ตัวอักษรแรกของคำแรก/คำสุดท้าย */
export function initialsOf(name: string): string {
  const words = String(name ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = [...words[0]][0] ?? '';
  const last = words.length > 1 ? [...words[words.length - 1]][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** สีพื้นวงกลมอักษรย่อ — คงที่ต่อ id เดิมเสมอ (ไม่สุ่ม) */
export function avatarHue(id: string): number {
  let h = 0;
  for (const ch of String(id ?? '')) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h % 360;
}

export class AvatarError extends Error {}

const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new AvatarError('Cannot read this image')); };
    img.src = url;
  });

/** ไฟล์รูป → data URI JPEG สี่เหลี่ยมจัตุรัส AVATAR_SIZE px (พื้นโปร่งใสถมขาว) ลดคุณภาพ/ขนาดจนไม่เกิน AVATAR_TARGET_BYTES */
export async function fileToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new AvatarError('Please choose an image file');
  if (file.size > AVATAR_MAX_SOURCE_BYTES) throw new AvatarError('This image is too large (max 15 MB)');
  const img = await loadImage(file);
  const { sx, sy, side } = cropSquare(img.naturalWidth || img.width, img.naturalHeight || img.height);
  for (const size of [AVATAR_SIZE, 192, 128]) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new AvatarError('This browser cannot process images');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    for (const q of [0.85, 0.7, 0.55]) {
      const uri = canvas.toDataURL('image/jpeg', q);
      if (dataUriBytes(uri) <= AVATAR_TARGET_BYTES) return uri;
    }
  }
  throw new AvatarError('Cannot shrink this image enough — please choose a smaller one');
}
