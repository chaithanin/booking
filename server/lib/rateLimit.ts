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

export const clientIp = (req: Request): string => (req.ip || req.socket?.remoteAddress || "unknown").replace(/^::ffff:/, "");

const envNum = (name: string, def: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : def;
};

/** ล็อกอินผิดต่อ IP: ค่าเริ่มต้น 20 ครั้ง / 15 นาที */
export const loginIpLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_IP", 20), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
/** ล็อกอินผิดต่อชื่อผู้ใช้ (กันเดารหัสบัญชีเดียวจากหลาย IP): ค่าเริ่มต้น 10 ครั้ง / 15 นาที */
export const loginUserLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_USER", 10), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
/** รหัสคิว / เปลี่ยนรหัสผ่านผิด ต่อ IP */
export const secretIpLimiter = new RateLimiter({ max: envNum("LOGIN_RATE_LIMIT_IP", 20), windowMs: envNum("LOGIN_RATE_WINDOW_MINUTES", 15) * 60_000 });
