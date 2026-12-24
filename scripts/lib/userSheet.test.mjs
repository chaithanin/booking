import { describe, expect, it } from "vitest";
import { nameTokens, pickByDepartment, usernameFor, usersFromRows, wantsRole } from "./userSheet.mjs";

describe("nameTokens", () => {
  it("ตัดคำนำหน้าทุกแบบที่พบในไฟล์", () => {
    expect(nameTokens("MR WATCHARAPONG KARKUNSUK")).toEqual(["WATCHARAPONG", "KARKUNSUK"]);
    expect(nameTokens("Mrs.VACHINI KRAIRIKSH VENVELL")).toEqual(["VACHINI", "KRAIRIKSH", "VENVELL"]);
    expect(nameTokens("MS. AYE NAING SOE")).toEqual(["AYE", "NAING", "SOE"]);
    expect(nameTokens("MS.KAMONCHANOK  AUTTHO")).toEqual(["KAMONCHANOK", "AUTTHO"]);
    expect(nameTokens("MR THANT SYNN  AUNG")).toEqual(["THANT", "SYNN", "AUNG"]);
  });
  it("ไม่ตัดชื่อที่ขึ้นต้นเหมือนคำนำหน้า", () => {
    expect(nameTokens("MS MISSY DRAKE")).toEqual(["MISSY", "DRAKE"]);
    expect(nameTokens("MR DRAKE MSTR")).toEqual(["DRAKE", "MSTR"]);
    expect(nameTokens("MR MRS SMITH")).toEqual(["MRS", "SMITH"]);
  });
});

describe("usernameFor", () => {
  it("ตัวอย่างจากผู้ดูแล: mr. watcharapong karkunsuk → watcharapong.k", () => {
    expect(usernameFor("mr. watcharapong karkunsuk")).toMatchObject({ username: "watcharapong.k", displayName: "Watcharapong Karkunsuk", ambiguous: false });
  });
  it("ชื่อสามคำใช้คำสุดท้ายเป็นนามสกุลและติดธง ambiguous", () => {
    expect(usernameFor("MR THOMAS JAMES ROTHERHAM")).toMatchObject({ username: "thomas.r", ambiguous: true });
  });
  it("ชื่อสั้นสองคำ", () => {
    expect(usernameFor("MS PU NAN")).toMatchObject({ username: "pu.n" });
  });
  it("ชื่อไม่ครบหรือไม่มีตัวอักษรอังกฤษ → error ไม่เดา", () => {
    expect(usernameFor("MR SOMCHAI")).toHaveProperty("error");
    expect(usernameFor("")).toHaveProperty("error");
    expect(usernameFor("นาย สมชาย ใจดี")).toHaveProperty("error");
  });
});

describe("usersFromRows", () => {
  const rows = [
    ["รหัส", "ชื่อ", "ชื่อเล่น", "แผนก", "ตำแหน่ง"],
    ["1", "MR AAA BBB", "K.A", "SALES", "REP"],
    ["", "", "", "", ""],
    ["2", "MS CCC DDD", "K.C", "SALES", "REP", "", "", ""],
  ];
  it("ข้ามหัวตารางและแถวว่าง อ่านคอลัมน์เกินได้", () => {
    const r = usersFromRows(rows);
    expect(r.users.map((u) => u.username)).toEqual(["aaa.b", "ccc.d"]);
    expect(r.users[0]).toMatchObject({ code: "1", department: "SALES" });
    expect(r.errors).toEqual([]);
  });
  it("ชื่อผู้ใช้ชนกันถูกรายงาน ไม่ถูกแก้เงียบๆ", () => {
    const r = usersFromRows([["1", "MR JOHN SMITH"], ["2", "MS JOHN SMART"]]);
    expect(r.duplicates).toHaveLength(1);
    expect(r.duplicates[0]).toContain("john.s");
  });
  it("แถวที่ทำไม่ได้ถูกรายงานเป็น error", () => {
    expect(usersFromRows([["9", "MR ONLYONE"]]).errors).toHaveLength(1);
  });
});

describe("ไฟล์ที่ export ให้ตรวจ (หัวตารางภาษาไทยแบบยาว + คอลัมน์ Username)", () => {
  const exported = [
    ["รหัสพนักงาน", "ชื่อ (ในระบบ)", "ชื่อเล่น", "แผนก", "ตำแหน่ง", "Username", "รหัสผ่านเริ่มต้น", "หมายเหตุ"],
    ["10784", "Oradee Kaowichitr", "K.PLOY", "AGENCY SUPPORT", "OFFICER", "oradee.k", "x", ""],
    ["10851", "Marjunny Suansing Diantan", "K.MANSOR", "AGENCY SUPPORT", "OFFICER", "Marjunny.S", "x", "ตรวจชื่อ"],
  ];
  it("ข้ามหัวตารางทั้งสองแบบ และใช้ Username ในไฟล์แทนที่คำนวณ (แปลงเป็นตัวพิมพ์เล็ก)", () => {
    const r = usersFromRows(exported);
    expect(r.errors).toEqual([]);
    expect(r.users.map((u) => u.username)).toEqual(["oradee.k", "marjunny.s"]);
    expect(r.users[1]).toMatchObject({ custom: true, ambiguous: false, displayName: "Marjunny Suansing Diantan" });
  });
  it("ไม่ใส่ Username ใช้ชื่อที่คำนวณ และชื่อผู้ใช้ที่ไม่ถูกรูปแบบถูกรายงานเป็น error", () => {
    expect(usersFromRows([["1", "MR AAA BBB", "", "", "", ""]]).users[0].username).toBe("aaa.b");
    expect(usersFromRows([["1", "MR AAA BBB", "", "", "", "bad name!"]]).errors).toHaveLength(1);
  });
  it("Username ที่ซ้ำกันในไฟล์ถูกรายงาน", () => {
    const r = usersFromRows([["1", "MR AAA BBB", "", "", "", "same.x"], ["2", "MS CCC DDD", "", "", "", "same.x"]]);
    expect(r.duplicates).toHaveLength(1);
  });
});

describe("wantsRole", () => {
  const u = (department) => ({ department });
  it("ไม่ระบุบทบาท = ไม่ให้", () => {
    expect(wantsRole(u("SALES"), "", [])).toBe(false);
    expect(wantsRole(u("SALES"), undefined, ["SALES"])).toBe(false);
  });
  it("ไม่ระบุแผนก = ทุกคน", () => {
    expect(wantsRole(u("MARKETING"), "Sales", [])).toBe(true);
  });
  it("ระบุแผนก = เฉพาะแผนกนั้น (ไม่สนตัวพิมพ์และช่องว่างซ้ำ)", () => {
    expect(wantsRole(u("SALES SUPPORT"), "Sales", ["sales", "Sales  Support"])).toBe(true);
    expect(wantsRole(u("MARKETING"), "Sales", ["SALES", "SALES SUPPORT"])).toBe(false);
    expect(wantsRole(u("SALES"), "Sales", ["SALES SUPPORT"])).toBe(false);
  });
});

describe("pickByDepartment", () => {
  const people = [
    { username: "a", department: "SALES" }, { username: "b", department: "Sales  Support" },
    { username: "c", department: "MARKETING" }, { username: "d", department: "MANAGEMENT" }, { username: "e", department: "" },
  ];
  it("except: ตัดแผนกที่ระบุ ไม่สนตัวพิมพ์/ช่องว่างซ้ำ — เหลือคนนอกแผนกขาย", () => {
    expect(pickByDepartment(people, [], ["SALES", "SALES SUPPORT"]).map((u) => u.username)).toEqual(["c", "d", "e"]);
  });
  it("only: เอาเฉพาะแผนกที่ระบุ", () => {
    expect(pickByDepartment(people, ["marketing", "management"]).map((u) => u.username)).toEqual(["c", "d"]);
  });
  it("ไม่ระบุอะไร = ทุกคน", () => {
    expect(pickByDepartment(people)).toHaveLength(5);
  });
});
