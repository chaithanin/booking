/**
 * คำนวณตารางสิทธิ์เอเจนซี่ชุดใหม่ — ฟังก์ชันบริสุทธิ์ทั้งไฟล์ ตัวหน้าจออยู่ที่ components/AgencyPermissionManager
 *
 * ทำไมต้องแยกออกมา: ปลายทาง POST /api/admin/agency-permissions **แทนที่ทั้งตาราง**
 * (ลบทิ้งแล้วสร้างใหม่จากรายการที่ส่งไป) ส่งรายการที่ขาดไปแถวเดียวก็เท่ากับถอนสิทธิ์เอเจนซี่รายนั้น
 * ตรรกะที่ประกอบรายการจึงต้องเขียนเทสคุมได้ ไม่ใช่ซ่อนอยู่ใน event handler
 */
import type { AgencyProjectPermission, ProjectActionPermission, UnitVisibilityConfig } from '../services/agencyPermission';
import type { ProjectCatalogEntry } from '../services/userPermission';

export interface AssignInput {
  roles: ProjectActionPermission[];
  visibility: UnitVisibilityConfig;
  /** ชื่อผู้ที่กดบันทึก — เก็บไว้ดูย้อนหลังว่าใครให้สิทธิ์ */
  assignedBy: string;
  /** เวลาที่บันทึก (ใส่เองได้เพื่อให้เทสคงที่) */
  now?: string;
}

const permId = (agencyId: string, projectId: string) => `${agencyId}_${projectId}`;
const stamp = (input: AssignInput) => input.now ?? new Date().toISOString();

function makeRow(
  existing: AgencyProjectPermission | undefined,
  agencyId: string,
  projectId: string,
  input: AssignInput,
  status: 'active' | 'disabled',
): AgencyProjectPermission {
  const at = stamp(input);
  return {
    id: permId(agencyId, projectId),
    agency_id: agencyId,
    project_id: projectId,
    status,
    // วันที่สร้างของเดิมต้องไม่ถูกรีเซ็ตทุกครั้งที่แก้ ไม่งั้นดูไม่ออกว่าให้สิทธิ์มาตั้งแต่เมื่อไหร่
    created_at: existing?.created_at ?? at,
    updated_at: at,
    assigned_by: input.assignedBy,
    roles: [...input.roles],
    unit_visibility: { ...input.visibility },
  };
}

/**
 * ตั้งสิทธิ์ของเอเจนซี่รายหนึ่งใหม่ทั้งหมด
 * โครงการที่ไม่ได้เลือกจะหายไปจากตาราง (= ถอนสิทธิ์) ส่วนเอเจนซี่รายอื่นไม่ถูกแตะ
 */
export function assignProjects(
  perms: AgencyProjectPermission[],
  agencyId: string,
  projectIds: string[],
  input: AssignInput,
): AgencyProjectPermission[] {
  const mine = new Map((perms ?? []).filter((p) => p.agency_id === agencyId).map((p) => [p.project_id, p]));
  const others = (perms ?? []).filter((p) => p.agency_id !== agencyId);
  const wanted = [...new Set(projectIds.filter(Boolean))];
  return [...others, ...wanted.map((projectId) => makeRow(mine.get(projectId), agencyId, projectId, input, 'active'))];
}

/** เปิด/ปิดโครงการเดียวของเอเจนซี่รายหนึ่ง — ไม่แตะสิทธิ์ย่อยหรือขอบเขตที่ตั้งไว้แล้ว */
export function toggleProject(
  perms: AgencyProjectPermission[],
  agencyId: string,
  projectId: string,
  input: AssignInput,
): AgencyProjectPermission[] {
  const list = perms ?? [];
  const existing = list.find((p) => p.agency_id === agencyId && p.project_id === projectId);
  if (!existing) return [...list, makeRow(undefined, agencyId, projectId, input, 'active')];
  const flipped: AgencyProjectPermission = {
    ...existing,
    status: existing.status === 'active' ? 'disabled' : 'active',
    updated_at: stamp(input),
    assigned_by: input.assignedBy,
  };
  return list.map((p) => (p.id === existing.id ? flipped : p));
}

/**
 * ให้สิทธิ์ชุดเดียวกันกับหลายเอเจนซี่พร้อมกัน
 * ต่างจาก assignProjects ตรงที่ **ไม่ถอน** โครงการเดิมที่ไม่ได้เลือก — เป็นการเพิ่ม ไม่ใช่เขียนทับทั้งราย
 */
export function bulkAssign(
  perms: AgencyProjectPermission[],
  agencyIds: string[],
  projectIds: string[],
  input: AssignInput,
): AgencyProjectPermission[] {
  let out = perms ?? [];
  for (const agencyId of [...new Set(agencyIds.filter(Boolean))]) {
    for (const projectId of [...new Set(projectIds.filter(Boolean))]) {
      const existing = out.find((p) => p.agency_id === agencyId && p.project_id === projectId);
      const row = makeRow(existing, agencyId, projectId, input, 'active');
      out = existing ? out.map((p) => (p.id === existing.id ? row : p)) : [...out, row];
    }
  }
  return out;
}

/** ตึกที่มีอยู่จริงในโครงการที่เลือก — รวมกันแล้วไม่ซ้ำ เรียงตามชื่อ */
export function buildingsFor(catalog: ProjectCatalogEntry[], projectIds: string[]): string[] {
  const want = new Set(projectIds);
  const names = new Set<string>();
  for (const entry of catalog ?? []) {
    if (!want.has(entry.id)) continue;
    for (const b of entry.buildings ?? []) if (b.name) names.add(b.name);
  }
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/**
 * ตึกที่เลือกไว้แต่ไม่มีอยู่ในโครงการที่เลือก
 *
 * เซิร์ฟเวอร์ตัดสินขอบเขตด้วยชื่อตึกตรงๆ ถ้าเลือกตึกที่ไม่มีในโครงการนั้น เอเจนซี่จะไม่เห็นห้องเลยสักห้อง
 * โดยที่หน้าจอยังขึ้นว่า "ให้สิทธิ์แล้ว"
 */
export function strandedBuildings(catalog: ProjectCatalogEntry[], projectIds: string[], allowed: string[]): string[] {
  if (!allowed?.length) return [];
  const real = new Set(buildingsFor(catalog, projectIds).map((b) => b.toUpperCase()));
  return allowed.filter((b) => !real.has(String(b).toUpperCase()));
}
