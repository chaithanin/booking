import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROJECT_UNIT_PLAN_SETS, bedsFromType, getProjectUnitPlanUrl } from "./projectUnitPlans";
import { getRoomPreview } from "./roomImages";

const room = (Project: string, Size: string | number, Type = "") => ({ Project, Size, Type });

describe("projectUnitPlans", () => {
  it("ทุกไฟล์ที่อ้างถึงมีอยู่จริงใน public/", () => {
    for (const set of PROJECT_UNIT_PLAN_SETS) {
      for (const p of set.plans) {
        const file = join(process.cwd(), "public", set.folder, p.file);
        expect(existsSync(file), file).toBe(true);
      }
    }
  });

  it("แปลนภายในโครงการเดียวกันไม่ใช้ไฟล์ซ้ำ", () => {
    for (const set of PROJECT_UNIT_PLAN_SETS) {
      const files = set.plans.map((p) => p.file);
      expect(new Set(files).size).toBe(files.length);
    }
  });

  it("เลือกตามขนาด", () => {
    expect(getProjectUnitPlanUrl(room("THE CLOUD PATTAYA", "49", "1 Bedroom"))).toBe("/CLOUD/U-1BR-49.jpg");
    expect(getProjectUnitPlanUrl(room("THE CLOUD PATTAYA", 25, "Studio"))).toBe("/CLOUD/U-Studio-1BR-25-26.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN TOWER", "35.2", "1 Bedroom"))).toBe("/TOWER/U-1BR-35.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN TOWER", "70", "2 Bedrooms"))).toBe("/TOWER/U-2BR-70.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN PRATUMNAK", "59.37"))).toBe("/PRATUMNAK/U-1BR-59.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN TROPICANA", "75.00", "2 Bedroom"))).toBe("/TROPICANA/U-2BR-75.jpg");
    expect(getProjectUnitPlanUrl(room("PARADISE OCEAN VIEW", "112.27"))).toBe("/PARADISE/U-2BR-112.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN PATTAYA", "58", "1 Bedroom"))).toBe("/PATTAYA/U-1BR-58.jpg");
  });

  it("Tropicana: 39.00 กับ 38.63 ได้คนละแปลน", () => {
    expect(getProjectUnitPlanUrl(room("CITY GARDEN TROPICANA", "39"))).toBe("/TROPICANA/U-1BR-41-39.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN TROPICANA", "38.63"))).toBe("/TROPICANA/U-1BR-39.jpg");
  });

  it("Pratumnak: ขนาดเท่ากัน ใช้ Type ว่ามุมหรือไม่", () => {
    expect(getProjectUnitPlanUrl(room("CITY GARDEN PRATUMNAK", "32.31", "1 Bedroom"))).toBe("/PRATUMNAK/U-1BR.jpg");
    expect(getProjectUnitPlanUrl(room("CITY GARDEN PRATUMNAK", "32.31", "1 Bedroom (Corner)"))).toBe("/PRATUMNAK/U-1BR-Corner.jpg");
  });

  it("ไม่เดา: ขนาดไม่ตรง ไม่มีขนาด หรือ Type ขัดกับแปลน", () => {
    expect(getProjectUnitPlanUrl(room("PARADISE OCEAN VIEW", "62.4"))).toBeUndefined();
    expect(getProjectUnitPlanUrl(room("PARADISE OCEAN VIEW", ""))).toBeUndefined();
    expect(getProjectUnitPlanUrl(room("PARADISE OCEAN VIEW", "0"))).toBeUndefined();
    expect(getProjectUnitPlanUrl(room("THE CLOUD PATTAYA", "65", "1 Bedroom"))).toBeUndefined();
    expect(getProjectUnitPlanUrl(room("THE CLOUD PATTAYA", "65", "3 Bedrooms"))).toBeUndefined();
    expect(getProjectUnitPlanUrl(room("MARINA GOLDEN BAY VICTORIA", "35"))).toBeUndefined();
    expect(getProjectUnitPlanUrl(null)).toBeUndefined();
  });

  it("bedsFromType อ่านจำนวนห้องนอน", () => {
    expect(bedsFromType("Studio")).toBe(0);
    expect(bedsFromType("1 Bedroom")).toBe(1);
    expect(bedsFromType("2BR")).toBe(2);
    expect(bedsFromType("2 ห้องนอน")).toBe(2);
    expect(bedsFromType("Duplex")).toBeUndefined();
    expect(bedsFromType("")).toBeUndefined();
  });
});

describe("getRoomPreview ใช้แปลนยูนิตของโครงการ", () => {
  it("ห้องในโครงการที่มีชุดแปลนได้แปลนตามขนาด", () => {
    const r: any = { Project: "THE CLOUD PATTAYA", Building: "A", Room: "1501", Floor: "15", Size: "55", Type: "1 Bedroom" };
    expect(getRoomPreview(r)).toBe("/CLOUD/U-1BR-55.jpg");
  });

  it("รูปที่ผู้ดูแลเลือกไว้ชนะแปลนอัตโนมัติ", () => {
    const r: any = { Project: "THE CLOUD PATTAYA", Building: "A", Room: "1501", Floor: "15", Size: "55", Type: "1 Bedroom", ImageUrl: "/custom.jpg" };
    expect(getRoomPreview(r)).toBe("/custom.jpg");
  });
});
