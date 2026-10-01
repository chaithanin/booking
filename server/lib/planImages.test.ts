import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED_DIRS, readPlanImages, staticRoot } from "./planImages";

const makeTree = (files: string[], base = "public") => {
  const root = mkdtempSync(path.join(tmpdir(), "plan-images-"));
  for (const f of files) {
    const full = path.join(root, base, f);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, "x");
  }
  return root;
};

describe("รายการรูปแปลนสำหรับเลือกรูป Room Type", () => {
  it("อ่านไฟล์รูปในโฟลเดอร์ที่อนุญาต และคืน URL ที่หน้าเว็บใช้ได้ตรง ๆ", () => {
    const root = makeTree(["T/TA001.jpg", "T/TA002.jpg", "HARMONIA/OneBedroom.jpg"]);
    const groups = readPlanImages(root);
    expect(groups.find((g) => g.group === "T")?.images).toEqual(["/T/TA001.jpg", "/T/TA002.jpg"]);
    expect(groups.find((g) => g.group === "HARMONIA")?.images).toEqual(["/HARMONIA/OneBedroom.jpg"]);
  });

  it("ลงลึกโฟลเดอร์ย่อยได้ 1 ชั้น และแยกเป็นกลุ่มของตัวเอง", () => {
    const root = makeTree(["T/TA001.jpg", "T/BUL-D/DF2.jpg"]);
    const groups = readPlanImages(root);
    expect(groups.find((g) => g.group === "T")?.images).toEqual(["/T/TA001.jpg"]);
    expect(groups.find((g) => g.group === "T/BUL-D")?.images).toEqual(["/T/BUL-D/DF2.jpg"]);
  });

  it("ไม่ลงลึกเกิน 1 ชั้นย่อย", () => {
    const root = makeTree(["T/a/b/deep.jpg"]);
    expect(readPlanImages(root)).toEqual([]);
  });

  it("เอาเฉพาะไฟล์รูป ข้ามไฟล์ชนิดอื่น", () => {
    const root = makeTree(["T/TA001.jpg", "T/TD05.png", "T/pic.webp", "T/notes.txt", "T/plan.pdf", "T/icon.svg"]);
    const images = readPlanImages(root).find((g) => g.group === "T")?.images ?? [];
    // เรียงด้วย localeCompare จึงไม่สนตัวพิมพ์ใหญ่เล็ก ("pic" มาก่อน "TA001")
    expect(images).toEqual(["/T/pic.webp", "/T/TA001.jpg", "/T/TD05.png"]);
  });

  it("อ่านเฉพาะโฟลเดอร์ที่อนุญาต ไม่แตะโฟลเดอร์อื่น", () => {
    const root = makeTree(["T/TA001.jpg", "icons/logo.png", "secret/key.png", "ROOM2/photo.jpg"]);
    const groups = readPlanImages(root).map((g) => g.group);
    expect(groups).toEqual(["T"]);
    for (const g of groups) expect(ALLOWED_DIRS.some((d) => g === d || g.startsWith(`${d}/`))).toBe(true);
  });

  it("เรียงไฟล์แบบเข้าใจตัวเลข ไม่ใช่เรียงตามตัวอักษรดิบ", () => {
    const root = makeTree(["T/TC2.jpg", "T/TC10.jpg", "T/TC1.jpg"]);
    expect(readPlanImages(root).find((g) => g.group === "T")?.images).toEqual(["/T/TC1.jpg", "/T/TC2.jpg", "/T/TC10.jpg"]);
  });

  it("ไม่มีโฟลเดอร์ static เลยก็คืนรายการว่าง ไม่ throw", () => {
    const root = mkdtempSync(path.join(tmpdir(), "plan-images-empty-"));
    expect(staticRoot(root)).toBeNull();
    expect(readPlanImages(root)).toEqual([]);
  });

  it("prod อ่านจาก dist ก่อน public", () => {
    const root = makeTree(["T/fromdist.jpg"], "dist");
    mkdirSync(path.join(root, "public", "T"), { recursive: true });
    writeFileSync(path.join(root, "public", "T", "frompublic.jpg"), "x");
    expect(staticRoot(root)).toBe(path.join(root, "dist"));
    expect(readPlanImages(root).find((g) => g.group === "T")?.images).toEqual(["/T/fromdist.jpg"]);
  });
});
