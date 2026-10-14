/**
 * ตัวช่วยไฟล์รูป/แปลนฝั่ง client
 * - อ่านไฟล์เป็น data URI, ย่อเป็น thumbnail (PNG/JPG/WebP/SVG ผ่าน canvas)
 * - PDF: เรนเดอร์หน้าแรกเป็น PNG ด้วย pdf.js (โหลดแบบ lazy เฉพาะเมื่อใช้)
 */

/**
 * ชนิดไฟล์ที่อัปโหลดได้ — **ต้องตรงกับ ASSET_MIMES ของเซิร์ฟเวอร์** (server/lib/storage.ts)
 * มีเทสคุมไว้ที่ src/lib/image.test.ts ว่าทุกชนิดที่หน้าเว็บเปิดให้เลือก เซิร์ฟเวอร์รับจริง
 *
 * **ไม่มี SVG** — เซิร์ฟเวอร์ปฏิเสธ image/svg+xml ทุกเส้นทางโดยตั้งใจ เพราะ bucket เปิดอ่านสาธารณะ
 * และ SVG รันสคริปต์ได้ คนที่มีสิทธิ์อัปโหลดรูปจะโฮสต์เนื้อหาที่ทำงานได้บนโดเมนของ Google
 * ก่อนหน้านี้หน้าเว็บเปิดให้เลือก SVG ทั้งที่อัปแล้วเซิร์ฟเวอร์ตีกลับ 400 ทุกครั้ง
 * และข้อความ error ยังบอกว่า SVG ใช้ได้ ทำให้หาสาเหตุไม่เจอว่าทำไมรูปไม่ขึ้น
 */
export const LOGO_MIMES = ['image/png', 'image/jpeg', 'image/webp'];
export const PLAN_MIMES = [...LOGO_MIMES, 'application/pdf'];

/** ใส่ใน accept ของ <input type="file"> ได้ตรงๆ */
export const LOGO_ACCEPT = LOGO_MIMES.join(',');
export const PLAN_ACCEPT = PLAN_MIMES.join(',');

export const readAsDataUrl = (file: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('read failed'));
    r.readAsDataURL(file);
  });

export const loadImage = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Cannot decode image'));
    img.src = src;
  });

/** ย่อรูปให้ด้านยาวสุดไม่เกิน max px → PNG (โปร่งใสได้) หรือ JPEG เมื่อรูปต้นฉบับเป็น JPEG */
export async function makeThumbnail(dataUrl: string, max = 256, mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png'): Promise<string> {
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || img.width || max;
  const h = img.naturalHeight || img.height || max;
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(mime, 0.86);
}

/** ขนาดของรูปจาก data URI/URL */
export async function imageSize(src: string): Promise<{ width: number; height: number }> {
  const img = await loadImage(src);
  return { width: img.naturalWidth || img.width, height: img.naturalHeight || img.height };
}

/** เรนเดอร์หน้าแรกของ PDF เป็น PNG (กว้างประมาณ targetWidth px) */
export async function pdfFirstPageToPng(file: Blob, targetWidth = 2400): Promise<{ dataUrl: string; width: number; height: number }> {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.max(1, Math.min(4, targetWidth / base.width)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  await page.render({ canvasContext: ctx, viewport, canvas } as unknown as Parameters<typeof page.render>[0]).promise;
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

/** ไฟล์แปลน (รูปหรือ PDF) → รูปที่ใช้แสดง + ไฟล์ต้นฉบับ (เมื่อเป็น PDF) + ขนาด */
export async function preparePlanFile(file: File): Promise<{ file: string; source?: string; width: number; height: number; mime: string }> {
  if (file.type === 'application/pdf') {
    const png = await pdfFirstPageToPng(file);
    return { file: png.dataUrl, source: await readAsDataUrl(file), width: png.width, height: png.height, mime: 'image/png' };
  }
  if (!PLAN_MIMES.includes(file.type)) throw new Error('Use PNG, JPG, WebP or PDF');
  const dataUrl = await readAsDataUrl(file);
  const size = await imageSize(dataUrl).catch(() => ({ width: 0, height: 0 }));
  return { file: dataUrl, ...size, mime: file.type };
}

export const formatBytes = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);
