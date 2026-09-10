import { describe, expect, it } from "vitest";
import { getMarinaRoomTypeImage } from "./marina";

describe("getMarinaRoomTypeImage", () => {
  it("maps the sheet's type spellings to the Marina unit plans", () => {
    expect(getMarinaRoomTypeImage("Studio")).toMatch(/Studio\.jpg$/);
    expect(getMarinaRoomTypeImage("STD")).toMatch(/Studio\.jpg$/);
    expect(getMarinaRoomTypeImage("1Bed")).toMatch(/1Bedroom\.jpg$/);
    expect(getMarinaRoomTypeImage("1 Bedroom Corner")).toMatch(/1BedroomCorner\.jpg$/);
    expect(getMarinaRoomTypeImage("2Bed")).toMatch(/2Bedroom\.jpg$/);
    expect(getMarinaRoomTypeImage("2 Bedroom")).toMatch(/2Bedroom\.jpg$/);
    expect(getMarinaRoomTypeImage("2BR")).toMatch(/2Bedroom\.jpg$/);
    expect(getMarinaRoomTypeImage("2 ห้องนอน")).toMatch(/2Bedroom\.jpg$/);
    expect(getMarinaRoomTypeImage("")).toBeUndefined();
  });
});
