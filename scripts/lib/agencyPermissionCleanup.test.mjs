import { describe, expect, it } from "vitest";
import { groupByAgency, looksGenerated, planAgencyPermissionCleanup } from "./agencyPermissionCleanup.mjs";

const users = [
  { id: "admin", isAdmin: true, isAgency: false },
  { id: "risingstar", isAdmin: false, isAgency: true },
  { id: "acc", isAdmin: true, isAgency: true },
  { id: "anna", isAdmin: false, isAgency: false },
];

const row = (agency, project, by = "System Admin") => ({
  id: `${agency}_${project}`, agency_id: agency, project_id: project, status: "active", assigned_by: by,
});

const rows = [
  row("risingstar", "loveit"),
  row("risingstar", "lumina"),
  row("acc", "loveit"),
  row("anna", "loveit"),
  row("anna", "olympus"),
  row("ghost", "loveit"),
];

describe("planAgencyPermissionCleanup", () => {
  it("เก็บเฉพาะแถวของบัญชีที่ติ๊กว่าเป็นเอเจนซี่", () => {
    const { keep } = planAgencyPermissionCleanup(users, rows);
    expect(keep.map((r) => r.id)).toEqual(["risingstar_loveit", "risingstar_lumina", "acc_loveit"]);
  });

  it("บอกเหตุผลที่ลบเป็นรายแถว", () => {
    const { drop } = planAgencyPermissionCleanup(users, rows);
    expect(drop.map((d) => [d.row.id, d.reason])).toEqual([
      ["anna_loveit", "บัญชีนี้ไม่ได้ติ๊กว่าเป็นเอเจนซี่ สิทธิ์จึงไม่มีผล"],
      ["anna_olympus", "บัญชีนี้ไม่ได้ติ๊กว่าเป็นเอเจนซี่ สิทธิ์จึงไม่มีผล"],
      ["ghost_loveit", "ไม่มีบัญชีนี้ในระบบแล้ว"],
    ]);
  });

  it("บัญชีที่เป็นทั้งแอดมินและเอเจนซี่ เก็บไว้เป็นค่าเริ่มต้น แต่ต้องบอกให้รู้", () => {
    const got = planAgencyPermissionCleanup(users, rows);
    expect(got.adminAgencies).toEqual(["acc"]);
    expect(got.keep.some((r) => r.agency_id === "acc")).toBe(true);
  });

  it("สั่งลบแถวของแอดมินที่เป็นเอเจนซี่ได้", () => {
    const got = planAgencyPermissionCleanup(users, rows, { dropAdminAgencies: true });
    expect(got.keep.map((r) => r.id)).toEqual(["risingstar_loveit", "risingstar_lumina"]);
    expect(got.drop.map((d) => d.row.id)).toContain("acc_loveit");
  });

  it("ตัวพิมพ์ของชื่อบัญชีไม่ทำให้จัดประเภทพลาด", () => {
    const { keep } = planAgencyPermissionCleanup(users, [row("RisingStar", "loveit")]);
    expect(keep).toHaveLength(1);
  });

  it("ไม่รู้จักผู้ใช้เลย ต้องหยุด ไม่ใช่ลบทิ้งทั้งตาราง", () => {
    expect(() => planAgencyPermissionCleanup([], rows)).toThrow();
  });

  it("ไม่มีแถวสิทธิ์เลยก็ไม่พัง", () => {
    expect(planAgencyPermissionCleanup(users, [])).toEqual({ keep: [], drop: [], adminAgencies: [] });
  });
});

describe("looksGenerated", () => {
  it("จับลายเซ็นของแถวที่โค้ดรุ่นเก่าสร้างขึ้น", () => {
    expect(looksGenerated(row("anna", "loveit"))).toBe(true);
    expect(looksGenerated(row("anna", "loveit", "Yigal"))).toBe(false);
  });
});

describe("groupByAgency", () => {
  it("รวมโครงการของแต่ละเอเจนซี่ เรียงชื่อ", () => {
    expect(groupByAgency([row("b", "lumina"), row("a", "olympus"), row("a", "loveit")])).toEqual([
      { agency: "a", projects: ["loveit", "olympus"] },
      { agency: "b", projects: ["lumina"] },
    ]);
  });
});
