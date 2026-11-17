import { describe, expect, it } from "vitest";
import { credentialQuestions, promptMissingCredentials } from "./promptCredentials.mjs";

const keys = (qs) => qs.map((q) => q.key);

describe("credentialQuestions", () => {
  it("ไม่มีอะไรเลย → ถามบัญชี Mango และ Booking ครบ รหัสผ่านเป็นช่องซ่อน", () => {
    const qs = credentialQuestions({});
    expect(keys(qs)).toEqual(["mangoUser", "mangoPass", "bookingUser", "bookingPassword"]);
    expect(qs.filter((q) => q.secret).map((q) => q.key)).toEqual(["mangoPass", "bookingPassword"]);
  });

  it("ค่าที่ให้มาแล้วไม่ถามซ้ำ", () => {
    expect(keys(credentialQuestions({ mangoUser: "svc", bookingUser: "admin" }))).toEqual(["mangoPass", "bookingPassword"]);
    expect(credentialQuestions({ mangoUser: "svc", mangoPass: "p", bookingUser: "admin", bookingPassword: "p" })).toEqual([]);
  });

  it("มีโทเค็น Booking แล้วไม่ถามบัญชี Booking", () => {
    expect(keys(credentialQuestions({ bookingToken: "a.b.c" }))).toEqual(["mangoUser", "mangoPass"]);
  });

  it("ช่องว่างล้วนถือว่ายังไม่ได้ให้", () => {
    expect(keys(credentialQuestions({ mangoUser: "  ", mangoPass: "p", bookingToken: "a.b.c" }))).toEqual(["mangoUser"]);
  });

  it("สคริปต์ที่ใช้ระบบเดียวถามเฉพาะระบบนั้น", () => {
    expect(keys(credentialQuestions({}, { booking: true }))).toEqual(["bookingUser", "bookingPassword"]);
    expect(keys(credentialQuestions({}, { mango: true }))).toEqual(["mangoUser", "mangoPass"]);
  });
});

describe("promptMissingCredentials", () => {
  const answers = { mangoUser: "svc-mango", mangoPass: " s3cret ", bookingUser: "admin", bookingPassword: "pw" };
  const ask = (asked) => async (q) => { asked.push(q.key); return answers[q.key]; };

  it("เติมเฉพาะช่องที่ขาด ตัดช่องว่างหัวท้าย และไม่แก้ของเดิม", async () => {
    const asked = [];
    const given = { mangoUser: "from-env", bookingToken: "" };
    const out = await promptMissingCredentials(given, { interactive: true, ask: ask(asked) });
    expect(asked).toEqual(["mangoPass", "bookingUser", "bookingPassword"]);
    expect(out).toEqual({ mangoUser: "from-env", mangoPass: "s3cret", bookingToken: "", bookingUser: "admin", bookingPassword: "pw" });
    expect(given).toEqual({ mangoUser: "from-env", bookingToken: "" });
  });

  it("ไม่ได้รันจากหน้าจอ (Cloud Run Job / CI) → ไม่ถาม ไม่ค้างรอ คืนค่าเดิม", async () => {
    const asked = [];
    const out = await promptMissingCredentials({ mangoUser: "svc" }, { interactive: false, ask: ask(asked) });
    expect(asked).toEqual([]);
    expect(out).toEqual({ mangoUser: "svc" });
  });

  it("ค่าตัวอย่างที่ค้างใน shell (export BOOKING_TOKEN='...') ถือว่ายังไม่ได้ให้ → ถามใหม่และล้างโทเค็นปลอมทิ้ง", async () => {
    const asked = [];
    const out = await promptMissingCredentials({ mangoUser: "...", mangoPass: "<password>", bookingToken: "..." }, { interactive: true, ask: ask(asked) });
    expect(asked).toEqual(["mangoUser", "mangoPass", "bookingUser", "bookingPassword"]);
    expect(out).toEqual({ mangoUser: "svc-mango", mangoPass: "s3cret", bookingToken: "", bookingUser: "admin", bookingPassword: "pw" });
  });

  it("ไม่ได้รันจากหน้าจอ → ค่าตัวอย่างคงไว้ตามเดิม ให้ตัวตรวจของสคริปต์ฟ้องเหมือนที่เคย", async () => {
    const out = await promptMissingCredentials({ bookingToken: "..." }, { interactive: false });
    expect(out).toEqual({ bookingToken: "..." });
  });

  it("ครบแล้วไม่ถามอะไรเลย", async () => {
    const asked = [];
    await promptMissingCredentials({ mangoUser: "u", mangoPass: "p", bookingToken: "a.b.c" }, { interactive: true, ask: ask(asked) });
    expect(asked).toEqual([]);
  });

  it("กด Enter ผ่านโดยไม่ตอบ → ได้ค่าว่าง ให้ตัวตรวจของสคริปต์รายงานว่าขาดอะไร", async () => {
    const out = await promptMissingCredentials({ bookingToken: "a.b.c" }, { interactive: true, ask: async () => undefined });
    expect(out).toMatchObject({ mangoUser: "", mangoPass: "" });
  });
});
