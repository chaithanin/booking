/**
 * วางแผนล้างแถวสิทธิ์เอเจนซี่ที่ไม่มีผล — ฟังก์ชันบริสุทธิ์ทั้งไฟล์
 * ตัว CLI อยู่ที่ scripts/clean-agency-permissions.mjs
 *
 * ที่มา: โค้ดฝั่งหน้าเว็บรุ่นเก่าสร้าง "สิทธิ์ตั้งต้น" ขึ้นมาเองเมื่อเปิดหน้าจอแล้วไม่เจอข้อมูลในเครื่อง
 * (เอเจนซี่ 8 รายชื่อที่ฝังไว้ × โครงการ loveit/lumina/olympus) แล้วส่งขึ้น API
 * ซึ่งเป็นคำสั่งแทนที่ทั้งตาราง ผลคือฐานข้อมูลมีแถวที่ไม่มีใครเคยตั้ง เซ็นชื่อว่า "System Admin"
 *
 * เซิร์ฟเวอร์ใช้ขอบเขตนี้เฉพาะบัญชีที่ติ๊ก isAgency (ดู scopeRooms) แถวของบัญชีอื่นจึงไม่มีผล
 * แต่เป็นกับดัก: วันไหนติ๊ก Agency ให้ใครสักคน เขาได้สิทธิ์ชุดนั้นทันทีโดยไม่มีใครสั่ง
 */

const key = (v) => String(v ?? "").trim().toLowerCase();

/**
 * @param {Array} users        ผู้ใช้จาก GET /api/users ({ id, isAdmin, isAgency })
 * @param {Array} permissions  แถวสิทธิ์จาก GET /api/admin/agency-permissions
 * @param {{ dropAdminAgencies?: boolean }} opts
 *        dropAdminAgencies — ลบแถวของบัญชีที่เป็นทั้งแอดมินและเอเจนซี่ด้วย
 *        (แอดมินเห็นทุกอย่างอยู่แล้ว สิทธิ์จึงไม่มีผลตราบใดที่ยังเป็นแอดมิน)
 * @returns {{ keep: Array, drop: Array, adminAgencies: string[] }}
 */
export function planAgencyPermissionCleanup(users, permissions, opts = {}) {
  const userList = Array.isArray(users) ? users : [];
  const rows = Array.isArray(permissions) ? permissions : [];
  if (!userList.length) throw new Error("ไม่รู้จักผู้ใช้สักคน จัดประเภทแถวไม่ได้ — หยุดไว้ก่อน ไม่ลบอะไรทั้งนั้น");

  const byId = new Map(userList.map((u) => [key(u?.id), u]));
  const keep = [];
  const drop = [];
  const adminAgencies = new Set();

  for (const row of rows) {
    const id = key(row?.agency_id);
    const user = byId.get(id);
    if (!user) {
      drop.push({ row, reason: "ไม่มีบัญชีนี้ในระบบแล้ว" });
      continue;
    }
    if (!user.isAgency) {
      drop.push({ row, reason: "บัญชีนี้ไม่ได้ติ๊กว่าเป็นเอเจนซี่ สิทธิ์จึงไม่มีผล" });
      continue;
    }
    if (user.isAdmin) {
      adminAgencies.add(id);
      if (opts.dropAdminAgencies) {
        drop.push({ row, reason: "เป็นแอดมินด้วย จึงเห็นทุกอย่างอยู่แล้ว (สั่งลบด้วย DROP_ADMIN_AGENCIES=1)" });
        continue;
      }
    }
    keep.push(row);
  }

  return { keep, drop, adminAgencies: [...adminAgencies] };
}

/** แถวที่ไม่มีใครตั้งเอง แต่โค้ดรุ่นเก่าสร้างขึ้น — ดูจากลายเซ็น */
export const looksGenerated = (row) => key(row?.assigned_by) === "system admin";

/** สรุปเป็นบรรทัดอ่านง่าย: "anna — loveit, lumina, olympus" */
export function groupByAgency(rows) {
  const map = new Map();
  for (const r of rows ?? []) {
    const id = String(r?.agency_id ?? "");
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(String(r?.project_id ?? ""));
  }
  return [...map].map(([agency, projects]) => ({ agency, projects: projects.sort() })).sort((a, b) => a.agency.localeCompare(b.agency));
}
