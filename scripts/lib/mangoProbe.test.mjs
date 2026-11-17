import { describe, expect, it } from "vitest";
import { BOOKING_FIELDS, bookingProjectOf, CookieJar, coverage, extractEmbeddedJson, extractEndpointHints, extractEndpoints, extractScriptSrcs, fillRate, findStringsContaining, indexLastTransaction, indexMapStatuses, isReadOnlyEndpoint, isVendorScript, mapDataRows, mask, maskRow, parseLoginForm, pickKey, proposeBookingStatus, resolveActionUrl, summarizeColumns, unwrap } from "./mangoProbe.mjs";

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
    expect(proposeBookingStatus({ book_status: "Y", contract_status: "Y", down_status: "Y" })).toBe("Booked"); // ดาวน์แล้ว = ขายแล้ว
    expect(proposeBookingStatus({ book_status: "Y", contract_status: 1 })).toBe("Booked"); // สัญญา = ขายแล้ว
    expect(proposeBookingStatus({ book_status: "Y" })).toBe("Booked");                      // ใบจอง = ขายแล้ว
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

describe("analyzeUnits — combined units and building tally", () => {
  const units = [
    { pre_event2: "P", pre_event: "p0", pre_des: "Proj", refcode: "PJ", projrunno: "0", unit_style_name: "Main Project", area_code: "0", area_name: "main", room: "" },
    { pre_event2: "P", pre_event: "p1", refcode: "PJ", projrunno: "1", unit_style_name: "2 ห้องนอน", area_code: "APOLLO", area_name: "อาคาร A", room: "215-216" },
    { pre_event2: "P", pre_event: "p2", refcode: "PJ", projrunno: "1", unit_style_name: "1 ห้องนอน", area_code: "BARCELONA", area_name: "อาคาร B", room: "101" },
    { pre_event2: "P", pre_event: "p3", refcode: "PJ", projrunno: "1", unit_style_name: "Villa", area_code: "BlissLove", area_name: "BlissLove", room: "PLOT 1" },
  ];
  it("derives the floor from the first code of a combined unit", async () => {
    const { analyzeUnits } = await import("./mangoProbe.mjs");
    const r = analyzeUnits({ units, pricelist: [], transaction: [] });
    expect(r.rooms.find((x) => x.room === "215-216").floor).toBe(2);
    expect(r.rooms.find((x) => x.room === "101").floor).toBe(1);
    expect(r.rooms.find((x) => x.room === "PLOT 1").floor).toBe("");
  });
  it("tallies every building seen on room rows, even without a building row", async () => {
    const { analyzeUnits } = await import("./mangoProbe.mjs");
    const r = analyzeUnits({ units, pricelist: [], transaction: [] });
    expect(r.summary.buildingRows).toBe(3);
    expect(r.summary.buildings.map((b) => b.area_code).sort()).toEqual(["APOLLO", "BARCELONA", "BlissLove"]);
    expect(r.summary.roomPatternsByProject.PJ).toEqual({ "999-999": 1, "999": 1, "AAAA 9": 1 });
  });
});

describe("mangoRowsToBooking", () => {
  it("maps project, building, type and villa room codes", async () => {
    const { mangoRowsToBooking, mangoRoomCode } = await import("./mangoProbe.mjs");
    expect(mangoRoomCode("Project LUMINA", "PLOT 7")).toBe("L7");
    expect(mangoRoomCode("OLYMPUS", "215-216")).toBe("215-216");
    const { rows } = mangoRowsToBooking([
      { Project: "Olympus City Garden", Building: "BARCELONA", Floor: "1", Room: "101", Type: "1 ห้องนอน", Price: "2600000", Status: "Available", Customer: "X" },
      { Project: "Lumina Luxury Pool Villa", Building: "BlissLove", Floor: "", Room: "PLOT 7", Type: "Type2 (Bliss Love Villa)", Price: "12000000", Status: "Reserved" },
      { Project: "Love It Wongamat Beach Pattaya - D ", Building: "A", Floor: "1", Room: "103", Type: "Lobby", Price: "", Status: "Available" },
    ]);
    expect(rows[0]).toEqual({ Project: "OLYMPUS", Building: "BARCELON", Floor: "1", Room: "101", Type: "1 Bedroom", Price: "2600000", ThaiPrice: "", Status: "Available" });
    expect(rows[1]).toMatchObject({ Project: "Project LUMINA", Building: "LUMINA", Room: "L7", Type: "Bliss Love Villa" });
    expect(rows[2]).toMatchObject({ Project: "Project LOVEIT", Building: "A", Room: "103", Type: "Lobby" });
    expect(rows[0].Customer).toBeUndefined();
  });
  it("can keep customer columns and filter by project", async () => {
    const { mangoRowsToBooking } = await import("./mangoProbe.mjs");
    const { rows, skipped } = mangoRowsToBooking([
      { Project: "Olympus City Garden", Building: "APOLLO", Room: "101", Customer: "A", Sale: "S", "Booking ID": "B1" },
      { Project: "Lumina Luxury Pool Villa", Building: "BlissLove", Room: "PLOT 1" },
    ], { includeCustomer: true, onlyProjects: ["OLYMPUS"] });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ Customer: "A", Sale: "S", "Booking ID": "B1" });
    expect(skipped.otherProject).toBe(1);
  });
});

describe("indexLastTransaction", () => {
  const payload = {
    data: [
      { unit_code: "A 101", status_name: "Holding", cust_name: "สมชาย" },
      { unit_code: "A102", status_name: "ใบจอง" },
      { unit_code: "A103", status_name: "ว่าง" },
      { unit_code: "A104", status_name: "holding" },
    ],
  };
  it("เดาคอลัมน์รหัสยูนิตและสถานะได้", () => {
    const idx = indexLastTransaction(payload);
    expect(idx.unitKey).toBe("unit_code");
    expect(idx.statusKey).toBe("status_name");
  });
  it("normalize รหัสยูนิตและเก็บเฉพาะ Holding", () => {
    const idx = indexLastTransaction(payload);
    expect([...idx.holding].sort()).toEqual(["A101", "A104"]);
    expect(idx.byUnit.get("A101")).toBeTruthy();
  });
  it("นับจำนวนแต่ละสถานะ", () => {
    const idx = indexLastTransaction(payload);
    expect(idx.statuses["ใบจอง"]).toBe(1);
    expect(idx.rows).toBe(4);
  });
  it("payload ที่ไม่มีแถวไม่ทำให้พัง", () => {
    const idx = indexLastTransaction({ data: [] });
    expect(idx.rows).toBe(0);
    expect(idx.holding.size).toBe(0);
  });
});

describe("proposeBookingStatus: Holding", () => {
  // ว่างเท่านั้นคือว่าง ที่เหลือขึ้นขายแล้ว — ใช้กติกาเดียวกับ MANGO_MAP_STATUS ของ mapdata
  it("hold_status = Y → Booked", () => {
    expect(proposeBookingStatus({ hold_status: "Y" })).toBe("Booked");
    expect(proposeBookingStatus({ holding_status: "Y" })).toBe("Booked");
    expect(proposeBookingStatus({ hold_flag: "Y" })).toBe("Booked");
  });
  it("ใบจองและ Holding ให้ผลเดียวกันคือ Booked", () => {
    expect(proposeBookingStatus({ hold_status: "Y", book_status: "Y" })).toBe("Booked");
  });
  it("ยกเลิกชนะทุกอย่าง — ห้องกลับมาว่าง", () => {
    expect(proposeBookingStatus({ hold_status: "Y", book_status: "Y", cancel_status: "Y" })).toBe("Available");
  });
});

describe("extractEndpoints", () => {
  const html = `
    <script>
      var f = {};
      $_post(f, 'authentication/login_do', function(d){});
      $_get('Api/Public/LastTransaction');
      axios.get('re/reportx/All_Transaction_Data');
      var opt = { url: 'RE/MasterX/ProjectData_ProjectModal' };
      var save = 'rex_trn_sale/trn_sale_020100_save_unit';
      var css = '/content/site.css';
      var ext = 'https://cdn.example.com/lib/vue.js';
      var tmpl = 'rex/\${code}/list';
    </script>`;
  it("ดึง endpoint จากทุกรูปแบบการเรียก", () => {
    const paths = extractEndpoints(html).map((e) => e.path);
    expect(paths).toContain("Api/Public/LastTransaction");
    expect(paths).toContain("re/reportx/All_Transaction_Data");
    expect(paths).toContain("RE/MasterX/ProjectData_ProjectModal");
  });
  it("แยก endpoint ที่เป็นการเขียนออกจากการอ่าน", () => {
    const byPath = Object.fromEntries(extractEndpoints(html).map((e) => [e.path, e.readOnly]));
    expect(byPath["authentication/login_do"]).toBe(false);
    expect(byPath["rex_trn_sale/trn_sale_020100_save_unit"]).toBe(false);
    expect(byPath["Api/Public/LastTransaction"]).toBe(true);
  });
  it("ข้ามไฟล์ static ปลายทางภายนอก และสตริงที่มีตัวแปรแทรก", () => {
    const paths = extractEndpoints(html).map((e) => e.path);
    expect(paths).not.toContain("content/site.css");
    expect(paths.some((p) => /cdn\.example\.com/.test(p))).toBe(false);
    expect(paths.some((p) => p.includes("$"))).toBe(false);
  });
  it("ข้าม MIME type และรูปแบบวันที่", () => {
    const noise = `<script>var a='application/json'; var b='text/x-template'; var c='image/jpeg';
      var d='DD/MM/YYYY'; var e='d/m/Y'; var f='HH:mm'; var g='n/a';</script>`;
    expect(extractEndpoints(noise)).toEqual([]);
  });
  it("isReadOnlyEndpoint จับคำที่ส่อว่าเขียน", () => {
    expect(isReadOnlyEndpoint("re/reportx/All_Transaction_Data")).toBe(true);
    expect(isReadOnlyEndpoint("rex/unit_delete")).toBe(false);
  });
});


describe("extractScriptSrcs", () => {
  it("เก็บเฉพาะไฟล์ .js ของ Mango เอง", () => {
    const html = `<script src="/production.re/Scripts/app.js"></script>
      <script src="https://cdn.example.com/vue.js"></script>
      <script src="/production.re/Content/site.css"></script>`;
    expect(extractScriptSrcs(html)).toEqual(["/production.re/Scripts/app.js"]);
  });
});

describe("extractEmbeddedJson", () => {
  const html = `<script>
    var unitData = JSON.parse(\`[{"room":"101","status_name":"Holding"},{"room":"102","status_name":"ว่าง"}]\`);
    var empty = JSON.parse(\`[]\`);
    var literal = [{"agency_code":"AG-001","sold":3},{"agency_code":"AG-002","sold":5}];
  </script>`;
  it("อ่านข้อมูลที่ฝังมากับหน้าได้ทั้งแบบ JSON.parse และ array literal", () => {
    const names = extractEmbeddedJson(html).map((e) => e.name);
    expect(names).toContain("unitData");
    expect(names).toContain("literal");
  });
  it("รายงานจำนวนแถวและคอลัมน์", () => {
    const set = extractEmbeddedJson(html).find((e) => e.name === "unitData");
    expect(set.rows).toBe(2);
    expect(set.columns).toEqual(["room", "status_name"]);
  });
  it("ข้ามชุดที่ว่างและสตริงที่ parse ไม่ได้", () => {
    expect(extractEmbeddedJson(html).some((e) => e.name === "empty")).toBe(false);
    expect(extractEmbeddedJson("<script>var x = JSON.parse(`[{oops}]`);</script>")).toEqual([]);
  });
});

describe("extractScriptSrcs: ลำดับการสแกน", () => {
  const html = `
    <script src="/production.re/VueJS_Scripts/vue.js"></script>
    <script src="/production.re/scripts/lodash.js"></script>
    <script src="/production.re/VueJS_Scripts/common.js"></script>
    <script src="/production.re/VueJS_Scripts/trn_sale/trn_sale_020100.js"></script>`;
  it("ดันไฟล์ของหน้านั้นขึ้นก่อน แล้วไฟล์ของแอป แล้วค่อยไลบรารี", () => {
    const order = extractScriptSrcs(html, "rex_trn_sale/trn_sale_020100_show_units");
    expect(order[0]).toContain("trn_sale_020100.js");
    expect(order[1]).toContain("common.js");
    expect(order.slice(2).every((s) => /vue\.js|lodash/.test(s))).toBe(true);
  });
  it("isVendorScript แยกไลบรารีออกจากไฟล์ของแอป", () => {
    expect(isVendorScript("/production.re/scripts/lodash.js")).toBe(true);
    expect(isVendorScript("/production.re/VueJS_Scripts/common.js")).toBe(false);
  });
});

describe("extractEndpointHints", () => {
  const js = `var base = "rex_trn_sale_data/"; var u = base + action;
    $_post(f, 'rex_trn_sale_data/BottomRequestNew'); var mime = 'application/json';
    var api = "api/Public/"; var x = 'rex_master_data/UnitList';`;
  it("เก็บ prefix ที่ลงท้ายด้วย / ไว้เป็นเบาะแส", () => {
    const { prefixes } = extractEndpointHints(js);
    expect(prefixes).toContain("rex_trn_sale_data/");
    expect(prefixes).toContain("api/Public/");
    expect(prefixes).not.toContain("application/json");
  });
  it("รวบรวมทุก path ใต้ controller ที่ลงท้ายด้วย _data", () => {
    const { dataPaths } = extractEndpointHints(js);
    expect(dataPaths).toContain("rex_trn_sale_data/BottomRequestNew");
    expect(dataPaths).toContain("rex_master_data/UnitList");
  });
});

describe("findStringsContaining", () => {
  const js = `var a='trn_sale_020100_show_units'; var b='rex_trn_sale_data/ShowUnits020100';
    var c='ไม่เกี่ยว'; var d="020100";`;
  it("คืนทุกสตริงที่มีคำนั้นอยู่ข้างใน", () => {
    const found = findStringsContaining(js, "020100");
    expect(found).toContain("trn_sale_020100_show_units");
    expect(found).toContain("rex_trn_sale_data/ShowUnits020100");
    expect(found).not.toContain("ไม่เกี่ยว");
  });
  it("คำค้นว่างคืนรายการว่าง", () => {
    expect(findStringsContaining(js, "")).toEqual([]);
  });
});

describe("mapDataRows", () => {
  it("แกะโครงสร้างที่ซ้อนตามชั้นออกมาเป็นรายการยูนิต", () => {
    const payload = { success: true, error: null, data: { floors: [
      { floor: 1, units: [{ room: "101", status: "A" }, { room: "102", status: "H" }] },
      { floor: 2, units: [{ room: "201", status: "A" }] },
    ] } };
    const rows = mapDataRows(payload);
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.room)).toEqual(["101", "102", "201"]);
  });
  it("รับ array ตรงๆ ได้ และตัดแถวที่ไม่ใช่ยูนิตออก", () => {
    const rows = mapDataRows([{ unit_code: "A101" }, { legend: "สีเขียว" }]);
    expect(rows).toHaveLength(1);
  });
  it("payload ที่ไม่มียูนิตคืนรายการว่าง", () => {
    expect(mapDataRows({ data: { legend: [{ color: "green" }] } })).toEqual([]);
  });
});

describe("summarizeColumns", () => {
  const rows = [{ room: "101", status: "A", note: "" }, { room: "102", status: "H", note: "x" }];
  it("บอก % ที่มีค่าและจำนวนค่าไม่ซ้ำของแต่ละคอลัมน์", () => {
    const byCol = Object.fromEntries(summarizeColumns(rows).map((c) => [c.column, c]));
    expect(byCol.status.distinct).toBe(2);
    expect(byCol.note.fillRate).toBe(50);
  });
  it("แจกแจงค่าเฉพาะคอลัมน์ที่มีค่าไม่กี่แบบ", () => {
    const byCol = Object.fromEntries(summarizeColumns(rows, 1).map((c) => [c.column, c]));
    expect(byCol.status.values).toBeNull();
    expect(summarizeColumns(rows)[1].values).toEqual({ A: 1, H: 1 });
  });
});

describe("indexMapStatuses", () => {
  const rows = [
    { room: "A101", area_code: "APOLLO", status_name: "ว่าง" },
    { room: "101", area_code: "BARCELON", status_name: "Holding" },
    { room: "302", area_code: "APOLLO", status_name: "ใบจอง" },
  ];
  it("เดาคอลัมน์ยูนิต สถานะ และอาคารได้", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.unitKey).toBe("room");
    expect(idx.statusKey).toBe("status_name");
    expect(idx.buildingKey).toBe("area_code");
  });
  it("ทำดัชนีด้วยอาคาร+รหัสห้อง โดยตัดตัวอักษรนำหน้าออก", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.byBuildingCode.get("APOLLO::101")).toBe("ว่าง");
    expect(idx.byBuildingCode.get("BARCELON::101")).toBe("Holding");
  });
  it("ดัชนีรหัสห้องล้วนเก็บเฉพาะรหัสที่ไม่ซ้ำข้ามอาคาร", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.byCode.has("101")).toBe(false);
    expect(idx.byCode.get("302")).toBe("ใบจอง");
  });
  it("นับจำนวนแต่ละสถานะ", () => {
    expect(indexMapStatuses(rows).tally).toEqual({ "ว่าง": 1, Holding: 1, "ใบจอง": 1 });
  });
});

describe("indexMapStatuses: schema จริงของ mapeditor/mapdata", () => {
  // ตัวอย่างตามคอลัมน์จริงที่ LOVEIT ส่งกลับมา รวมแถวท้ายที่เป็นหน่วยวัด ไม่ใช่ห้อง
  const rows = [
    { room: "101", area: "A", area_name: "A", unitstatus: "0", refcode: "LIWB-A-101", unitcode: "", floor: "1" },
    { room: "102", area: "A", area_name: "A", unitstatus: "H", refcode: "LIWB-A-102", unitcode: "", floor: "1" },
    { room: "101", area: "D", area_name: "D", unitstatus: "D", refcode: "LIWB-D-101", unitcode: "", floor: "1" },
    { room: "", area: "", area_name: "", unitstatus: "", refcode: "", unitcode: "027", unitname: "ตร.ม." },
  ];
  it("เลือก room ไม่ใช่ refcode และเลือก unitstatus เป็นคอลัมน์สถานะ", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.unitKey).toBe("room");
    expect(idx.statusKey).toBe("unitstatus");
    expect(idx.buildingKey).toBe("area");
  });
  it("ไม่เลือก unitcode ที่มีค่าแค่แถวเดียว (เป็นหน่วยวัด ไม่ใช่รหัสห้อง)", () => {
    expect(pickKey(rows, ["unitcode", "room"])).toBe("room");
  });
  it("แยกห้องเลขเดียวกันคนละอาคารออกจากกัน", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.byBuildingCode.get("A::101")).toBe("0");
    expect(idx.byBuildingCode.get("D::101")).toBe("D");
    expect(idx.byCode.has("101")).toBe(false);
  });
  it("ข้ามแถวที่ไม่มีเลขห้อง", () => {
    expect(indexMapStatuses(rows).tally).toEqual({ 0: 1, H: 1, D: 1 });
  });
});

describe("summarizeColumns: นับค่าไม่ซ้ำจริง", () => {
  it("รายงานจำนวนค่าไม่ซ้ำทั้งหมด แม้จะไม่แจกแจงค่าให้", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ room: String(100 + i), unitstatus: i % 2 ? "0" : "H" }));
    const byCol = Object.fromEntries(summarizeColumns(rows, 5).map((c) => [c.column, c]));
    expect(byCol.room.distinct).toBe(30);
    expect(byCol.room.values).toBeNull();
    expect(byCol.unitstatus.values).toEqual({ "0": 15, H: 15 });
  });
});

describe("indexMapStatuses: พื้นที่", () => {
  const rows = [
    { room: "101", area: "A", unitstatus: "0", land_space: "25.00", land_space_final: "26.50" },
    { room: "101", area: "D", unitstatus: "H", land_space: "30", land_space_final: "31.2" },
    { room: "777", area: "B", unitstatus: "D", land_space: "40", land_space_final: "41" },
  ];
  it("เลือก land_space_final เป็นคอลัมน์พื้นที่", () => {
    expect(indexMapStatuses(rows).sizeKey).toBe("land_space_final");
  });
  it("ทำดัชนีพื้นที่ด้วยอาคาร+รหัสห้อง", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.sizeByBuildingCode.get("A::101")).toBe(26.5);
    expect(idx.sizeByBuildingCode.get("D::101")).toBe(31.2);
  });
  it("ดัชนีรหัสห้องล้วนเก็บเฉพาะรหัสที่ไม่ซ้ำ", () => {
    const idx = indexMapStatuses(rows);
    expect(idx.sizeByCode.has("101")).toBe(false);
    expect(idx.sizeByCode.get("777")).toBe(41);
  });
  it("ข้ามพื้นที่ที่เป็นศูนย์หรือว่าง", () => {
    const idx = indexMapStatuses([{ room: "201", area: "A", unitstatus: "0", land_space_final: "0" }]);
    expect(idx.sizeByBuildingCode.size).toBe(0);
  });
});

describe("projectCodesFor", () => {
  const rooms = [
    { project: "Olympus City Garden", projectCode: "OLY" },
    { project: "Olympus City Garden", projectCode: "OLY2" },
    { project: "MARINA GOLDEN BAY VICTORIA", projectCode: "MGB" },
    { project: "Love it Wongamat Beach Pattaya - D", projectCode: "LVT" },
    { project: "", projectCode: "" },
  ];

  it("เอาเฉพาะรหัสของโครงการที่ขอมา", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    const got = projectCodesFor(rooms, ["MARINA GOLDEN BAY VICTORIA"]);
    expect(got.codes).toEqual(["MGB"]);
    expect(got.unknown).toEqual([]);
  });

  it("โครงการเดียวที่มีหลายรหัส เอามาครบ", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    expect(projectCodesFor(rooms, ["OLYMPUS"]).codes.sort()).toEqual(["OLY", "OLY2"]);
  });

  it("แปลงชื่อดิบของ Mango เป็นชื่อฝั่ง Booking ก่อนเทียบ", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    expect(projectCodesFor(rooms, ["Project LOVEIT"]).codes).toEqual(["LVT"]);
  });

  it("ตัวพิมพ์กับช่องว่างซ้ำไม่ทำให้หาไม่เจอ", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    expect(projectCodesFor(rooms, ["  marina   golden bay victoria "]).codes).toEqual(["MGB"]);
  });

  it("ชื่อที่ไม่มีใน Mango ต้องฟ้อง ไม่ใช่เงียบแล้วคืนรายการว่าง", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    const got = projectCodesFor(rooms, ["Project HARMONIA"]);
    expect(got.codes).toEqual([]);
    expect(got.unknown).toEqual(["Project HARMONIA"]);
    expect(got.available).toContain("MARINA GOLDEN BAY VICTORIA");
  });

  it("ไม่ระบุโครงการ = ทุกรหัส", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    expect(projectCodesFor(rooms, null).codes.sort()).toEqual(["LVT", "MGB", "OLY", "OLY2"]);
  });

  it("ไม่มีห้องเลยก็ไม่พัง", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    expect(projectCodesFor([], ["OLYMPUS"])).toEqual({ codes: [], matched: [], unknown: ["OLYMPUS"], available: [] });
  });
});

describe("mangoRowsToBooking project filter", () => {
  it("ตัวพิมพ์ไม่ตรงก็ยังกรองเจอ — เดิมเทียบแบบตรงตัวจึงคืนศูนย์แถวเงียบ ๆ", async () => {
    const { mangoRowsToBooking } = await import("./mangoProbe.mjs");
    const preview = [{ Project: "MARINA GOLDEN BAY VICTORIA", Room: "1203", Status: "0" }];
    expect(mangoRowsToBooking(preview, { onlyProjects: ["marina golden bay victoria"] }).rows).toHaveLength(1);
  });
});

describe("ชื่อโครงการที่มีอักขระมองไม่เห็น", () => {
  it("Marina ของ Mango (MG3) แปลเป็นชื่อฝั่ง Booking ได้", async () => {
    const { bookingProjectOf } = await import("./mangoProbe.mjs");
    // Mango (MG3) เรียกสั้น ๆ ว่า "Marina Golden Bay" — Victoria อยู่ที่ชื่อบริษัท
    expect(bookingProjectOf("Marina Golden Bay")).toBe("MARINA GOLDEN BAY VICTORIA");
    expect(bookingProjectOf("Marina Golden Bay Victoria")).toBe("MARINA GOLDEN BAY VICTORIA");
    expect(bookingProjectOf("marina golden bay victoria")).toBe("MARINA GOLDEN BAY VICTORIA");
  });

  it("ช่องว่างไม่ตัดบรรทัดและอักขระความกว้างศูนย์ไม่ทำให้จับคู่พลาด", async () => {
    const { projectCodesFor } = await import("./mangoProbe.mjs");
    const rooms = [{ project: "Marina Golden Bay  Victoria​", projectCode: "MG3P" }];
    const got = projectCodesFor(rooms, ["MARINA GOLDEN BAY VICTORIA"]);
    expect(got.codes).toEqual(["MG3P"]);
    expect(got.unknown).toEqual([]);
  });

  it("กรองแถวของ Marina ได้แม้ชื่อสะกดคนละตัวพิมพ์", async () => {
    const { mangoRowsToBooking } = await import("./mangoProbe.mjs");
    const preview = [{ Project: "Marina Golden Bay Victoria", Room: "1203", Status: "0" }];
    const { rows } = mangoRowsToBooking(preview, { onlyProjects: ["MARINA GOLDEN BAY VICTORIA"] });
    expect(rows).toHaveLength(1);
    expect(rows[0].Project).toBe("MARINA GOLDEN BAY VICTORIA");
  });
});

describe("ชื่อตึกของ Marina", () => {
  it("Mango เรียก VICTORIA ส่วน Booking เก็บเป็น MGB — ต้องแปลงให้จับคู่ได้", async () => {
    const { mangoRowsToBooking } = await import("./mangoProbe.mjs");
    const { rows } = mangoRowsToBooking([{ Project: "Marina Golden Bay", Building: "VICTORIA", Room: "601", Status: "0" }]);
    expect(rows[0]).toMatchObject({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "601" });
  });
});

describe("ชื่อโครงการ Harmonia", () => {
  // Mango เก็บไว้ที่บริษัท MG2 (ซัน ไลท์ 9) และต่อท้ายชื่อด้วยชื่อตึกหนึ่งตึก
  // แต่โครงการเดียวนี้ครอบคลุมทุกตึก เหมือน LOVEIT ที่ชื่อ "... - D"
  it("แปลงชื่อที่ Mango ใช้จริงเป็นชื่อฝั่ง Booking", () => {
    for (const n of [
      "Harmonia City Garden Pattaya -Diamond",
      "HARMONIA CITY GARDEN PATTAYA -DIAMOND",
      "harmonia city garden pattaya  -diamond",
      "Harmonia City Garden Pattaya - Diamond",
      "Harmonia City Garden Pattaya",
    ]) {
      expect(bookingProjectOf(n), n).toBe("HARMONIA");
    }
  });
  it("ไม่ไปกระทบโครงการอื่น", () => {
    expect(bookingProjectOf("Olympus City Garden")).toBe("OLYMPUS");
    expect(bookingProjectOf("City Garden Tower 2621")).toBe("City Garden Tower 2621"); // ยังไม่ได้แมป
    expect(bookingProjectOf("Marina Golden Bay")).toBe("MARINA GOLDEN BAY VICTORIA");
  });
});


describe("analyzeUnits — ราคาสองคอลัมน์ของ Mango", () => {
  // asking_price = ราคาโควตาต่างชาติ (FQ) · asking_price2 = ราคาโควตาไทย (TC/TQ) — ยืนยัน 17 พ.ย. 2026
  it("พา asking_price2 ไปถึงแถวที่ตัวซิงก์ใช้ และแยกจาก asking_price", async () => {
    const { analyzeUnits, mangoRowsToBooking } = await import("./mangoProbe.mjs");
    const units = [
      { pre_event2: "2026001", pre_event: "00102026", pre_des: "Love It Wongamat Beach Pattaya - D", refcode: "LOV", projrunno: "0", unit_style_name: "Main Project", area_code: "0", room: "" },
      { pre_event2: "2026001", pre_event: "00122026", pre_des: "Love It", refcode: "LOV-A101", projrunno: "1", unit_style_name: "1 สตูดิโอ", area_code: "A", area_name: "อาคาร A", room: "101" },
      { pre_event2: "2026001", pre_event: "00132026", pre_des: "Love It", refcode: "LOV-A102", projrunno: "2", unit_style_name: "1 สตูดิโอ", area_code: "A", area_name: "อาคาร A", room: "102" },
    ];
    const pricelist = [
      { pre_event: "00122026", asking_price: "2972580", bottom_price: "2823951", asking_price2: "2651220", active: "Y" },
      { pre_event: "00132026", asking_price: "2972580", bottom_price: "2823951", active: "Y" },            // ไม่มี asking_price2
    ];
    const study = analyzeUnits({ units, pricelist, transaction: [] });
    expect(study.summary.roomsWithPrice).toBe(2);
    expect(study.summary.roomsWithAskingPrice2).toBe(1);
    const { rows } = mangoRowsToBooking(study.preview);
    expect(rows[0]).toMatchObject({ Room: "101", Price: 2972580, ThaiPrice: 2651220 });
    expect(rows[1]).toMatchObject({ Room: "102", Price: 2972580, ThaiPrice: "" });
  });
});
