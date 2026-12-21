import { formatPlanPrice, planTypeLabel, type FloorReport, type PlanGroup, type UnitRow } from './model';

/**
 * วาดป้ายราคาลงบนผังชั้น — ตัวเดียวกันใช้ทั้งหน้าจอ พิมพ์ Word และ PDF
 * ตำแหน่งและขนาดทุกอย่างอยู่ในหน่วยของผัง (plans.json) แล้วแปลงเป็นพิกเซลของ canvas ตอนวาด
 */

const INK = '#191919';
const BROWN = '#7D6834';
const TEAL = '#116E7A';
const GREY = '#969696';
const SOLD_BG = '#EEEEEE';
const SOLD_RED = '#B3261E';
const FONT = 'PriceReportInter';

let fontsReady: Promise<void> | null = null;

/** โหลดฟอนต์ Inter ของรายงาน (ครั้งเดียว) — ถ้าโหลดไม่ได้ก็วาดด้วยฟอนต์ระบบต่อ */
export function loadReportFonts(): Promise<void> {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
    const faces = [
      new FontFace(FONT, 'url(/price-report/Inter-SemiBold.woff2)', { weight: '600' }),
      new FontFace(FONT, 'url(/price-report/Inter-Bold.woff2)', { weight: '700' }),
    ];
    await Promise.all(
      faces.map(async (f) => {
        try {
          document.fonts.add(await f.load());
        } catch {
          /* ใช้ฟอนต์สำรอง */
        }
      }),
    );
  })();
  return fontsReady;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  if (!imageCache.has(src)) {
    imageCache.set(
      src,
      new Promise((resolve, reject) => {
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = () => {
          imageCache.delete(src);
          reject(new Error(`โหลดผังไม่สำเร็จ: ${src}`));
        };
        img.src = src;
      }),
    );
  }
  return imageCache.get(src)!;
}

/** แปลงหน่วยผัง → พิกเซลของ canvas กว้าง `width` */
function transform(plan: PlanGroup, width: number) {
  const [cx0, cy0, cx1] = plan.crop;
  const k = width / (cx1 - cx0);
  return {
    x: (u: number) => (u * plan.S - cx0) * k,
    y: (u: number) => (u * plan.S - cy0) * k,
    /** ขนาดในหน่วยผัง → พิกเซล */
    s: (u: number) => u * plan.S * k,
    /** พิกเซลของรูปต้นฉบับ → พิกเซล */
    p: (px: number) => px * k,
  };
}

function drawTag(ctx: CanvasRenderingContext2D, plan: PlanGroup, t: ReturnType<typeof transform>, row: UnitRow) {
  const tag = plan.tags[row.suffix];
  if (!tag) return;
  const [x0, y0, x1, y1] = tag.b;
  const h = y1 - y0;
  const font = (weight: number, size: number) => `${weight} ${t.s(size)}px ${FONT}, Inter, Arial, sans-serif`;
  const text = (s: string, x: number, y: number, f: string, color: string, align: CanvasTextAlign) => {
    ctx.font = f;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(s, t.x(x), t.y(y));
  };
  const rect = (ax: number, ay: number, bx: number, by: number, color: string, inset = [0, 0, 0, 0]) => {
    ctx.fillStyle = color;
    const X0 = t.x(ax) + t.p(inset[0]);
    const Y0 = t.y(ay) + t.p(inset[1]);
    ctx.fillRect(X0, Y0, t.x(bx) - t.p(inset[2]) - X0, t.y(by) - t.p(inset[3]) - Y0);
  };
  const sold = (ax: number, ay: number, bx: number, by: number) => {
    rect(ax, ay, bx, by, SOLD_BG, [4, 1, 4, 4]);
    text('SOLD', (ax + bx) / 2, (ay + by) / 2, font(700, 22), SOLD_RED, 'center');
  };
  const valueFont = font(700, x1 - x0 < 145 ? 19.3 : 20.5);
  const price = (ax: number, bx: number, yc: number, label: string, v: number | null, color: string) => {
    text(label, ax, yc, font(600, 13.5), color, 'left');
    text(formatPlanPrice(v), bx, yc, valueFont, v === null ? GREY : color, 'right');
  };

  // กรอบขาวเส้นดำ
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(t.x(x0), t.y(y0), t.x(x1) - t.x(x0), t.y(y1) - t.y(y0));
  ctx.strokeStyle = INK;
  ctx.lineWidth = t.p(4);
  ctx.strokeRect(t.x(x0) + t.p(2), t.y(y0) + t.p(2), t.x(x1) - t.x(x0) - t.p(4), t.y(y1) - t.y(y0) - t.p(4));

  const typeLabel = planTypeLabel(row);
  if (x1 - x0 < 200) {
    // ป้ายแนวตั้ง: เลขห้อง / แถบประเภท / TQ / FQ
    const k = h / 112;
    const c = (x0 + x1) / 2;
    text(row.code, c, y0 + 16 * k, font(700, 25), INK, 'center');
    rect(x0, y0 + 31 * k, x1, y0 + 55 * k, BROWN, [4, 0, 4, 0]);
    text(typeLabel, c, y0 + 43 * k, font(600, 17), '#FFFFFF', 'center');
    if (row.sold) sold(x0, y0 + 55 * k, x1, y1);
    else {
      price(x0 + 8, x1 - 8, y0 + 70 * k, 'TQ', row.tq, TEAL);
      price(x0 + 8, x1 - 8, y0 + 96 * k, 'FQ', row.fq, BROWN);
    }
  } else {
    // ป้ายแนวนอน: ซ้ายเลขห้อง + แถบประเภท / ขวาราคา
    const m = x0 + (tag.m ?? 99);
    text(row.code, (x0 + m) / 2, y0 + h * 0.29, font(700, 25), INK, 'center');
    rect(x0, y0 + h * 0.57, m, y1, BROWN, [4, 0, 0, 4]);
    text(typeLabel, (x0 + m) / 2, y0 + h * 0.78, font(600, tag.tf ?? 13), '#FFFFFF', 'center');
    if (row.sold) sold(m, y0, x1, y1);
    else {
      price(m + 5, x1 - 8, y0 + h * 0.3, 'TQ', row.tq, TEAL);
      price(m + 5, x1 - 8, y0 + h * 0.72, 'FQ', row.fq, BROWN);
    }
  }
}

/** ผังของโครงการที่ไม่มีป้ายราคาทับ — วาดรูปตามสัดส่วนเดิม ไม่มีรูป (โหลดไม่ได้) = ไม่มีผังในหน้านี้ */
async function renderPlainPlan(src: string, width: number): Promise<HTMLCanvasElement | null> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(src);
  } catch {
    return null;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round((width * img.naturalHeight) / img.naturalWidth);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * วาดผังของชั้นนี้พร้อมป้ายราคาทุกห้อง — คืน null เมื่อชั้นนี้ไม่มีผัง
 * width = ความกว้างของ canvas ที่ต้องการ (สูงตามสัดส่วนของรูป)
 */
export async function renderFloorPlan(floor: FloorReport, width: number): Promise<HTMLCanvasElement | null> {
  const plan = floor.plan;
  if (!plan) return floor.planImage ? renderPlainPlan(floor.planImage, width) : null;
  await loadReportFonts();
  const img = await loadImage(plan.image);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width);
  canvas.height = Math.round((width * plan.height) / plan.width);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const t = transform(plan, canvas.width);
  for (const row of floor.rows) if (row.kind === 'unit' && row.onPlan) drawTag(ctx, plan, t, row);
  return canvas;
}

/** canvas → JPEG bytes สำหรับฝังในไฟล์ */
export async function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.82): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('แปลงผังเป็นรูปไม่สำเร็จ');
  return new Uint8Array(await blob.arrayBuffer());
}
