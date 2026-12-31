/**
 * บัญชีเอเจนซี่ที่ Booking ส่งให้ Agency Care (Integration API: /agency-users) — ส่วนที่ไม่ต้องใช้ฐานข้อมูล
 *
 * Booking ไม่มีตาราง Agency "เอเจนซี่" คือบัญชีผู้ใช้ที่ติ๊ก isAgency และผูก `agencyCode` ซึ่งเป็น
 * Agency.code ของ Agency Care (ต้นทางของข้อมูล Agency) ที่นี่จึงส่งเฉพาะบัญชีที่ผูกรหัสแล้วเท่านั้น
 * และไม่ส่งสิ่งที่ไม่จำเป็น: ไม่มีรหัสผ่าน อีเมล เบอร์ ข้อมูลลูกค้า หรือใบเสนอราคา
 */

export const MAX_AGENCY_CODE_LENGTH = 64;

/** รหัสเอเจนซี่จากแบบฟอร์มผู้ดูแล: ตัดช่องว่าง ว่าง = ยังไม่ผูก (null) ไม่ถูกรูปแบบ = ข้อผิดพลาด */
export function normalizeAgencyCode(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, error: "agencyCode must be text" };
  const v = raw.trim();
  if (!v) return { ok: true, value: null };
  if (v.length > MAX_AGENCY_CODE_LENGTH) return { ok: false, error: `agencyCode must be at most ${MAX_AGENCY_CODE_LENGTH} characters` };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(v)) return { ok: false, error: "agencyCode must not contain control characters" };
  return { ok: true, value: v };
}

export interface AgencyUserRow { id: string; name: string; agencyCode: string | null; updatedAt: Date; suspendedAt?: Date | null }
export interface PermissionRow { agencyId: string; projectId: string; status: string; updatedAt: Date }
export interface ProjectRow { code: string; name: string; status: string }
/** รายการโครงการแบบมีคีย์สั้น (PROJECTS_LIST ใน routes/agency.ts) — สิทธิ์เอเจนซี่อ้างด้วยคีย์นี้ ไม่ใช่ Project.code */
export interface ProjectKeyEntry { id: string; name: string }

export interface AgencyUserProject {
  /** คีย์สั้นที่ใช้ในตารางสิทธิ์เอเจนซี่ (เช่น loveit) */
  key: string;
  /** Project.code ของ Booking — null ถ้าจับคู่กับโครงการในระบบไม่ได้ */
  code: string | null;
  name: string;
  status: string;
}

export interface AgencyUserOut {
  userId: string;
  name: string;
  agencyCode: string;
  /** false = ถูกระงับชั่วคราว (C-07) */
  active: boolean;
  status: "active" | "suspended";
  suspendedAt: string | null;
  updatedAt: string;
  projects: AgencyUserProject[];
}

const lc = (s: string) => s.trim().toLowerCase();

/** สิทธิ์ใช้คีย์สั้น → ชื่อโครงการ → แถว Project (จับคู่ด้วยชื่อ ไม่สนตัวพิมพ์) */
export function resolvePermissionProject(key: string, keyList: ProjectKeyEntry[], projects: ProjectRow[]): AgencyUserProject {
  const entry = keyList.find((e) => lc(e.id) === lc(key));
  const name = entry?.name ?? key;
  const row = projects.find((p) => lc(p.name) === lc(name)) ?? projects.find((p) => lc(p.code) === lc(key));
  return { key, code: row?.code ?? null, name: row?.name ?? name, status: row?.status ?? "unknown" };
}

/**
 * บัญชีหนึ่งรายการ — `active` = ใช้งานได้ (false = ถูกระงับชั่วคราว) · บัญชีที่ถูกลบหายจากรายการ
 * โครงการ = สิทธิ์ที่ status = active เท่านั้น เรียงตามคีย์ เพื่อให้ผลคงที่ระหว่างการเรียก
 */
export function agencyUserOut(user: AgencyUserRow, permissions: PermissionRow[], keyList: ProjectKeyEntry[], projects: ProjectRow[]): AgencyUserOut | null {
  const code = user.agencyCode?.trim();
  if (!code) return null;
  const mine = permissions.filter((p) => lc(p.agencyId) === lc(user.id) && p.status === "active").sort((a, b) => a.projectId.localeCompare(b.projectId));
  const latest = [user.updatedAt, ...mine.map((p) => p.updatedAt)].reduce((a, b) => (b > a ? b : a));
  return {
    userId: user.id,
    name: user.name,
    agencyCode: code,
    active: !user.suspendedAt,
    status: user.suspendedAt ? "suspended" : "active",
    suspendedAt: user.suspendedAt ? user.suspendedAt.toISOString() : null,
    updatedAt: latest.toISOString(),
    projects: mine.map((p) => resolvePermissionProject(p.projectId, keyList, projects)),
  };
}
