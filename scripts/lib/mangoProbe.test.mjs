import { describe, expect, it } from "vitest";
import { BOOKING_FIELDS, CookieJar, coverage, fillRate, mask, maskRow, parseLoginForm, proposeBookingStatus, resolveActionUrl, unwrap } from "./mangoProbe.mjs";

const LOGIN_HTML = `<html><body>
<form id="search" action="/x" method="get"><input type="text" name="q"></form>
<form action="/production.re/Authentication/Login?ReturnUrl=%2Fproduction.re%2F" method="post">
  <input name="__RequestVerificationToken" type="hidden" value="abc&amp;123" />
  <input class="form-control" id="UserName" name="UserName" type="text" />
  <input class="form-control" id="Password" name="Password" type="password" />
  <input type="checkbox" name="RememberMe" value="true" />
  <input type="hidden" name="RememberMe" value="false" />
  <button type="submit">Login</button>
</form></body></html>`;

describe("parseLoginForm", () => {
  it("picks the form with a password field and reads hidden values", () => {
    const f = parseLoginForm(LOGIN_HTML);
    expect(f.userField).toBe("UserName");
    expect(f.passField).toBe("Password");
    expect(f.fields.__RequestVerificationToken).toBe("abc&123");
    expect(f.fields.RememberMe).toBe("false"); // unchecked checkbox skipped, hidden kept
    expect(f.action).toContain("/Authentication/Login");
    expect(f.method).toBe("POST");
  });
  it("returns null when there is no form", () => {
    expect(parseLoginForm("<html><body>redirected</body></html>")).toBeNull();
  });
});

describe("resolveActionUrl", () => {
  const base = "https://host.example.com/production.re";
  it("handles absolute, root-relative and relative actions", () => {
    expect(resolveActionUrl(base, "https://other/login")).toBe("https://other/login");
    expect(resolveActionUrl(base, "/production.re/Authentication/Login")).toBe("https://host.example.com/production.re/Authentication/Login");
    expect(resolveActionUrl(base, "Authentication/Login")).toBe(`${base}/Authentication/Login`);
    expect(resolveActionUrl(base, "")).toBe(`${base}/Authentication/Login`);
  });
});

describe("CookieJar", () => {
  it("stores, overwrites and deletes cookies", () => {
    const jar = new CookieJar();
    jar.absorb(["ASP.NET_SessionId=one; path=/; HttpOnly", ".AUTH=tok; path=/; secure"]);
    expect(jar.header()).toBe("ASP.NET_SessionId=one; .AUTH=tok");
    jar.absorb(["ASP.NET_SessionId=two; path=/"]);
    jar.absorb([".AUTH=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/"]);
    expect(jar.header()).toBe("ASP.NET_SessionId=two");
  });
});

describe("unwrap", () => {
  it("returns data or throws on the Mango envelope", () => {
    expect(unwrap({ success: true, error: null, data: [1] })).toEqual([1]);
    expect(() => unwrap({ success: false, error: "no rights" }, "x")).toThrow(/no rights/);
    expect(unwrap([{ a: 1 }])).toEqual([{ a: 1 }]);
  });
});

describe("coverage", () => {
  const datasets = {
    projects: [{ pre_event2: "P1", name: "Project 1" }],
    units: [{ pre_event: "A101", building_name: "A", floor_no: 1, unit_type: "Studio", area_sqm: 26 }, { pre_event: "A102", building_name: "A", floor_no: 1, unit_type: "", area_sqm: null }],
    transaction: [{ pre_event2: "P1", pre_event: "A101", customer_name: "Somchai", salename: "Nid", book_status: "Y", amount: 1 }],
    pricelist: [{ pre_event: "A101", asking_price: 1000000 }, { pre_event: "A102", asking_price: 1100000 }],
  };
  it("finds known sources and guesses unit-master fields", () => {
    const c = Object.fromEntries(coverage(datasets).map((r) => [r.field, r]));
    expect(c.Project.status).toBe("ok");
    expect(c.Room.found.map((f) => `${f.dataset}.${f.field}`)).toContain("units.pre_event");
    expect(c.Building.found[0]).toMatchObject({ dataset: "units", field: "building_name", how: "guess" });
    expect(c.Floor.status).toBe("ok");
    expect(c.Type.status).toBe("ok"); // 1 of 2 filled = 0.5
    expect(c.Price.found[0]).toMatchObject({ dataset: "pricelist", field: "asking_price", fill: 1 });
    expect(c.Quota.status).toBe("missing");
    expect(c.Agency.status).toBe("missing");
    expect(c.Customer.status).toBe("ok");
  });
  it("lists every Booking import field once", () => {
    const names = BOOKING_FIELDS.map((f) => f.field);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining(["Project", "Room", "Building", "Floor", "Price", "Status"]));
  });
  it("fillRate ignores empty strings and nulls", () => {
    expect(fillRate([{ a: "x" }, { a: "" }, { a: null }, {}], "a")).toBe(0.25);
  });
});

describe("mask", () => {
  it("hides names, phones and ids but keeps codes", () => {
    expect(mask("Somchai Jaidee", "customer_name")).toBe("S******");
    expect(mask("0812345678", "mobile")).toBe("******5678");
    expect(mask("A101", "pre_event")).toBe("A101");
    expect(maskRow({ customer_name: "Ann", customer_code: "C001", tel: "021234567" })).toEqual({ customer_name: "A**", customer_code: "C001", tel: "*****4567" });
  });
});

describe("proposeBookingStatus", () => {
  it("maps Mango flags to Booking statuses in priority order", () => {
    expect(proposeBookingStatus({ book_status: "Y", contract_status: "Y", transfer_status: "Y", cancel_status: "Y" })).toBe("Available");
    expect(proposeBookingStatus({ book_status: "Y", contract_status: "Y", transfer_status: true })).toBe("Booked");
    expect(proposeBookingStatus({ book_status: "Y", contract_status: 1 })).toBe("Waiting Payment");
    expect(proposeBookingStatus({ book_status: "Y" })).toBe("Reserved");
    expect(proposeBookingStatus({})).toBe("Available");
  });
});

describe("parseCompanies / usesLoginDo", () => {
  const html = "data: { compData: JSON.parse(`[{\"maincode\":\"MG1\",\"mainname\":\"บริษัท ไชยธนินทร์ จำกัด \"},{\"maincode\":\"MG2\",\"mainname\":\"B\"}]`), formData: { userid: '', userpass: '', maincode: '' } } $_post(f, 'authentication/login_do', d => {})";
  it("reads the company list from the Vue login page", async () => {
    const { parseCompanies, usesLoginDo } = await import("./mangoProbe.mjs");
    expect(parseCompanies(html)).toEqual([{ maincode: "MG1", mainname: "บริษัท ไชยธนินทร์ จำกัด" }, { maincode: "MG2", mainname: "B" }]);
    expect(usesLoginDo(html)).toBe(true);
    expect(parseCompanies("<html>no vue</html>")).toEqual([]);
    expect(usesLoginDo(LOGIN_HTML)).toBe(false);
  });
});

describe("analyzeUnits", () => {
  const units = [
    { pre_event2: "2017001", pre_event: "00102017", pre_des: "Olympus City Garden", refcode: "OLP", projrunno: "0", unit_style_name: "Main Project", area_code: "0", area_name: "ใช้สำหรับโครงการหลัก", room: "" },
    { pre_event2: "2017001", pre_event: "00112017", pre_des: "Olympus City Garden - Apollo", refcode: "OLP-APL", projrunno: "1", unit_style_name: "Main Project", area_code: "APOLLO", area_name: "อาคาร A", room: "Apollo" },
    { pre_event2: "2017001", pre_event: "00110012017", pre_des: "A101", refcode: "OLP-APL", projrunno: "1", unit_type_name: "คอนโด", unit_style_name: "1 Bedroom", area_code: "APOLLO", area_name: "อาคาร A", room: "101", active_sale: "Y" },
    { pre_event2: "2017001", pre_event: "00110022017", pre_des: "A102", refcode: "OLP-APL", projrunno: "1", unit_type_name: "คอนโด", unit_style_name: "2 Bedroom", area_code: "APOLLO", area_name: "อาคาร A", room: "102", active_sale: "Y" },
  ];
  const pricelist = [{ pre_event: "00110012017", asking_price: "2450000", active: "Y" }, { pre_event: "00110022017", asking_price: "3900000", active: "Y" }];
  const transaction = [{ pre_event: "00110022017", customer_name: "Somchai J", salename: "Nid", book_status: "Y", contract_status: "Y", transfer_status: "Y", book_date: "2024-01-01", book_number: "B1", netamount: "3800000", active: "Y" }];
  it("splits project / building / room rows and derives Booking fields", async () => {
    const { analyzeUnits } = await import("./mangoProbe.mjs");
    const r = analyzeUnits({ units, pricelist, transaction });
    expect(r.summary).toMatchObject({ projectRows: 1, buildingRows: 1, roomRows: 2, roomsWithPrice: 2, roomsWithTransaction: 1 });
    expect(r.summary.buildings[0]).toMatchObject({ area_code: "APOLLO", area_name: "อาคาร A", rooms: 2 });
    expect(r.rooms[0]).toMatchObject({ building: "APOLLO", room: "101", floor: 1, type: "1 Bedroom", price: 2450000, status: "Available" });
    expect(r.rooms[1]).toMatchObject({ room: "102", price: 3900000, status: "Booked", sale: "Nid", bookingId: "B1" });
    expect(r.preview[1].Customer).toBe("S******");
    expect(r.summary.roomPatterns).toEqual({ "999": 2 });
  });
  it("toCsv quotes commas and quotes", async () => {
    const { toCsv } = await import("./mangoProbe.mjs");
    expect(toCsv([{ a: "x,y", b: 'he said "hi"' }])).toBe('a,b\n"x,y","he said ""hi"""');
  });
});
