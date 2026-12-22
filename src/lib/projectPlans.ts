/**
 * แผนผังชั้น (floor plan) ของโครงการที่ไม่ได้ฝังพิกัดห้องไว้ในโค้ด
 *
 * ภาพมาจาก Sales Kit ของแต่ละโครงการ (หน้า Floor Plan / Master Plan) ตัดเฉพาะส่วนแผนผัง
 * วางที่ public/<FOLDER>/F<ช่วงชั้น>.jpg เช่น public/CLOUD/F3-9.jpg = ชั้น 3-9
 * ใช้ภาพเดียวต่อช่วงชั้น (ไม่มีพิกัดห้อง) เหมือนแปลนของ Marina — แสดงในใบเสนอราคา
 *
 * ถ้าผู้ดูแลอัปโหลดแปลนผ่านหน้า Project Management แล้ว ระบบนั้นยังเป็นตัวหลักของโครงการนั้น
 * ไฟล์พวกนี้เป็นค่าตั้งต้นสำหรับห้องที่ยังไม่มีแปลนจากระบบนั้น
 */
export type ProjectPlanSet = {
  /** ข้อความที่ต้องมีในชื่อโครงการ (ตัวพิมพ์ใหญ่) — ตัวใดตัวหนึ่งตรงก็ใช้ชุดนี้ */
  match: string[];
  folder: string;
  /** ช่วงชั้นของแต่ละไฟล์ (from-to รวมปลายทั้งสอง) key = ชื่อไฟล์หลัง "F" */
  plans: { key: string; from: number; to: number }[];
};

export const PROJECT_PLAN_SETS: ProjectPlanSet[] = [
  {
    match: ["TOWER", "CGT"],
    folder: "TOWER",
    plans: [
      { key: "1", from: 1, to: 1 },
      { key: "2", from: 2, to: 2 },
      { key: "3", from: 3, to: 3 },
      { key: "4-5", from: 4, to: 5 },
      { key: "6", from: 6, to: 6 },
      { key: "7-10", from: 7, to: 10 },
      { key: "11-18", from: 11, to: 18 },
      { key: "19", from: 19, to: 19 },
      { key: "20", from: 20, to: 20 },
      { key: "21-24", from: 21, to: 24 },
      { key: "25", from: 25, to: 25 },
      { key: "26", from: 26, to: 26 },
      { key: "27-29", from: 27, to: 29 },
    ],
  },
  {
    match: ["PRATUMNAK"],
    folder: "PRATUMNAK",
    plans: [
      { key: "1", from: 1, to: 1 },
      { key: "2", from: 2, to: 2 },
      { key: "3-5", from: 3, to: 5 },
      { key: "6-8", from: 6, to: 8 },
    ],
  },
  {
    match: ["THE CLOUD", "CLOUD PATTAYA"],
    folder: "CLOUD",
    plans: [
      { key: "1", from: 1, to: 1 },
      { key: "2", from: 2, to: 2 },
      { key: "3-9", from: 3, to: 9 },
      { key: "10", from: 10, to: 10 },
      { key: "11-13", from: 11, to: 13 },
      { key: "14-15", from: 14, to: 15 },
      { key: "16", from: 16, to: 16 },
      { key: "17-19", from: 17, to: 19 },
      { key: "20", from: 20, to: 20 },
    ],
  },
  {
    match: ["TROPICANA"],
    folder: "TROPICANA",
    plans: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ key: String(n), from: n, to: n })),
  },
  {
    match: ["PARADISE"],
    folder: "PARADISE",
    plans: [1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: String(n), from: n, to: n })),
  },
];

/** ชุดแผนผังของโครงการนี้ (ตามชื่อ Project ของห้อง) หรือ undefined ถ้าไม่มี */
export function projectPlanSetOf(projectName: string): ProjectPlanSet | undefined {
  const name = String(projectName || "").toUpperCase().trim();
  if (!name) return undefined;
  return PROJECT_PLAN_SETS.find((s) => s.match.some((m) => name.includes(m)));
}

/**
 * URL ของแผนผังชั้นที่ตรงกับชั้นนี้ — undefined ถ้าไม่รู้โครงการ ไม่รู้ชั้น หรือชั้นนั้นไม่มีแผนผัง
 * (ไม่เดาชั้นที่ใกล้เคียง เพราะแผนผังผิดชั้นทำให้ลูกค้าเข้าใจตำแหน่งห้องผิด)
 */
export function getProjectPlanUrl(projectName: string, floor: number): string | undefined {
  const set = projectPlanSetOf(projectName);
  if (!set || !floor || isNaN(floor)) return undefined;
  const plan = set.plans.find((p) => floor >= p.from && floor <= p.to);
  return plan ? `/${set.folder}/F${plan.key}.jpg` : undefined;
}
