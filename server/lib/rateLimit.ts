import type { NextFunction, Request, Response } from "express";

/**
 * Rate limiter แบบ in-memory (sliding window ต่อ key) — ไม่ต้องพึ่ง Redis
 * ใช้กับ endpoint ที่โดนเดารหัสได้ เช่น /api/auth/login, /api/queue/auth
 *
 * หมายเหตุ Cloud Run: ตัวนับแยกต่อ instance (สูงสุด 3 instance) จึงเป็นการชะลอการเดารหัส ไม่ใช่กำแพงเด็ดขาด
 * ถ้าต้องการนับรวมทุก instance ให้ย้ายไป Memorystore/Redis หรือ Cloud Armor
 */
export interface RateLimitOptions {
  /** จำนวนครั้งที่อนุญาตในช่วงเวลา */
  max: number;
  /** ความยาวหน้าต่างเวลา (มิลลิวินาที) */
  windowMs: number;
  /** ข้อความตอบเมื่อเกิน */
  message?: string;
}

interface Bucket {
  hits: number[]; // timestamp ของแต่ละครั้ง
}

export class RateLimiter {
  private buckets = new Map<string, Bucket>();
  private lastSweep = Date.now();

  constructor(private readonly opts: RateLimitOptions) {}

  private sweep(now: number) {
    // ล้าง key ที่หมดอายุทุก ๆ 1 หน้าต่างเวลา กันหน่วยความจำโต
    if (now - this.lastSweep < this.opts.windowMs) return;
    this.lastSweep = now;
    for (const [key, b] of this.buckets) {
      b.hits = b.hits.filter((t) => now - t < this.opts.windowMs);
      if (b.hits.length === 0) this.buckets.delete(key);
    }
  }

  /** จำนวนครั้งที่ยังนับอยู่ในหน้าต่างเวลา */
  count(key: string, now = Date.now()): number {
    const b = this.buckets.get(key);
    if (!b) return 0;
    b.hits = b.hits.filter((t) => now - t < this.opts.windowMs);
    return b.hits.length;
  }

  /** เกินโควตาแล้วหรือยัง + ต้องรออีกกี่วินาที */
  check(key: string, now = Date.now()): { limited: boolean; retryAfterSec: number; remaining: number } {
    this.sweep(now);
    const n = this.count(key, now);
    if (n < this.opts.max) return { limited: false, retryAfterSec: 0, remaining: this.opts.max - n };
    const oldest = this.buckets.get(key)!.hits[0];
    return { limited: true, retryAfterSec: Math.max(1, Math.ceil((this.opts.windowMs - (now - oldest)) / 1000)), remaining: 0 };
  }

  /** บันทึก 1 ครั้ง (เรียกเมื่อพยายามล้มเหลว) */
  hit(key: string, now = Date.now()) {
    const b = this.buckets.get(key) ?? { hits: [] };
    b.hits.push(now);
    this.buckets.set(key, b);
  }

  /** ล้างตัวนับของ key (เรียกเมื่อสำเร็จ) */
  reset(key: string) {
    this.buckets.delete(key);
  }

  /** Express middleware: ปฏิเสธ 429 เมื่อ key เกินโควตา (ไม่นับเอง — ให้ route เรียก hit()/reset() ตามผลลัพธ์) */
  guard(keyOf: (req: Request) => string) {
    return (req: Request, res: Response, next: NextFunction) => {
      const r = this.check(keyOf(req));
      if (!r.limited) return next();
      res.setHeader("Retry-After", String(r.retryAfterSec));
      return res.status(429).json({ error: this.opts.message ?? `Too many attempts. Try again in ${Math.ceil(r.retryAfterSec / 60)} minute(s).`, retryAfterSec: r.retryAfterSec });
    };
  }
}

const strip = (ip: string) => ip.trim().replace(/^::ffff:/, "");

/** รายการใน X-Forwarded-For ตามลำดับที่ส่งมา (ซ้ายสุด = ค่าที่ผู้เรียกใส่มาเอง) */
export const forwardedChain = (req: Request): string[] =>
  String(req.headers["x-forwarded-for"] ?? "").split(",").map(strip).filter(Boolean);

/**
 * IP ของผู้เรียกที่ใช้เป็นกุญแจของ rate limit และ audit log
 *
 * ปัญหา: app.set("trust proxy", true) ทำให้ Express เอา **รายการซ้ายสุด** ของ X-Forwarded-For
 * มาเป็น req.ip ซึ่งผู้เรียกใส่เองได้ สุ่ม header ใหม่ทุกครั้งก็ได้โควตา rate limit ใหม่ทุกครั้ง
 *
 * ตั้ง TRUST_PROXY_HOPS=<n> เพื่อใช้รายการลำดับที่ n นับจากขวาแทน (ขวาสุดคือค่าที่ proxy
 * ใกล้เซิร์ฟเวอร์ที่สุดเติมเข้ามา ซึ่งผู้เรียกปลอมไม่ได้) ค่าที่ถูกต้องขึ้นกับว่ามี load balancer
 * คั่นอยู่กี่ชั้น — ดูได้จาก GET /api/admin/diagnostics/client-ip บนระบบจริง
 * ไม่ตั้งค่า = ใช้ req.ip เหมือนเดิม เพื่อไม่ให้พฤติกรรมเปลี่ยนโดยไม่ได้วัดก่อน
 */
export const clientIp = (req: Request): string => {
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  if (Number.isInteger(hops) && hops > 0) {
    const chain = forwardedChain(req);
    const pick = chain[chain.length - hops];
    if (pick) return pick;
  }
  return strip(req.ip || req.socket?.remoteAddress || "unknown");
};

const envNum = (name: string, def: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : def;
};

/** ล็อกอินผิดต่อ IP: ค่าเริ่มต้น 20 ครั้ง / 15 นาที */
export const loginIpLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_IP", 20), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
/** ล็อกอินผิดต่อชื่อผู้ใช้ (กันเดารหัสบัญชีเดียวจากหลาย IP): ค่าเริ่มต้น 10 ครั้ง / 15 นาที */
export const loginUserLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_USER", 10), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
/**
 * คำขอแบบอ่านจากคนที่ยังไม่ล็อกอิน ต่อ IP — ค่าเริ่มต้น 120 ครั้ง / นาที
 * /api/rooms ดึงห้องทั้งตาราง คืนสถานะที่ค้าง และคำนวณ ETag ทุกครั้ง จึงแพงพอที่จะถูกใช้ถล่มได้
 */
export const publicApiLimiter = new RateLimiter({ max: envNum("PUBLIC_RATE_LIMIT", 120), windowMs: 60_000, message: "Too many requests" });

/** รหัสคิว / เปลี่ยนรหัสผ่านผิด ต่อ IP */
export const secretIpLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_IP", 20), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
