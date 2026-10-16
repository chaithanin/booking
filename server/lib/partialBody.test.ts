import { describe, expect, it } from "vitest";
import { z } from "zod";
import { onlySent } from "./partialBody";

const body = z.object({
  name: z.string().trim().max(60).min(1),
  sqm: z.coerce.number().min(0).default(0),
  bathrooms: z.coerce.number().int().min(0).default(0),
  standardPrice: z.coerce.number().min(0).default(0),
  description: z.string().default(""),
});

describe("onlySent", () => {
  it("zod เติม default ให้ช่องที่ไม่ได้ส่ง แม้เรียก .partial() แล้ว — นี่คือที่มาของบัค", () => {
    const parsed = body.partial().parse({ standardPrice: 4200000 });
    expect(parsed.bathrooms).toBe(0);
    expect(parsed.sqm).toBe(0);
  });

  it("คืนเฉพาะช่องที่ส่งมาจริง", () => {
    const raw = { standardPrice: 4200000 };
    const got = onlySent(body.partial().parse(raw), raw);
    expect(got).toEqual({ standardPrice: 4200000 });
  });

  it("ส่งหลายช่องก็ได้ครบทุกช่องที่ส่ง", () => {
    const raw = { name: "A · TYPE 001", bathrooms: 1 };
    const got = onlySent(body.partial().parse(raw), raw);
    expect(got).toEqual({ name: "A · TYPE 001", bathrooms: 1 });
  });

  it("ส่งค่า 0 หรือสตริงว่างมาจริง ต้องถือว่าส่งมา ไม่ใช่ไม่ได้ส่ง", () => {
    const raw = { bathrooms: 0, description: "" };
    const got = onlySent(body.partial().parse(raw), raw);
    expect(got).toEqual({ bathrooms: 0, description: "" });
  });

  it("ช่องที่ zod ตัดทิ้ง (ไม่อยู่ใน schema) ไม่ถูกส่งต่อ", () => {
    const raw = { standardPrice: 1, อะไรก็ไม่รู้: "x" };
    const got = onlySent(body.partial().parse(raw), raw);
    expect(got).toEqual({ standardPrice: 1 });
  });

  it("body ว่างหรือไม่ใช่วัตถุ คืนวัตถุว่าง ไม่ใช่เขียนทุกช่องด้วยค่า default", () => {
    for (const raw of [{}, null, undefined, "x", 5]) {
      expect(onlySent(body.partial().parse({}), raw), String(raw)).toEqual({});
    }
  });
});
