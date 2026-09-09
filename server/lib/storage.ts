import { createHash } from "node:crypto";

/**
 * เก็บรูปรายละเอียดห้องใน Cloud Storage แทนการฝัง base64 ในฐานข้อมูล
 * - ตั้ง env GCS_BUCKET=<ชื่อ bucket> (service account ของ Cloud Run ต้องมี roles/storage.objectAdmin บน bucket
 *   และ bucket เปิดอ่านสาธารณะ allUsers:objectViewer เพราะหน้าเว็บโหลดรูปตรงจาก storage.googleapis.com)
 * - ไม่ตั้ง = เก็บ base64 ใน DB เหมือนเดิม (โหมด dev / ยังไม่มี bucket)
 * โหลด @google-cloud/storage แบบ lazy เพื่อไม่ให้เซิร์ฟเวอร์ต้องมี credential ตอนที่ไม่ได้ใช้
 */
const DATA_URI = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/avif": "avif" };

export const storageBucketName = () => (process.env.GCS_BUCKET || "").trim();
export const storageEnabled = () => storageBucketName() !== "";

export function isDataUri(s: string): boolean {
  return DATA_URI.test(s);
}

/** ชื่อไฟล์ใน bucket: room-details/<key>/<sha1>.<ext> — เนื้อหาเดิมได้ชื่อเดิม (idempotent) */
export function objectPathFor(key: string, mime: string, bytes: Buffer): string {
  const safeKey = key.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 120); // ตัดจุด/สแลชออก กัน path traversal
  const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 20);
  return `room-details/${safeKey}/${hash}.${EXT[mime.toLowerCase()] ?? "bin"}`;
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
export async function persistImages(key: string, images: string[]): Promise<{ images: string[]; uploaded: number }> {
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
    const path = objectPathFor(key, mime, bytes);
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
