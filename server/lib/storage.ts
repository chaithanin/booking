import { createHash } from "node:crypto";

/**
 * เก็บรูปรายละเอียดห้องใน Cloud Storage แทนการฝัง base64 ในฐานข้อมูล
 * - ตั้ง env GCS_BUCKET=<ชื่อ bucket> (service account ของ Cloud Run ต้องมี roles/storage.objectAdmin บน bucket
 *   และ bucket เปิดอ่านสาธารณะ allUsers:objectViewer เพราะหน้าเว็บโหลดรูปตรงจาก storage.googleapis.com)
 * - ไม่ตั้ง = เก็บ base64 ใน DB เหมือนเดิม (โหมด dev / ยังไม่มี bucket)
 * โหลด @google-cloud/storage แบบ lazy เพื่อไม่ให้เซิร์ฟเวอร์ต้องมี credential ตอนที่ไม่ได้ใช้
 */
const DATA_URI = /^data:(image\/[a-z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i;
/**
 * ชนิดไฟล์ที่รับได้ — ไม่รับ image/svg+xml
 * bucket เปิดอ่านสาธารณะ และ SVG รันสคริปต์ได้ คนที่มีสิทธิ์อัปโหลดรูปจึงจะโฮสต์
 * เนื้อหาที่ทำงานได้บนโดเมนของ Google ซึ่งเอาไปใช้หลอกลวงต่อได้
 */
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/avif": "avif", "application/pdf": "pdf" };
/** ชนิดไฟล์ที่รับอัปโหลดเป็นโลโก้/แปลน */
export const ASSET_MIMES = new Set(Object.keys(EXT));
export const MAX_ASSET_BYTES = 15 * 1024 * 1024;

/** ตรวจ data URI ของไฟล์แนบ (โลโก้ / แปลน): คืน mime + จำนวนไบต์ หรือ null ถ้ารูปแบบ/ชนิด/ขนาดไม่ผ่าน */
export function inspectDataUri(s: string): { mime: string; bytes: number } | null {
  const m = DATA_URI.exec(s);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  if (!ASSET_MIMES.has(mime)) return null;
  const b64 = m[2].replace(/\s+/g, "");
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);
  if (bytes > MAX_ASSET_BYTES) return null;
  return { mime, bytes };
}

export const storageBucketName = () => (process.env.GCS_BUCKET || "").trim();
export const storageEnabled = () => storageBucketName() !== "";

export function isDataUri(s: string): boolean {
  return DATA_URI.test(s);
}

/** ชื่อไฟล์ใน bucket: <prefix>/<key>/<sha1>.<ext> — เนื้อหาเดิมได้ชื่อเดิม (idempotent) */
export function objectPathFor(key: string, mime: string, bytes: Buffer, prefix = "room-details"): string {
  const safeKey = key.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 120); // ตัดจุด/สแลชออก กัน path traversal
  const safePrefix = prefix.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 40);
  const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 20);
  return `${safePrefix}/${safeKey}/${hash}.${EXT[mime.toLowerCase()] ?? "bin"}`;
}

export const publicUrl = (bucket: string, objectPath: string) => `https://storage.googleapis.com/${bucket}/${objectPath.split("/").map(encodeURIComponent).join("/")}`;

type BucketLike = { file(path: string): { save(data: Buffer, opts: Record<string, unknown>): Promise<unknown>; exists(): Promise<[boolean]> } };
let bucketPromise: Promise<BucketLike> | null = null;
async function bucket(): Promise<BucketLike> {
  if (!bucketPromise) {
    bucketPromise = import("@google-cloud/storage").then(({ Storage }) => new Storage().bucket(storageBucketName()) as unknown as BucketLike);
  }
  return bucketPromise;
}

/**
 * แปลงรายการรูป: data URI → อัปโหลดแล้วคืน URL สาธารณะ, URL เดิมคงไว้
 * ถ้าไม่ได้เปิด GCS คืนรายการเดิม
 */
export async function persistImages(key: string, images: string[], prefix = "room-details"): Promise<{ images: string[]; uploaded: number }> {
  if (!storageEnabled()) return { images, uploaded: 0 };
  const name = storageBucketName();
  const b = await bucket();
  let uploaded = 0;
  const out: string[] = [];
  for (const img of images) {
    const m = img.match(DATA_URI);
    if (!m) { out.push(img); continue; }
    const mime = m[1].toLowerCase();
    const bytes = Buffer.from(m[2].replace(/\s+/g, ""), "base64");
    const path = objectPathFor(key, mime, bytes, prefix);
    const file = b.file(path);
    const [exists] = await file.exists();
    if (!exists) {
      await file.save(bytes, { contentType: mime, resumable: false, metadata: { cacheControl: "public, max-age=31536000, immutable" } });
      uploaded++;
    }
    out.push(publicUrl(name, path));
  }
  return { images: out, uploaded };
}

/**
 * เก็บไฟล์แนบของโครงการ (โลโก้ / แปลนชั้น / แปลนโครงการ): data URI → URL สาธารณะเมื่อเปิด GCS, ไม่เปิด = เก็บ data URI ไว้ใน DB
 * URL เดิม (http/https) คืนค่าเดิม; ค่าว่างคืนค่าว่าง
 */
export async function persistAsset(prefix: string, key: string, value: string): Promise<string> {
  const v = String(value ?? "").trim();
  if (!v || !isDataUri(v)) return v;
  try {
    return (await persistImages(key, [v], prefix)).images[0] ?? v;
  } catch (e) {
    console.error(`[storage] upload failed for ${prefix}/${key}, keeping inline:`, (e as Error).message);
    return v;
  }
}
