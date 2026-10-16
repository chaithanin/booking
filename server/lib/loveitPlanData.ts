import roomTypesFile from "../../scripts/data/loveit-room-types.json";
import suffixFile from "../../scripts/data/loveit-unit-suffix-types.json";

/**
 * แผ่น ROOM LAYOUT PLAN ของ LOVEIT — ใช้เป็นตัวจริงเวลาเทียบข้อมูลในระบบ
 *
 * ไฟล์ต้นทางอยู่ที่ scripts/data/ เพราะสคริปต์ที่สั่งรันเองก็ใช้ชุดเดียวกัน
 * import ตรงๆ แบบนี้ทำให้ esbuild ฝังข้อมูลลงใน dist/server.cjs ตอน build
 * (อิมเมจที่รันจริงคัดลอกแค่ dist ถ้าอ่านจากดิสก์ตอนรันจะหาไฟล์ไม่เจอ)
 */
export interface PlanType {
  building: string;
  type: string;
  sqm: number;
  bedrooms?: number;
}

/** ชื่อแบบห้องในระบบ = "A · TYPE 001" — ประกอบจากตึกกับชื่อแบบบนแผ่น */
export const planTypeName = (building: string, type: string): string => `${String(building).trim()} · ${String(type).trim()}`;

export interface PlanReference {
  project: string;
  types: PlanType[];
  /** เลขท้ายห้อง → ชื่อแบบบนแผ่น แยกตามตึก */
  suffixMap: Record<string, Record<string, string>>;
}

const LOVEIT: PlanReference = {
  project: String((roomTypesFile as { project?: string }).project ?? "Project LOVEIT"),
  types: ((roomTypesFile as { types?: PlanType[] }).types ?? []) as PlanType[],
  suffixMap: ((suffixFile as { map?: Record<string, Record<string, string>> }).map ?? {}),
};

/** แผ่นอ้างอิงของโครงการนี้ — null เมื่อยังไม่มีแผ่นที่กรอกไว้ */
export function planReferenceFor(projectName: string): PlanReference | null {
  const want = String(projectName ?? "").trim().toLowerCase();
  if (!want) return null;
  return want === LOVEIT.project.trim().toLowerCase() && LOVEIT.types.length ? LOVEIT : null;
}
