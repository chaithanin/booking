import { describe, expect, it } from "vitest";
import { ALL_FUNCTIONS, FUNCTION_IDS, PERMISSION_TEMPLATES, buildProjectCatalog, filterRoomsByUserPermission, permissionProjectIdOf, summarizePermissions } from "./userPermission";
import type { Room } from "../types";

const room = (o: Partial<Room>): Room => ({ Project: "", Building: "", Floor: "", Room: "", Status: "Available", Size: "", View: "", Price: 0, Type: "", LastUpdate: "", Note: "", ...o } as Room);

describe("permission catalog", () => {
  it("has unique function ids and every template only uses known ids", () => {
    expect(new Set(ALL_FUNCTIONS.map((f) => f.id)).size).toBe(ALL_FUNCTIONS.length);
    for (const [name, t] of Object.entries(PERMISSION_TEMPLATES)) {
      expect(t.name).toBe(name);
      expect(t.description.length).toBeGreaterThan(5);
      for (const id of Object.keys(t.functions)) expect(FUNCTION_IDS.has(id), `${name}: ${id}`).toBe(true);
    }
  });
  it("orders templates from least to most privileged sensibly", () => {
    const n = (name: string) => Object.values(PERMISSION_TEMPLATES[name].functions).filter(Boolean).length;
    expect(n("Read Only")).toBeLessThan(n("Sales"));
    expect(n("Sales")).toBeLessThan(n("Senior Sales"));
    expect(n("Senior Sales")).toBeLessThan(n("Closer"));
    expect(n("Manager")).toBeLessThan(n("Admin"));
    expect(n("Admin")).toBe(ALL_FUNCTIONS.length);
    expect(PERMISSION_TEMPLATES.Sales.functions["quotation.discount"]).toBeUndefined();
    expect(PERMISSION_TEMPLATES.Closer.functions["quotation.approve"]).toBe(true);
    expect(PERMISSION_TEMPLATES.Manager.functions["admin.users"]).toBeUndefined();
  });
});

describe("permissionProjectIdOf / catalog", () => {
  it("maps rooms to permission project ids", () => {
    expect(permissionProjectIdOf(room({ Project: "Project LOVEIT", Building: "A", Room: "A301" }))).toBe("loveit");
    expect(permissionProjectIdOf(room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" }))).toBe("marina");
    expect(permissionProjectIdOf(room({ Project: "OLYMPUS", Building: "APOLLO", Room: "A101" }))).toBe("olympus");
    expect(permissionProjectIdOf(room({ Project: "HARMONIA CITY GARDEN", Building: "DIAMOND", Room: "D209" }))).toBe("harmonia");
    expect(permissionProjectIdOf(room({ Project: "Project LUMINA", Building: "LUMINA", Room: "L10" }))).toBe("lumina");
    expect(permissionProjectIdOf(room({ Project: "CITY GARDEN TOWER", Building: "TOWER", Room: "1304" }))).toBe("cgt");
    expect(permissionProjectIdOf(room({ Project: "Paradise Ocean View", Building: "POV", Room: "407" }))).toBe("paradise ocean view");
  });
  it("builds the project catalog with buildings and counts", () => {
    const cat = buildProjectCatalog([
      room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" }), room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1002" }),
      room({ Project: "Project LOVEIT", Building: "A", Room: "A301" }), room({ Project: "Project LOVEIT", Building: "B", Room: "B301" }),
      room({ Project: "The Cloud Pattaya", Building: "THE CLOUD", Room: "308" }),
    ]);
    expect(cat.map((c) => c.id)).toEqual(["marina", "loveit", "the cloud pattaya"]);
    expect(cat[0]).toMatchObject({ label: "MARINA GOLDEN BAY VICTORIA", rooms: 2, buildings: [{ name: "MGB", rooms: 2 }] });
    expect(cat[1].buildings.map((b) => b.name)).toEqual(["A", "B"]);
  });
});

describe("filterRoomsByUserPermission", () => {
  const rooms = [
    room({ Project: "Project LOVEIT", Building: "A", Room: "A301" }), room({ Project: "Project LOVEIT", Building: "C", Room: "C301" }),
    room({ Project: "MARINA GOLDEN BAY VICTORIA", Building: "MGB", Room: "1001" }), room({ Project: "HARMONIA CITY GARDEN", Building: "APUS", Room: "A101" }),
  ];
  it("hides disabled projects and buildings on every tab, allows unconfigured projects", () => {
    const cfg = { user_id: "u", functions: {}, projects: { loveit: { enabled: true, buildings: { C: false } }, marina: { enabled: false, buildings: {} } } };
    expect(filterRoomsByUserPermission(rooms, cfg, "ALL").map((r) => r.Room)).toEqual(["A301", "A101"]);
    expect(filterRoomsByUserPermission(rooms, cfg, "loveit").map((r) => r.Room)).toEqual(["A301", "A101"]);
    expect(filterRoomsByUserPermission(rooms, cfg, "marina")).toEqual([]);
    expect(filterRoomsByUserPermission(rooms, null, "ALL")).toHaveLength(4);
  });
  it("summarizes effective permissions", () => {
    const s = summarizePermissions({ user_id: "u", functions: { ...PERMISSION_TEMPLATES.Sales.functions, "legacy.fn": true }, projects: { marina: { enabled: false, buildings: {} } } }, buildProjectCatalog(rooms));
    expect(s.functions).toBe(Object.keys(PERMISSION_TEMPLATES.Sales.functions).length);
    expect(s.projects.find((p) => p.id === "marina")?.access).toBe(false);
    expect(s.unknownFunctions).toEqual(["legacy.fn"]);
  });
});
