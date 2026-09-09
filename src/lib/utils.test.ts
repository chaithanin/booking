import { describe, expect, it } from "vitest";
import { compareRoomCodes, parseRoomCode } from "./utils";

describe("parseRoomCode", () => {
  it("splits Marina codes into floor and unit (927 = floor 9 unit 27, 1004 = floor 10 unit 04)", () => {
    expect(parseRoomCode({ Room: "927" })).toMatchObject({ floor: 9, unit: 27 });
    expect(parseRoomCode({ Room: "1004" })).toMatchObject({ floor: 10, unit: 4 });
    expect(parseRoomCode({ Room: "5027" })).toMatchObject({ floor: 50, unit: 27 });
    expect(parseRoomCode({ Room: "927", Floor: "9" })).toMatchObject({ floor: 9, unit: 27 }); // คอลัมน์ Floor มาก่อน
  });

  it("keeps a letter prefix for LOVEIT style codes", () => {
    expect(parseRoomCode({ Room: "A101" })).toMatchObject({ prefix: "A", floor: 1, unit: 1 });
    expect(parseRoomCode({ Room: "B1205" })).toMatchObject({ prefix: "B", floor: 12, unit: 5 });
  });
});

describe("compareRoomCodes", () => {
  it("orders by floor then unit instead of string order", () => {
    const codes = ["1004", "927", "615", "1003", "928", "5027"].map((Room) => ({ Room }));
    expect([...codes].sort(compareRoomCodes).map((r) => r.Room)).toEqual(["615", "927", "928", "1003", "1004", "5027"]);
  });

  it("orders letter-prefixed codes by prefix first", () => {
    const codes = ["B101", "A203", "A101"].map((Room) => ({ Room }));
    expect(codes.sort(compareRoomCodes).map((r) => r.Room)).toEqual(["A101", "A203", "B101"]);
  });
});
