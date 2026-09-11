import { describe, expect, it } from "vitest";
import { HARMONIA_MAP, getHarmoniaFloorMap, getHarmoniaPlanUrl, getHarmoniaRoomTypeImage, harmoniaBuildingLetter, harmoniaFloor, parseHarmoniaRoom } from "./harmonia";

describe("harmonia helpers", () => {
  it("resolves the building letter from name, letter or room code", () => {
    expect(harmoniaBuildingLetter({ Building: "APUS", Room: "101" })).toBe("A");
    expect(harmoniaBuildingLetter({ Building: "Bella Building", Room: "101" })).toBe("B");
    expect(harmoniaBuildingLetter({ Building: "BUILDING C", Room: "101" })).toBe("C");
    expect(harmoniaBuildingLetter({ Building: "D", Room: "101" })).toBe("D");
    expect(harmoniaBuildingLetter({ Building: "", Room: "D209" })).toBe("D");
    expect(harmoniaBuildingLetter({ Building: "", Room: "209" })).toBe("");
  });
  it("parses room codes including combined units", () => {
    expect(parseHarmoniaRoom({ Room: "D209", Building: "DIAMOND" })).toEqual({ letter: "D", floor: 2, units: ["09"] });
    expect(parseHarmoniaRoom({ Room: "A309-310", Building: "APUS" })).toEqual({ letter: "A", floor: 3, units: ["09", "10"] });
    expect(parseHarmoniaRoom({ Room: "C101", Building: "" })).toEqual({ letter: "C", floor: 1, units: ["01"] });
    expect(parseHarmoniaRoom({ Room: "15", Building: "BELLA", Floor: "4" })).toEqual({ letter: "B", floor: 4, units: ["15"] });
    expect(harmoniaFloor({ Room: "B815" })).toBe(8);
  });
  it("has full coordinate sets per plan", () => {
    expect(Object.keys(HARMONIA_MAP["1"]).length).toBe(17 * 2 + 19 * 2);
    expect(Object.keys(HARMONIA_MAP["2"]).length).toBe(84);
    expect(Object.keys(HARMONIA_MAP["3-8"]).length).toBe(84);
    for (const plan of Object.values(HARMONIA_MAP)) for (const p of Object.values(plan)) {
      expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(100); expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(100);
    }
    // Castro (top-left) vs Apus (bottom-left) mirror: same x side, different y half
    expect(HARMONIA_MAP["3-8"]["C-01"].y).toBeLessThan(50);
    expect(HARMONIA_MAP["3-8"]["A-01"].y).toBeGreaterThan(50);
    expect(HARMONIA_MAP["3-8"]["D-01"].x).toBeGreaterThan(50);
  });
  it("maps rooms of a floor onto the plan (combined unit at midpoint)", () => {
    const rooms = [{ Room: "D209", Building: "DIAMOND" }, { Room: "A209-210", Building: "APUS" }, { Room: "X1", Building: "OTHER" }];
    const m = getHarmoniaFloorMap(2, rooms);
    expect(m["D209"]).toMatchObject(HARMONIA_MAP["2"]["D-09"]);
    expect(m["D209"].ly).toBeGreaterThan(m["D209"].y); // เลขคี่ → ป้ายด้านล่าง
    const d10 = getHarmoniaFloorMap(2, [{ Room: "D210", Building: "DIAMOND" }])["D210"];
    expect(d10.ly).toBeLessThan(d10.y); // เลขคู่ → ป้ายด้านบน
    const a9 = HARMONIA_MAP["2"]["A-09"], a10 = HARMONIA_MAP["2"]["A-10"];
    expect(m["A209-210"].x).toBeCloseTo((a9.x + a10.x) / 2, 1);
    expect(m["X1"]).toBeUndefined();
    expect(getHarmoniaPlanUrl(1)).toBe("/HARMONIA/F1.jpg");
    expect(getHarmoniaPlanUrl(5)).toBe("/HARMONIA/F3-8.jpg");
    expect(getHarmoniaPlanUrl(9)).toBeUndefined();
  });
  it("picks the unit-type image from Type text, then from the unit number", () => {
    expect(getHarmoniaRoomTypeImage({ Room: "D209", Type: "One Bedroom" })).toBe("/HARMONIA/OneBedroom.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "D210", Type: "One Large Bedroom" })).toBe("/HARMONIA/OneLargeBedroom.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "D218", Type: "One Large Bedroom Corner" })).toBe("/HARMONIA/OneLargeBedroomCornerD.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "B318-319", Type: "2 Bedroom Corner" })).toBe("/HARMONIA/TwoBedroomsCornerB.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "A318", Type: "1 Bedroom Corner" })).toBe("/HARMONIA/OneBedroom.jpg"); // ตึก A ไม่มีแบบมุม
    expect(getHarmoniaRoomTypeImage({ Room: "C105", Type: "" })).toBe("/HARMONIA/Studio.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "C115", Type: "" })).toBe("/HARMONIA/OneLargeBedroom.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "A309-310", Type: "" })).toBe("/HARMONIA/TwoBedrooms.jpg");
    expect(getHarmoniaRoomTypeImage({ Room: "", Type: "" })).toBeUndefined();
  });
});
