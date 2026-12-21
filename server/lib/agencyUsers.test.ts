import { describe, expect, it } from "vitest";
import { MAX_AGENCY_CODE_LENGTH, agencyUserOut, normalizeAgencyCode, resolvePermissionProject } from "./agencyUsers";

const keyList = [{ id: "loveit", name: "Project LOVEIT" }, { id: "marina", name: "MARINA GOLDEN BAY VICTORIA" }];
const projects = [
  { code: "LOVEIT", name: "Project LOVEIT", status: "active" },
  { code: "MGB", name: "Marina Golden Bay Victoria", status: "active" },
];
const t = (s: string) => new Date(s);

describe("normalizeAgencyCode", () => {
  it("trims, and treats empty or missing as 'not linked'", () => {
    expect(normalizeAgencyCode(" AG-0123 ")).toEqual({ ok: true, value: "AG-0123" });
    expect(normalizeAgencyCode("")).toEqual({ ok: true, value: null });
    expect(normalizeAgencyCode("   ")).toEqual({ ok: true, value: null });
    expect(normalizeAgencyCode(undefined)).toEqual({ ok: true, value: null });
    expect(normalizeAgencyCode(null)).toEqual({ ok: true, value: null });
  });
  it("keeps the case and any text an Agency Care code may use", () => {
    expect(normalizeAgencyCode("ag-01/ก")).toEqual({ ok: true, value: "ag-01/ก" });
  });
  it("refuses non-text, over-long and control characters", () => {
    expect(normalizeAgencyCode(5).ok).toBe(false);
    expect(normalizeAgencyCode({}).ok).toBe(false);
    expect(normalizeAgencyCode("x".repeat(MAX_AGENCY_CODE_LENGTH + 1)).ok).toBe(false);
    expect(normalizeAgencyCode("x".repeat(MAX_AGENCY_CODE_LENGTH)).ok).toBe(true);
    expect(normalizeAgencyCode("a\nb").ok).toBe(false);
    expect(normalizeAgencyCode("a\u0000b").ok).toBe(false);
  });
});

describe("resolvePermissionProject", () => {
  it("maps the short permission key to the Booking project by name, ignoring case", () => {
    expect(resolvePermissionProject("marina", keyList, projects)).toEqual({ key: "marina", code: "MGB", name: "Marina Golden Bay Victoria", status: "active" });
    expect(resolvePermissionProject("LOVEIT", keyList, projects)).toEqual({ key: "LOVEIT", code: "LOVEIT", name: "Project LOVEIT", status: "active" });
  });
  it("says so when a permission names a project Booking has no row for — never invents a code", () => {
    expect(resolvePermissionProject("olympus", [{ id: "olympus", name: "OLYMPUS CITY GARDEN" }], projects)).toEqual({ key: "olympus", code: null, name: "OLYMPUS CITY GARDEN", status: "unknown" });
    expect(resolvePermissionProject("zzz", keyList, projects)).toEqual({ key: "zzz", code: null, name: "zzz", status: "unknown" });
  });
  it("falls back to a key that is itself a project code", () => {
    expect(resolvePermissionProject("mgb", keyList, projects).code).toBe("MGB");
  });
});

describe("agencyUserOut", () => {
  const user = { id: "agency_a", name: "Agency A", agencyCode: "AG-1", updatedAt: t("2026-12-01T00:00:00Z") };
  const perms = [
    { agencyId: "agency_a", projectId: "marina", status: "active", updatedAt: t("2026-12-05T00:00:00Z") },
    { agencyId: "agency_a", projectId: "loveit", status: "active", updatedAt: t("2026-12-02T00:00:00Z") },
    { agencyId: "agency_a", projectId: "olympus", status: "suspended", updatedAt: t("2026-12-09T00:00:00Z") },
    { agencyId: "someone_else", projectId: "loveit", status: "active", updatedAt: t("2026-12-10T00:00:00Z") },
  ];

  it("lists only this account's active projects, in a stable order", () => {
    const out = agencyUserOut(user, perms, keyList, projects)!;
    expect(out.projects.map((p) => p.key)).toEqual(["loveit", "marina"]);
    expect(out).toMatchObject({ userId: "agency_a", name: "Agency A", agencyCode: "AG-1", active: true });
  });

  it("updatedAt is the newest change among the account and the permissions it reports", () => {
    expect(agencyUserOut(user, perms, keyList, projects)!.updatedAt).toBe("2026-12-05T00:00:00.000Z");
  });

  it("matches permission rows to the account regardless of case (permissions are stored lower-case)", () => {
    const out = agencyUserOut({ ...user, id: "Agency_A" }, perms, keyList, projects)!;
    expect(out.projects).toHaveLength(2);
  });

  it("is null for an account with no agency code, so it is never sent", () => {
    expect(agencyUserOut({ ...user, agencyCode: null }, perms, keyList, projects)).toBeNull();
    expect(agencyUserOut({ ...user, agencyCode: "  " }, perms, keyList, projects)).toBeNull();
  });

  it("reports a suspended account as inactive with the time it was suspended (C-07)", () => {
    expect(agencyUserOut(user, perms, keyList, projects)).toMatchObject({ active: true, status: "active", suspendedAt: null });
    const at = t("2026-12-21T03:00:00Z");
    expect(agencyUserOut({ ...user, suspendedAt: at }, perms, keyList, projects)).toMatchObject({ active: false, status: "suspended", suspendedAt: "2026-12-21T03:00:00.000Z" });
  });

  it("carries nothing but what Agency Care needs", () => {
    const out = agencyUserOut(user, perms, keyList, projects)!;
    expect(Object.keys(out).sort()).toEqual(["active", "agencyCode", "name", "projects", "status", "suspendedAt", "updatedAt", "userId"]);
    expect(JSON.stringify(out)).not.toMatch(/password|hash|email|phone/i);
  });
});
