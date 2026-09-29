import { afterEach, describe, expect, it } from "vitest";
import { RateLimiter, clientIp, forwardedChain } from "./rateLimit";

describe("RateLimiter", () => {
  it("allows up to max failures then blocks with a retry-after", () => {
    const rl = new RateLimiter({ max: 3, windowMs: 60_000 });
    const t0 = 1_000_000;
    expect(rl.check("ip", t0).limited).toBe(false);
    rl.hit("ip", t0);
    rl.hit("ip", t0 + 1000);
    expect(rl.check("ip", t0 + 2000)).toMatchObject({ limited: false, remaining: 1 });
    rl.hit("ip", t0 + 2000);
    const blocked = rl.check("ip", t0 + 3000);
    expect(blocked.limited).toBe(true);
    expect(blocked.retryAfterSec).toBe(57); // หน้าต่าง 60 วิ นับจากครั้งแรก
  });

  it("forgets hits once the window has passed (sliding window)", () => {
    const rl = new RateLimiter({ max: 2, windowMs: 10_000 });
    rl.hit("k", 0);
    rl.hit("k", 5_000);
    expect(rl.check("k", 6_000).limited).toBe(true);
    expect(rl.check("k", 10_001).limited).toBe(false); // ครั้งแรกหลุดหน้าต่างแล้ว
    expect(rl.count("k", 10_001)).toBe(1);
  });

  it("reset clears the counter and keys are independent", () => {
    const rl = new RateLimiter({ max: 1, windowMs: 10_000 });
    rl.hit("a", 0);
    expect(rl.check("a", 1).limited).toBe(true);
    expect(rl.check("b", 1).limited).toBe(false);
    rl.reset("a");
    expect(rl.check("a", 2).limited).toBe(false);
  });

  it("guard middleware answers 429 with Retry-After when limited", () => {
    const rl = new RateLimiter({ max: 1, windowMs: 10_000, message: "slow down" });
    rl.hit("1.2.3.4");
    const headers: Record<string, string> = {};
    let status = 0;
    let body: unknown = null;
    let nextCalled = false;
    const res = { setHeader: (k: string, v: string) => { headers[k] = v; }, status: (s: number) => { status = s; return res; }, json: (b: unknown) => { body = b; return res; } };
    rl.guard(() => "1.2.3.4")({} as never, res as never, () => { nextCalled = true; });
    expect(nextCalled).toBe(false);
    expect(status).toBe(429);
    expect(headers["Retry-After"]).toMatch(/^\d+$/);
    expect(body).toMatchObject({ error: "slow down" });
  });
});

describe("clientIp / forwardedChain", () => {
  const req = (xff?: string, ip = "10.0.0.9") => ({ headers: xff === undefined ? {} : { "x-forwarded-for": xff }, ip, socket: { remoteAddress: ip } }) as unknown as Parameters<typeof clientIp>[0];

  afterEach(() => { delete process.env.TRUST_PROXY_HOPS; });

  it("อ่านรายการใน X-Forwarded-For ตามลำดับที่ส่งมา", () => {
    expect(forwardedChain(req("1.1.1.1, 2.2.2.2 , 3.3.3.3"))).toEqual(["1.1.1.1", "2.2.2.2", "3.3.3.3"]);
    expect(forwardedChain(req(""))).toEqual([]);
    expect(forwardedChain(req(undefined))).toEqual([]);
  });

  it("ไม่ตั้ง TRUST_PROXY_HOPS = ใช้ req.ip เหมือนเดิม (ไม่เปลี่ยนพฤติกรรม)", () => {
    expect(clientIp(req("1.1.1.1, 2.2.2.2", "9.9.9.9"))).toBe("9.9.9.9");
  });

  it("ตั้งแล้วนับจากขวา — ค่าที่ผู้เรียกใส่มาเองทางซ้ายจึงปลอมไม่ได้", () => {
    process.env.TRUST_PROXY_HOPS = "1";
    expect(clientIp(req("1.1.1.1, 2.2.2.2, 3.3.3.3"))).toBe("3.3.3.3");
    process.env.TRUST_PROXY_HOPS = "2";
    expect(clientIp(req("1.1.1.1, 2.2.2.2, 3.3.3.3"))).toBe("2.2.2.2");
  });

  it("ถ้า header สั้นกว่าที่ตั้งไว้ ถอยไปใช้ req.ip", () => {
    process.env.TRUST_PROXY_HOPS = "5";
    expect(clientIp(req("1.1.1.1", "9.9.9.9"))).toBe("9.9.9.9");
  });

  it("ตัด prefix ::ffff: ของ IPv4-mapped ออก", () => {
    expect(clientIp(req(undefined, "::ffff:203.0.113.7"))).toBe("203.0.113.7");
  });
});
