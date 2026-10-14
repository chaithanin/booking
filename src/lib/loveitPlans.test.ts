import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { afterEach } from "vitest";
import {
  clearUploadedLoveitPlans,
  indexUploadedPlans,
  loveitBuilding,
  loveitFloorPlan,
  loveitMatrixPlan,
  loveitRoomLayoutPlan,
  setUploadedLoveitPlans,
} from "./loveitPlans";

afterEach(() => clearUploadedLoveitPlans());

/** ตัดตัวตัดแคช (`?v=…`) ออกเพื่อเทียบชื่อไฟล์ */
const file = (url: string | undefined) => (url ?? "").split("?")[0];

/** ดัชนีแปลนแบบย่อ — ใส่เฉพาะส่วนที่เคสนั้นสนใจ */
const uploaded = (p: { floors?: [string, string][]; layouts?: [string, string][]; buildingLayouts?: [string, string][] }) =>
  ({ floors: new Map(p.floors ?? []), layouts: new Map(p.layouts ?? []), buildingLayouts: new Map(p.buildingLayouts ?? []) });

describe("loveitBuilding", () => {
  it("อ่านตัวอักษรตึกจากค่าที่หน้าเว็บส่งมาได้ทุกแบบ", () => {
    expect(loveitBuilding("A")).toBe("A");
    expect(loveitBuilding("b")).toBe("B");
    expect(loveitBuilding("BUILDING C")).toBe("C");
    expect(loveitBuilding(" Building D ")).toBe("D");
  });
  it("ตัดคำว่า BUILDING ทิ้งก่อน ไม่งั้น BUILDING C จะได้ B จากตัว B ในคำว่า BUILDING", () => {
    // บั๊กเดิมของ App.tsx / MapEditor.tsx — ฐานข้อมูลเก็บชื่อตึกเป็น "Building A" จึงเจอจริง
    expect(loveitBuilding("BUILDING C")).toBe("C");
    expect(loveitBuilding("Building D")).toBe("D");
    expect(loveitBuilding("BUILDINGS C")).toBe("C");
  });
  it("ไม่ใช่ตึกของ LOVEIT คืน null", () => {
    expect(loveitBuilding("APOLLO")).toBe("A"); // ขึ้นต้นด้วย A — ผู้เรียกต้องกรองโครงการมาก่อน
    expect(loveitBuilding("TOWER")).toBeNull();
    expect(loveitBuilding("")).toBeNull();
    expect(loveitBuilding(null)).toBeNull();
  });
});

describe("loveitFloorPlan — ผังชั้น", () => {
  it("ตึก A และ B แยกชั้น 1 / 2 / 3–8", () => {
    expect(file(loveitFloorPlan("A", 1))).toBe("/PA1.jpg");
    expect(file(loveitFloorPlan("A", 2))).toBe("/PA2.jpg");
    for (const f of [3, 4, 5, 6, 7, 8]) expect(file(loveitFloorPlan("A", f))).toBe("/PA38.jpg");
    expect(file(loveitFloorPlan("B", 1))).toBe("/BP1.jpg");
    expect(file(loveitFloorPlan("B", 2))).toBe("/BP2.jpg");
    expect(file(loveitFloorPlan("B", 5))).toBe("/BP38.jpg");
  });

  it("ตึก C และ D ใช้ไฟล์เดียวทุกชั้น", () => {
    for (const f of [1, 3, 8]) {
      expect(file(loveitFloorPlan("C", f))).toBe("/CP1.jpg");
      expect(file(loveitFloorPlan("D", f))).toBe("/DP1.jpg");
    }
  });

  it("ชั้นนอกช่วง 1–8 ของตึก A/B ไม่มีแปลน", () => {
    expect(loveitFloorPlan("A", 9)).toBeUndefined();
    expect(loveitFloorPlan("B", 0)).toBeUndefined();
    expect(loveitFloorPlan("A", "ALL")).toBeUndefined();
  });

  it("ตึกที่ไม่ใช่ A–D คืน undefined", () => {
    expect(loveitFloorPlan("TOWER", 3)).toBeUndefined();
  });

  it("ต่อตัวตัดแคชให้ทุกครั้ง เพื่อให้เบราว์เซอร์โหลดรูปใหม่หลัง deploy", () => {
    expect(loveitFloorPlan("A", 3)).toMatch(/^\/PA38\.jpg\?v=\d+$/);
  });
});

describe("loveitRoomLayoutPlan — แบบห้องแต่ละไทป์ (Layout Reference)", () => {
  it("ตึก B/C/D ใช้ไฟล์เดียวทั้งตึก ไม่แยกชั้น", () => {
    for (const f of [1, 4, 8]) {
      expect(file(loveitRoomLayoutPlan("B", f))).toBe("/BP3.jpg");
      expect(file(loveitRoomLayoutPlan("C", f))).toBe("/CP3.jpg");
      expect(file(loveitRoomLayoutPlan("D", f))).toBe("/DP3.jpg");
    }
  });

  it("ตึก A แยกไฟล์ตามชั้น", () => {
    expect(file(loveitRoomLayoutPlan("A", 1))).toBe("/BUL-A/AF1-1.jpg");
    expect(file(loveitRoomLayoutPlan("A", 5))).toBe("/BUL-A/AF5-1.jpg");
  });

  it("ชั้นที่อ่านไม่ออกถือเป็นชั้น 1", () => {
    expect(file(loveitRoomLayoutPlan("A", "ALL"))).toBe("/BUL-A/AF1-1.jpg");
  });
});

describe("ไฟล์ที่อ้างถึงต้องมีอยู่จริงใน public/", () => {
  // กันกรณีพิมพ์ชื่อไฟล์ผิดแล้วรูปไม่ขึ้นโดยไม่มีใครรู้จนลูกค้าเห็น
  const cases: [string, string | undefined][] = [
    ["A1", loveitFloorPlan("A", 1)], ["A2", loveitFloorPlan("A", 2)], ["A3-8", loveitFloorPlan("A", 3)],
    ["B1", loveitFloorPlan("B", 1)], ["B2", loveitFloorPlan("B", 2)], ["B3-8", loveitFloorPlan("B", 3)],
    ["C", loveitFloorPlan("C", 1)], ["D", loveitFloorPlan("D", 1)],
    ["layout B", loveitRoomLayoutPlan("B", 3)], ["layout C", loveitRoomLayoutPlan("C", 3)],
    ["layout D", loveitRoomLayoutPlan("D", 3)], ["layout A floor 1", loveitRoomLayoutPlan("A", 1)],
    ["matrix A", loveitMatrixPlan("A")], ["matrix B", loveitMatrixPlan("B")],
    ["matrix C", loveitMatrixPlan("C")], ["matrix D", loveitMatrixPlan("D")],
  ];
  it.each(cases)("%s → ไฟล์มีอยู่จริง", (_label, url) => {
    expect(existsSync(`public${file(url)}`), `ไม่พบไฟล์ public${file(url)}`).toBe(true);
  });

  it("ตึก A แบบห้องชั้น 2–8 ยังไม่มีไฟล์ — ต้องอัป AF2-1.jpg … AF8-1.jpg เพิ่ม", () => {
    // เทสนี้บันทึกสิ่งที่ยังขาดไว้ จะพังทันทีที่อัปไฟล์ครบ แล้วค่อยลบเทสนี้ทิ้ง
    const missing = [2, 3, 4, 5, 6, 7, 8].filter((f) => !existsSync(`public${file(loveitRoomLayoutPlan("A", f))}`));
    expect(missing).toEqual([2, 3, 4, 5, 6, 7, 8]);
  });
});

describe("แปลนที่อัปโหลดเองในหน้าเว็บ", () => {
  const data = {
    buildings: [
      { id: "b1", name: "Building A", floors: [{ id: "f3", label: "3" }, { id: "f4", label: "4" }] },
      { id: "b2", name: "Building C", planUrl: "https://storage.googleapis.com/bk/buildings/c-layout.png", floors: [{ id: "f9", label: "2", layoutUrl: "https://storage.googleapis.com/bk/floor-layouts/c2.png" }] },
      { id: "b3", name: "TOWER", floors: [{ id: "fx", label: "1" }] },
    ],
    plans: [
      { floorId: "f3", fileUrl: "https://storage.googleapis.com/bk/floor-plans/x/abc.png" },
      { floorId: "f9", fileUrl: "https://storage.googleapis.com/bk/floor-plans/y/def.png" },
      { floorId: "fx", fileUrl: "https://storage.googleapis.com/bk/other.png" },
      { floorId: null, fileUrl: "https://storage.googleapis.com/bk/site.png" },
    ],
  };

  it("ทำดัชนีเฉพาะตึก A–D ที่ผูกกับชั้นจริง", () => {
    const index = indexUploadedPlans(data);
    expect(index.floors.get("A::3")).toBe("https://storage.googleapis.com/bk/floor-plans/x/abc.png");
    expect(index.floors.get("C::2")).toBe("https://storage.googleapis.com/bk/floor-plans/y/def.png");
    // TOWER ไม่ใช่ตึกของ LOVEIT และแปลนที่ไม่ผูกชั้น (site plan) ต้องไม่เข้าดัชนี
    expect(index.floors.size).toBe(2);
  });

  it("ชื่อตึก \"Building C\" ต้องเข้าดัชนีเป็น C ไม่ใช่ B", () => {
    expect(indexUploadedPlans(data).floors.has("C::2")).toBe(true);
    expect(indexUploadedPlans(data).floors.has("B::2")).toBe(false);
  });

  it("แปลนที่อัปโหลดเองชนะไฟล์ใน public/", () => {
    expect(file(loveitFloorPlan("A", 3))).toBe("/PA38.jpg");
    setUploadedLoveitPlans(indexUploadedPlans(data));
    expect(loveitFloorPlan("A", 3)).toBe("https://storage.googleapis.com/bk/floor-plans/x/abc.png");
    expect(loveitFloorPlan("Building C", 2)).toBe("https://storage.googleapis.com/bk/floor-plans/y/def.png");
  });

  it("ชั้นที่ยังไม่มีคนอัป ยังใช้ไฟล์ใน public/ ตามเดิม", () => {
    setUploadedLoveitPlans(indexUploadedPlans(data));
    expect(file(loveitFloorPlan("A", 4))).toBe("/PA38.jpg");
    expect(file(loveitFloorPlan("B", 1))).toBe("/BP1.jpg");
  });

  it("ไม่ต่อ ?v= ให้ URL ที่อัปโหลดเอง — ชื่อไฟล์เป็น hash อยู่แล้ว และ data URI จะเสียถ้าต่อท้าย", () => {
    setUploadedLoveitPlans(uploaded({ floors: [["A::3", "data:image/png;base64,iVBORw0KGgo="]] }));
    expect(loveitFloorPlan("A", 3)).toBe("data:image/png;base64,iVBORw0KGgo=");
  });

  it("ข้อมูลว่างหรือพังไม่ทำให้ล้ม", () => {
    for (const d of [null, undefined, {}, { buildings: [{ id: "b", name: "Building A" }], plans: [] }]) {
      const index = indexUploadedPlans(d);
      expect(index.floors.size).toBe(0);
      expect(index.layouts.size).toBe(0);
      expect(index.buildingLayouts.size).toBe(0);
    }
  });

  it("ชั้นที่ label ไม่ใช่ตัวเลข (เช่น ALL) ไม่เข้าดัชนี", () => {
    const index = indexUploadedPlans({
      buildings: [{ id: "b", name: "A", floors: [{ id: "f", label: "ALL" }] }],
      plans: [{ floorId: "f", fileUrl: "https://x/y.png" }],
    });
    expect(index.floors.size).toBe(0);
  });

  describe("Layout Reference ที่อัปโหลดเอง", () => {
    it("ของชั้นนั้นชนะไฟล์ใน public/", () => {
      expect(file(loveitRoomLayoutPlan("C", 2))).toBe("/CP3.jpg");
      setUploadedLoveitPlans(indexUploadedPlans(data));
      expect(loveitRoomLayoutPlan("Building C", 2)).toBe("https://storage.googleapis.com/bk/floor-layouts/c2.png");
    });

    it("ของชั้นนั้นชนะของทั้งตึก — ทุกตึกแต่ละชั้นใช้คนละแผ่น", () => {
      setUploadedLoveitPlans(uploaded({ layouts: [["C::2", "https://x/c2.png"]], buildingLayouts: [["C", "https://x/c-all.png"]] }));
      expect(loveitRoomLayoutPlan("C", 2)).toBe("https://x/c2.png");
      // ชั้นที่ยังไม่ได้อัปแยก ยังใช้ของทั้งตึกที่อัปไว้แต่เดิม ไม่ให้รูปเก่าหายไป
      expect(loveitRoomLayoutPlan("C", 7)).toBe("https://x/c-all.png");
    });

    it("ชั้นที่ยังไม่มีใครอัป ยังใช้ไฟล์ใน public/ ตามเดิม", () => {
      setUploadedLoveitPlans(indexUploadedPlans(data));
      // ตึก C ชั้น 5 ยังไม่ได้อัปแยก แต่ตึกนี้มีของทั้งตึกอยู่ จึงตกไปใช้ของทั้งตึกก่อน public/
      expect(loveitRoomLayoutPlan("C", 5)).toBe("https://storage.googleapis.com/bk/buildings/c-layout.png");
      expect(file(loveitRoomLayoutPlan("D", 3))).toBe("/DP3.jpg");
      expect(file(loveitRoomLayoutPlan("B", 3))).toBe("/BP3.jpg");
      expect(file(loveitRoomLayoutPlan("A", 1))).toBe("/BUL-A/AF1-1.jpg");
    });

    it("เข้าดัชนีด้วยตึก+ชั้น ส่วนของทั้งตึกเก็บแยกไว้", () => {
      const index = indexUploadedPlans(data);
      expect(index.layouts.get("C::2")).toBe("https://storage.googleapis.com/bk/floor-layouts/c2.png");
      expect(index.layouts.size).toBe(1);
      expect(index.buildingLayouts.get("C")).toBe("https://storage.googleapis.com/bk/buildings/c-layout.png");
      expect(index.buildingLayouts.size).toBe(1); // ตึก A ไม่ได้ตั้ง planUrl และ TOWER ไม่ใช่ตึกของ LOVEIT
    });

    it("ชั้นที่ label ไม่ใช่ตัวเลขไม่เข้าดัชนี", () => {
      const index = indexUploadedPlans({
        buildings: [{ id: "b", name: "A", floors: [{ id: "f", label: "ALL", layoutUrl: "https://x/y.png" }] }],
      });
      expect(index.layouts.size).toBe(0);
    });
  });
});

describe("loveitMatrixPlan — รูปประจำตึกในหน้า Matrix / Report", () => {
  it("ใช้ผังชั้นเหมือนกันทั้งสี่ตึก ไม่ใช่แบบห้องของ C/D อย่างแต่ก่อน", () => {
    // เดิม C/D คืน CP3/DP3 (แบบห้องแต่ละไทป์) ทำให้อัปผังชั้นใหม่แล้วรูปไม่เปลี่ยน
    expect(file(loveitMatrixPlan("A"))).toBe("/PA38.jpg");
    expect(file(loveitMatrixPlan("B"))).toBe("/BP38.jpg");
    expect(file(loveitMatrixPlan("C"))).toBe("/CP1.jpg");
    expect(file(loveitMatrixPlan("D"))).toBe("/DP1.jpg");
  });

  it("ไม่ใช่ตึกของ LOVEIT คืน undefined", () => {
    expect(loveitMatrixPlan("TOWER")).toBeUndefined();
  });

  it("ใช้ผังชั้น 3 ที่อัปโหลดเองก่อน", () => {
    setUploadedLoveitPlans(uploaded({ floors: [["C::3", "https://x/c3.png"], ["C::5", "https://x/c5.png"]] }));
    expect(loveitMatrixPlan("C")).toBe("https://x/c3.png");
  });

  it("ไม่มีชั้น 3 ใช้ชั้นที่เลขน้อยที่สุดที่อัปไว้ — ตึก C/D มักอัปชั้นเดียวเพราะใช้ผังเดียวทั้งตึก", () => {
    setUploadedLoveitPlans(uploaded({ floors: [["C::5", "https://x/c5.png"], ["C::2", "https://x/c2.png"]] }));
    expect(loveitMatrixPlan("C")).toBe("https://x/c2.png");
  });

  it("แปลนของตึกอื่นไม่หลุดมา", () => {
    setUploadedLoveitPlans(uploaded({ floors: [["A::3", "https://x/a3.png"]] }));
    expect(file(loveitMatrixPlan("D"))).toBe("/DP1.jpg");
  });

  it("Layout Reference ที่อัปไว้ไม่ถูกเอามาใช้ในช่องนี้ — คนละชนิดของแบบ", () => {
    setUploadedLoveitPlans(uploaded({ layouts: [["C::3", "https://x/c3-layout.png"]], buildingLayouts: [["C", "https://x/c-layout.png"]] }));
    expect(file(loveitMatrixPlan("C"))).toBe("/CP1.jpg");
  });
});
