import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { localizeResponses } from "./lang";
import { READ_ONLY_MESSAGE } from "./readOnly";

let server: Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use(localizeResponses);
  app.get("/err", (_req, res) => res.status(403).json({ error: READ_ONLY_MESSAGE, code: "READ_ONLY_MODE" }));
  app.get("/ok", (_req, res) => res.json({ status: "success", data: { name: "ลบห้อง A1" } }));
  await new Promise<void>((resolve) => { server = app.listen(0, "127.0.0.1", () => resolve()); });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("localizeResponses (middleware)", () => {
  it("X-App-Lang: en → error เป็นอังกฤษ แต่ code/สถานะเดิม", async () => {
    const r = await fetch(`${base}/err`, { headers: { "X-App-Lang": "en" } });
    const j = await r.json();
    expect(r.status).toBe(403);
    expect(j.code).toBe("READ_ONLY_MODE");
    expect(j.error).toMatch(/Audit mode/);
  });

  it("ไม่ส่งหัว หรือ th → ข้อความไทยเดิม (สคริปต์/integration เดิมไม่กระทบ)", async () => {
    expect((await (await fetch(`${base}/err`)).json()).error).toBe(READ_ONLY_MESSAGE);
    expect((await (await fetch(`${base}/err`, { headers: { "X-App-Lang": "th" } })).json()).error).toBe(READ_ONLY_MESSAGE);
  });

  it("ข้อมูลใน data ไม่ถูกแปล แม้เลือก en", async () => {
    const j = await (await fetch(`${base}/ok`, { headers: { "X-App-Lang": "en" } })).json();
    expect(j.data.name).toBe("ลบห้อง A1");
  });
});
