/**
 * แปลนยูนิต (unit plan) ของโครงการที่ไม่มีตารางแปลนฝังไว้ — ภาพจาก Sales Kit ของแต่ละโครงการ
 * วางที่ public/<FOLDER>/U-*.jpg
 *
 * เลือกแปลนจาก "ขนาดห้อง (ตร.ม.)" เพราะ Sales Kit ระบุแปลนด้วยขนาดเป็นหลัก
 * (ชื่อ Type ในข้อมูลห้องของแต่ละโครงการไม่เหมือนกัน) แล้วใช้ Type ช่วยกันพลาดเท่านั้น
 * ถ้าขนาดไม่ตรงกับแปลนใดภายในค่าคลาดเคลื่อน หรือใกล้สองแปลนเท่ากัน จะไม่คืนรูป — ไม่เดา
 * เพราะแปลนผิดแบบทำให้ลูกค้าเข้าใจห้องผิด
 */
export type UnitPlan = {
  file: string;
  /** ขนาด (ตร.ม.) ที่แปลนนี้ใช้ได้ — หนึ่งหน้าอาจมีหลายขนาด (เช่น Type A/B ขนาดต่างกันเล็กน้อย) */
  sqm: number[];
  /** จำนวนห้องนอน (0 = สตูดิโอ) ใช้กันพลาดเมื่อ Type ของห้องบอกจำนวนห้องนอนไว้ ไม่ระบุ = ไม่ตรวจ */
  beds?: number;
  /** แปลนห้องมุม — ใช้ตัดสินเมื่อสองแปลนขนาดเท่ากัน */
  corner?: boolean;
};

export type ProjectUnitPlanSet = {
  match: string[];
  folder: string;
  /** ค่าคลาดเคลื่อนของขนาด (ตร.ม.) ที่ยอมรับ */
  tolerance: number;
  plans: UnitPlan[];
};

export const PROJECT_UNIT_PLAN_SETS: ProjectUnitPlanSet[] = [
  {
    match: ["TOWER", "CGT"],
    folder: "TOWER",
    tolerance: 1.5,
    plans: [
      { file: "U-Studio-24.jpg", sqm: [24], beds: 0 },
      { file: "U-1BR-35.jpg", sqm: [35], beds: 1 },
      { file: "U-1BR-44.jpg", sqm: [44], beds: 1 },
      { file: "U-2BR-70.jpg", sqm: [70], beds: 2 },
      { file: "U-2BR-79.jpg", sqm: [79], beds: 2 },
    ],
  },
  {
    match: ["PRATUMNAK"],
    folder: "PRATUMNAK",
    tolerance: 0.6,
    plans: [
      { file: "U-Studio.jpg", sqm: [26.57], beds: 0 },
      { file: "U-1BR.jpg", sqm: [32.31], beds: 1 },
      { file: "U-1BR-Corner.jpg", sqm: [32.31], beds: 1, corner: true },
      { file: "U-1BR-39.jpg", sqm: [39.16], beds: 1 },
      { file: "U-1BR-59.jpg", sqm: [59.37], beds: 1 },
      { file: "U-2BR.jpg", sqm: [63.85], beds: 2 },
    ],
  },
  {
    match: ["THE CLOUD", "CLOUD PATTAYA"],
    folder: "CLOUD",
    tolerance: 0.6,
    plans: [
      { file: "U-Studio-1BR-25-26.jpg", sqm: [25, 26] },
      { file: "U-1BR-35.jpg", sqm: [35], beds: 1 },
      { file: "U-1BR-49.jpg", sqm: [49], beds: 1 },
      { file: "U-1BR-55.jpg", sqm: [55], beds: 1 },
      { file: "U-2BR-48.jpg", sqm: [48], beds: 2 },
      { file: "U-2BR-53.jpg", sqm: [53], beds: 2 },
      { file: "U-2BR-65.jpg", sqm: [65], beds: 2 },
      { file: "U-Duplex-76.jpg", sqm: [76] },
      { file: "U-Duplex-A-117.jpg", sqm: [117] },
      { file: "U-Duplex-B-110.jpg", sqm: [110] },
    ],
  },
  {
    match: ["TROPICANA"],
    folder: "TROPICANA",
    tolerance: 0.6,
    plans: [
      { file: "U-Studio.jpg", sqm: [23.4, 26.9], beds: 0 },
      { file: "U-1BR-33.jpg", sqm: [33.27], beds: 1 },
      { file: "U-1BR-39.jpg", sqm: [38.63], beds: 1 },
      { file: "U-1BR-41-39.jpg", sqm: [41, 39], beds: 1 },
      { file: "U-1BR-44.jpg", sqm: [44.39], beds: 1 },
      { file: "U-1BR-48.jpg", sqm: [48], beds: 1 },
      { file: "U-1BR-49.jpg", sqm: [49], beds: 1 },
      { file: "U-2BR-75.jpg", sqm: [75], beds: 2 },
      { file: "U-2BR-77.jpg", sqm: [77], beds: 2 },
    ],
  },
  {
    match: ["PARADISE"],
    folder: "PARADISE",
    tolerance: 0.6,
    plans: [
      { file: "U-1BR-58.jpg", sqm: [58.9], beds: 1 },
      { file: "U-2BR-72.jpg", sqm: [72.26], beds: 2 },
      { file: "U-2BR-80.jpg", sqm: [80.69], beds: 2 },
      { file: "U-2BR-111.jpg", sqm: [111], beds: 2 },
      { file: "U-2BR-112.jpg", sqm: [112.27], beds: 2 },
    ],
  },
  {
    match: ["CITY GARDEN PATTAYA"],
    folder: "PATTAYA",
    tolerance: 1.5,
    plans: [
      { file: "U-1BR-51.jpg", sqm: [51], beds: 1 },
      { file: "U-1BR-58.jpg", sqm: [58], beds: 1 },
      { file: "U-2BR-70.jpg", sqm: [70], beds: 2 },
      { file: "U-2BR-108.jpg", sqm: [108], beds: 2 },
      { file: "U-2BR-110.jpg", sqm: [110], beds: 2 },
      { file: "U-2BR-112.jpg", sqm: [112], beds: 2 },
    ],
  },
];

export function projectUnitPlanSetOf(projectName: string): ProjectUnitPlanSet | undefined {
  const name = String(projectName || "").toUpperCase().trim();
  if (!name) return undefined;
  return PROJECT_UNIT_PLAN_SETS.find((s) => s.match.some((m) => name.includes(m)));
}

/** จำนวนห้องนอนที่ Type ของห้องบอกไว้ (0 = สตูดิโอ) — undefined ถ้าอ่านไม่ออก */
export function bedsFromType(type: unknown): number | undefined {
  const t = String(type ?? "").toUpperCase().replace(/\s+/g, "");
  if (!t) return undefined;
  if (/STUDIO|^STD|สตูดิโอ/.test(t)) return 0;
  const m = t.match(/(\d)(?:BED|BR|B(?![A-Z])|ห้องนอน)/);
  if (m) return parseInt(m[1], 10);
  if (/^(ONE|SINGLE)BED/.test(t)) return 1;
  if (/^(TWO|DOUBLE)BED/.test(t)) return 2;
  return undefined;
}

const parseSqm = (v: unknown): number => {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : NaN;
};

/** URL แปลนยูนิตของห้อง — undefined ถ้าไม่ใช่โครงการที่มีชุดแปลน ไม่มีขนาด หรือไม่ตรงแปลนใด */
export function getProjectUnitPlanUrl(room: { Project?: unknown; Size?: unknown; Type?: unknown } | null | undefined): string | undefined {
  if (!room) return undefined;
  const set = projectUnitPlanSetOf(String(room.Project ?? ""));
  if (!set) return undefined;
  const size = parseSqm(room.Size);
  if (!Number.isFinite(size) || size <= 0) return undefined;

  const type = String(room.Type ?? "").toUpperCase();
  const wantsCorner = /CORNER|มุม/.test(type);
  const wantBeds = bedsFromType(room.Type);

  const scored = set.plans
    .map((plan) => ({ plan, d: Math.min(...plan.sqm.map((s) => Math.abs(s - size))) }))
    .filter(({ plan, d }) => d <= set.tolerance && (wantBeds === undefined || plan.beds === undefined || plan.beds === wantBeds));
  if (scored.length === 0) return undefined;

  scored.sort((a, b) => a.d - b.d);
  const EPS = 1e-6;
  const tied = scored.filter((s) => Math.abs(s.d - scored[0].d) < EPS);
  let pick = tied[0];
  if (tied.length > 1) {
    const byCorner = tied.filter((s) => !!s.plan.corner === wantsCorner);
    if (byCorner.length !== 1) return undefined;
    pick = byCorner[0];
  }
  return `/${set.folder}/${pick.plan.file}`;
}
