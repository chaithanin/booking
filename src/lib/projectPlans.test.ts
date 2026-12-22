import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PROJECT_PLAN_SETS, getProjectPlanUrl, projectPlanSetOf } from "./projectPlans";
import { getFloorPlanUrl } from "./utils";

const strip = (u?: string) => (u ? u.split("?")[0] : u);

describe("projectPlans", () => {
  it("ทุกไฟล์ที่อ้างถึงมีอยู่จริงใน public/", () => {
    for (const set of PROJECT_PLAN_SETS) {
      for (const p of set.plans) {
        const file = join(process.cwd(), "public", set.folder, `F${p.key}.jpg`);
        expect(existsSync(file), file).toBe(true);
      }
    }
  });

  it("ช่วงชั้นของแต่ละโครงการไม่ซ้อนกันและ key ตรงกับช่วง", () => {
    for (const set of PROJECT_PLAN_SETS) {
      const sorted = [...set.plans].sort((a, b) => a.from - b.from);
      sorted.forEach((p, i) => {
        expect(p.from).toBeLessThanOrEqual(p.to);
        expect(p.key).toBe(p.from === p.to ? String(p.from) : `${p.from}-${p.to}`);
        if (i > 0) expect(p.from).toBeGreaterThan(sorted[i - 1].to);
      });
    }
  });

  it("เลือกไฟล์ตามชั้น", () => {
    expect(getProjectPlanUrl("THE CLOUD PATTAYA", 5)).toBe("/CLOUD/F3-9.jpg");
    expect(getProjectPlanUrl("THE CLOUD PATTAYA", 10)).toBe("/CLOUD/F10.jpg");
    expect(getProjectPlanUrl("CITY GARDEN TOWER", 12)).toBe("/TOWER/F11-18.jpg");
    expect(getProjectPlanUrl("CITY GARDEN TOWER", 29)).toBe("/TOWER/F27-29.jpg");
    expect(getProjectPlanUrl("CITY GARDEN PRATUMNAK", 4)).toBe("/PRATUMNAK/F3-5.jpg");
    expect(getProjectPlanUrl("CITY GARDEN TROPICANA", 8)).toBe("/TROPICANA/F8.jpg");
    expect(getProjectPlanUrl("PARADISE OCEAN VIEW", 7)).toBe("/PARADISE/F7.jpg");
  });

  it("ไม่เดาชั้นที่ไม่มีแผนผัง และไม่ใช้กับโครงการอื่น", () => {
    expect(getProjectPlanUrl("PARADISE OCEAN VIEW", 8)).toBeUndefined();
    expect(getProjectPlanUrl("CITY GARDEN TROPICANA", 9)).toBeUndefined();
    expect(getProjectPlanUrl("THE CLOUD PATTAYA", 0)).toBeUndefined();
    expect(getProjectPlanUrl("THE CLOUD PATTAYA", NaN)).toBeUndefined();
    expect(projectPlanSetOf("CITY GARDEN PATTAYA")).toBeUndefined();
    expect(projectPlanSetOf("MARINA GOLDEN BAY VICTORIA")).toBeUndefined();
    expect(projectPlanSetOf("")).toBeUndefined();
  });
});

describe("getFloorPlanUrl กับโครงการที่มีชุดแผนผัง", () => {
  it("ใช้คอลัมน์ Floor ก่อน", () => {
    const url = getFloorPlanUrl({ Project: "THE CLOUD PATTAYA", Building: "A", Floor: "11", Room: "1112" });
    expect(strip(url)).toBe("/CLOUD/F11-13.jpg");
  });

  it("ไม่มีคอลัมน์ Floor ให้อ่านจากเลขห้อง", () => {
    const url = getFloorPlanUrl({ Project: "CITY GARDEN TROPICANA", Building: "", Floor: "", Room: "608" });
    expect(strip(url)).toBe("/TROPICANA/F6.jpg");
  });

  it("Pratumnak ตึก A/B ไม่ถูกจับเป็น LOVEIT", () => {
    const url = getFloorPlanUrl({ Project: "CITY GARDEN PRATUMNAK", Building: "B", Floor: "8", Room: "B810" });
    expect(strip(url)).toBe("/PRATUMNAK/F6-8.jpg");
  });

  it("ชั้นที่ไม่มีแผนผังได้ undefined (ไม่ตกไปใช้แปลน LOVEIT)", () => {
    const url = getFloorPlanUrl({ Project: "PARADISE OCEAN VIEW", Building: "A", Floor: "9", Room: "A901" });
    expect(url).toBeUndefined();
  });

  it("โครงการเดิมยังทำงานเหมือนเดิม", () => {
    expect(strip(getFloorPlanUrl({ Project: "LUMINA", Building: "", Floor: "1", Room: "L01" }))).toBe("/LUMINA/Lumina.jpg");
  });
});

describe("getFloorPlanUrl ของ Olympus", () => {
  it("ใช้แปลนอาคารตามชื่อตึก", () => {
    const url = getFloorPlanUrl({ Project: "OLYMPUS", Building: "APOLLO", Floor: "8", Room: "810" });
    expect(strip(url)).toBe("/OLYMPUS/APOLLO.jpg");
    expect(strip(getFloorPlanUrl({ Project: "OLYMPUS CITY GARDEN", Building: "EDEN", Floor: "3", Room: "E305" }))).toBe("/OLYMPUS/EDEN.jpg");
  });

  it("ไฟล์แปลนอาคารมีอยู่จริงทั้ง 6 ตึก", () => {
    for (const b of ["APOLLO", "BARCELON", "CORSICA", "DELOS", "EDEN", "FLORENCE"]) {
      expect(existsSync(join(process.cwd(), "public", "OLYMPUS", `${b}.jpg`)), b).toBe(true);
    }
  });
});

describe("getFloorPlanUrl ไม่ใช้แผนผัง LOVEIT กับโครงการอื่น", () => {
  it("City Garden Pattaya ตึก A ไม่ได้แผนผังของ LOVEIT", () => {
    expect(getFloorPlanUrl({ Project: "CITY GARDEN PATTAYA", Building: "A", Floor: "6", Room: "604" })).toBeUndefined();
  });

  it("LOVEIT ยังได้แผนผังเดิมทั้งที่ระบุชื่อโครงการและไม่ระบุ", () => {
    expect(getFloorPlanUrl({ Project: "Project LOVEIT", Building: "A", Floor: "6", Room: "604" })).toBeDefined();
    expect(getFloorPlanUrl({ Project: "", Building: "A", Floor: "6", Room: "604" })).toBeDefined();
  });
});
