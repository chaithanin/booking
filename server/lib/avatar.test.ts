import { describe, expect, it } from "vitest";
import { AVATAR_MAX_BYTES, parseAvatar } from "./avatar";

const uri = (type: string, bytes: Buffer) => `data:image/${type};base64,${bytes.toString("base64")}`;
const pad = (head: number[], total = 64) => Buffer.concat([Buffer.from(head), Buffer.alloc(Math.max(0, total - head.length), 1)]);
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([1, 2, 3, 4]), Buffer.from("WEBP"), Buffer.alloc(32, 1)]);

describe("parseAvatar", () => {
  it("ลบรูป: null / undefined / ข้อความว่าง", () => {
    for (const v of [null, undefined, ""]) expect(parseAvatar(v)).toEqual({ ok: true, value: null });
  });

  it("รับ jpeg / png / webp ที่ไบต์แรกตรงชนิด", () => {
    for (const [t, b] of [["jpeg", JPEG], ["png", PNG], ["webp", WEBP]] as const) {
      const v = uri(t, b);
      expect(parseAvatar(v)).toEqual({ ok: true, value: v });
    }
  });

  it("ไม่รับ SVG / gif / ชนิดอื่น (SVG แทรกสคริปต์ได้)", () => {
    expect(parseAvatar(`data:image/svg+xml;base64,${Buffer.from("<svg onload=alert(1)/>").toString("base64")}`).ok).toBe(false);
    expect(parseAvatar(uri("gif", Buffer.from("GIF89a....."))).ok).toBe(false);
    expect(parseAvatar("data:text/html;base64,PGI+").ok).toBe(false);
  });

  it("ไม่รับ URL ภายนอก / ไม่ใช่ข้อความ / base64 เสีย", () => {
    expect(parseAvatar("https://example.com/me.jpg").ok).toBe(false);
    expect(parseAvatar(42).ok).toBe(false);
    expect(parseAvatar({ a: 1 }).ok).toBe(false);
    expect(parseAvatar("data:image/jpeg;base64,@@@").ok).toBe(false);
  });

  it("ไบต์แรกไม่ตรงกับชนิดที่อ้าง (ไฟล์อื่นปลอมเป็นรูป) → ปฏิเสธ", () => {
    expect(parseAvatar(uri("jpeg", PNG)).ok).toBe(false);
    expect(parseAvatar(uri("png", Buffer.from("<html><script>alert(1)</script></html>"))).ok).toBe(false);
    expect(parseAvatar(uri("webp", JPEG)).ok).toBe(false);
  });

  it("ใหญ่เกินกำหนด → ปฏิเสธ แต่พอดีขีดจำกัดยังรับ", () => {
    const big = Buffer.concat([JPEG.subarray(0, 4), Buffer.alloc(AVATAR_MAX_BYTES, 1)]);
    const r = parseAvatar(uri("jpeg", big));
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toMatch(/too large/);
    const edge = Buffer.concat([JPEG.subarray(0, 4), Buffer.alloc(AVATAR_MAX_BYTES - 4, 1)]);
    expect(parseAvatar(uri("jpeg", edge)).ok).toBe(true);
  });
});
