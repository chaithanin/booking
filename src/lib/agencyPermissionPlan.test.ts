import { describe, expect, it } from 'vitest';
import { assignProjects, bulkAssign, buildingsFor, strandedBuildings, toggleProject, type AssignInput } from './agencyPermissionPlan';
import type { AgencyProjectPermission } from '../services/agencyPermission';

const NOW = '2026-10-22T00:00:00.000Z';
const input: AssignInput = { roles: ['view', 'download'], visibility: { mode: 'ALL' }, assignedBy: 'admin', now: NOW };

const row = (agency: string, project: string, over: Partial<AgencyProjectPermission> = {}): AgencyProjectPermission => ({
  id: `${agency}_${project}`,
  agency_id: agency,
  project_id: project,
  status: 'active',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  assigned_by: 'someone',
  roles: ['view'],
  unit_visibility: { mode: 'ALL' },
  ...over,
});

const catalog = [
  { id: 'loveit', label: 'Project LOVEIT', rooms: 731, buildings: [{ name: 'D', rooms: 200 }, { name: 'A', rooms: 190 }] },
  { id: 'olympus', label: 'OLYMPUS', rooms: 400, buildings: [{ name: 'APOLLO', rooms: 100 }] },
];

describe('assignProjects', () => {
  it('ถอนโครงการที่ไม่ได้เลือกออกจากเอเจนซี่รายนั้น', () => {
    const got = assignProjects([row('anna', 'loveit'), row('anna', 'marina')], 'anna', ['loveit'], input);
    expect(got.map((p) => p.project_id)).toEqual(['loveit']);
  });

  it('ไม่แตะเอเจนซี่รายอื่น', () => {
    const other = row('dee', 'marina');
    const got = assignProjects([other, row('anna', 'loveit')], 'anna', [], input);
    expect(got).toEqual([other]);
  });

  it('เก็บวันที่สร้างเดิมไว้ แต่ปรับวันที่แก้และผู้ให้สิทธิ์', () => {
    const [got] = assignProjects([row('anna', 'loveit')], 'anna', ['loveit'], input);
    expect(got.created_at).toBe('2026-01-01T00:00:00.000Z');
    expect(got.updated_at).toBe(NOW);
    expect(got.assigned_by).toBe('admin');
    expect(got.roles).toEqual(['view', 'download']);
  });

  it('โครงการซ้ำในรายการที่เลือก ไม่ทำให้ได้แถวซ้ำ', () => {
    expect(assignProjects([], 'anna', ['loveit', 'loveit'], input)).toHaveLength(1);
  });

  it('คัดลอก roles กับขอบเขต ไม่ได้อ้างอิงตัวเดียวกัน', () => {
    const [got] = assignProjects([], 'anna', ['loveit'], input);
    expect(got.roles).not.toBe(input.roles);
    expect(got.unit_visibility).not.toBe(input.visibility);
  });
});

describe('toggleProject', () => {
  it('ยังไม่มีแถว = เพิ่มแถวใหม่แบบเปิดใช้', () => {
    const got = toggleProject([], 'anna', 'loveit', input);
    expect(got).toHaveLength(1);
    expect(got[0].status).toBe('active');
  });

  it('มีอยู่แล้วก็สลับสถานะ โดยไม่ล้างสิทธิ์ย่อยที่ตั้งไว้', () => {
    const existing = row('anna', 'loveit', { roles: ['view', 'reserve'], unit_visibility: { mode: 'AVAILABLE_ONLY' } });
    const [got] = toggleProject([existing], 'anna', 'loveit', input);
    expect(got.status).toBe('disabled');
    expect(got.roles).toEqual(['view', 'reserve']);
    expect(got.unit_visibility).toEqual({ mode: 'AVAILABLE_ONLY' });
  });

  it('สลับกลับมาเปิดได้', () => {
    const [got] = toggleProject([row('anna', 'loveit', { status: 'disabled' })], 'anna', 'loveit', input);
    expect(got.status).toBe('active');
  });
});

describe('bulkAssign', () => {
  it('ให้หลายเอเจนซี่หลายโครงการพร้อมกัน', () => {
    const got = bulkAssign([], ['anna', 'dee'], ['loveit', 'marina'], input);
    expect(got).toHaveLength(4);
    expect(new Set(got.map((p) => p.id))).toEqual(new Set(['anna_loveit', 'anna_marina', 'dee_loveit', 'dee_marina']));
  });

  it('ไม่ถอนโครงการเดิมที่ไม่ได้เลือก — ต่างจาก assignProjects', () => {
    const got = bulkAssign([row('anna', 'olympus')], ['anna'], ['loveit'], input);
    expect(got.map((p) => p.project_id).sort()).toEqual(['loveit', 'olympus']);
  });

  it('ทับแถวเดิมแทนการเพิ่มซ้ำ', () => {
    const got = bulkAssign([row('anna', 'loveit', { status: 'disabled' })], ['anna'], ['loveit'], input);
    expect(got).toHaveLength(1);
    expect(got[0].status).toBe('active');
    expect(got[0].created_at).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('buildingsFor', () => {
  it('รวมตึกของโครงการที่เลือก เรียงชื่อ ไม่ซ้ำ', () => {
    expect(buildingsFor(catalog, ['loveit'])).toEqual(['A', 'D']);
    expect(buildingsFor(catalog, ['loveit', 'olympus'])).toEqual(['A', 'APOLLO', 'D']);
  });

  it('ไม่ได้เลือกโครงการ = ไม่มีตึกให้เลือก', () => {
    expect(buildingsFor(catalog, [])).toEqual([]);
  });
});

describe('strandedBuildings', () => {
  it('จับตึกที่เลือกไว้แต่ไม่มีในโครงการที่เลือก', () => {
    expect(strandedBuildings(catalog, ['olympus'], ['A', 'APOLLO'])).toEqual(['A']);
  });

  it('ไม่ได้จำกัดตึก = ไม่มีอะไรค้าง', () => {
    expect(strandedBuildings(catalog, ['olympus'], [])).toEqual([]);
  });

  it('ตัวพิมพ์ไม่ทำให้เข้าใจผิด', () => {
    expect(strandedBuildings(catalog, ['olympus'], ['apollo'])).toEqual([]);
  });
});
