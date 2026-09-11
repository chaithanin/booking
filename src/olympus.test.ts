import { describe, expect, it } from "vitest";
import { OLYMPUS_MAP, getOlympusFloorMap, getOlympusPlanUrl, getOlympusRoomTypeImage, olympusBuildingOf, parseOlympusRoom } from "./olympus";

describe("olympus helpers", () => {
  it("resolves the building from name, alias, letter or room code", () => {
    expect(olympusBuildingOf({ Building: "APOLLO" })).toBe("APOLLO");
    expect(olympusBuildingOf({ Building: "Barcelona Building" })).toBe("BARCELON");
    expect(olympusBuildingOf({ Building: "BUILDING F" })).toBe("FLORENCE");
    expect(olympusBuildingOf({ Building: "", Room: "D807" })).toBe("DELOS");
    expect(olympusBuildingOf({ Building: "", Room: "807" })).toBe("");
  });
  it("parses room codes", () => {
    expect(parseOlympusRoom({ Room: "A109", Building: "APOLLO" })).toEqual({ building: "APOLLO", floor: 1, units: ["09"] });
    expect(parseOlympusRoom({ Room: "A809-810", Building: "" })).toEqual({ building: "APOLLO", floor: 8, units: ["09", "10"] });
    expect(parseOlympusRoom({ Room: "109", Building: "CORSICA", Floor: "1" })).toEqual({ building: "CORSICA", floor: 1, units: ["09"] });
    expect(parseOlympusRoom({ Room: "APL205", Building: "" })).toEqual({ building: "", floor: 2, units: ["05"] });
  });
  it("has complete coordinate sets", () => {
    expect(Object.keys(OLYMPUS_MAP.APOLLO)).toHaveLength(25);
    expect(Object.keys(OLYMPUS_MAP.BARCELON)).toHaveLength(17);
    expect(Object.keys(OLYMPUS_MAP.CORSICA)).toHaveLength(25);
    expect(Object.keys(OLYMPUS_MAP.DELOS)).toHaveLength(25);
    expect(Object.keys(OLYMPUS_MAP.EDEN)).toHaveLength(17);
    expect(Object.keys(OLYMPUS_MAP.FLORENCE)).toHaveLength(25);
    for (const m of Object.values(OLYMPUS_MAP)) for (const p of Object.values(m)) { expect(p.x).toBeGreaterThan(0); expect(p.x).toBeLessThan(100); expect(p.y).toBeGreaterThan(0); expect(p.y).toBeLessThan(100); }
  });
  it("maps rooms onto the building plan", () => {
    const m = getOlympusFloorMap("APOLLO", [{ Room: "A109" }, { Room: "A809-810" }, { Room: "B101", Building: "BARCELON" }]);
    expect(m["A109"]).toMatchObject(OLYMPUS_MAP.APOLLO["09"]);
    expect(m["A809-810"].x).toBeCloseTo((OLYMPUS_MAP.APOLLO["09"].x + OLYMPUS_MAP.APOLLO["10"].x) / 2, 1);
    expect(m["B101"]).toMatchObject(OLYMPUS_MAP.APOLLO["01"]); // แปลนของอาคารที่เลือก ใช้เลขห้องเป็น key
    expect(getOlympusPlanUrl("Barcelona")).toBe("/OLYMPUS/BARCELON.jpg");
    expect(getOlympusPlanUrl("X")).toBeUndefined();
  });
  it("chooses the unit-type image per building and type", () => {
    expect(getOlympusRoomTypeImage({ Room: "A109", Type: "1 Bedroom" })).toBe("/OLYMPUS/APOLLO-1BR-A.jpg");
    expect(getOlympusRoomTypeImage({ Room: "C109", Type: "1 Bedroom Type B" })).toBe("/OLYMPUS/CORSICA-1BR-B.jpg");
    expect(getOlympusRoomTypeImage({ Room: "B101", Type: "2 Bedroom" })).toBe("/OLYMPUS/BARCELON-2BR-A.jpg");
    expect(getOlympusRoomTypeImage({ Room: "D807", Type: "1 Bedroom" })).toBe("/OLYMPUS/APOLLO-1BR-A.jpg"); // Delos ไม่มีภาพ → ใช้ของ Apollo
    expect(getOlympusRoomTypeImage({ Room: "A809-810", Type: "" })).toBeUndefined();
    expect(getOlympusRoomTypeImage({ Room: "E105", Type: "Studio" })).toBe("/OLYMPUS/APOLLO-1BR-A.jpg");
  });
});
