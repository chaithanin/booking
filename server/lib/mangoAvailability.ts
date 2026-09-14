/**
 * ตรวจสถานะห้องกับ Mango RE แบบสดก่อนออกใบเสนอราคา (อ่านอย่างเดียว)
 *
 * ทำไมต้องมี: ตัวซิงก์ทำงานวันละ 4 รอบ ระหว่างรอบ ห้องอาจถูกขายไปแล้วใน Mango
 * แต่ Booking ยังขึ้นว่าว่างอยู่ ถ้าออกใบเสนอราคาไปตอนนั้นจะเสนอห้องที่ขายไปแล้ว
 *
 * แหล่งข้อมูลคือ mapeditor/mapdata ตัวเดียวกับที่ตัวซิงก์ใช้ จึงตีความสถานะเหมือนกันเสมอ
 */
import { createMangoClient } from "../../scripts/lib/mangoClient.mjs";
import { MANGO_PROJECT_MAP, indexMapStatuses, mapDataRows } from "../../scripts/lib/mangoProbe.mjs";
import { comparableCode, mapMangoStatus } from "../../scripts/lib/mangoSync.mjs";

export interface MangoAvailability {
  /** ได้คำตอบจาก Mango จริงหรือไม่ (false = ปิดไว้ ตั้งค่าไม่ครบ หรือเรียกไม่สำเร็จ) */
  checked: boolean;
  /** true = ว่าง, false = ไม่ว่าง, null = ไม่รู้ */
  available: boolean | null;
  /** รหัสสถานะดิบจาก Mango เช่น "0", "B", "H" */
  mangoStatus: string;
  /** สถานะแบบ Booking ที่แปลงแล้ว เช่น Available, Reserved */
  status: string | null;
  /** เหตุผลแบบอ่านออก ใช้แสดงให้ผู้ใช้ */
  reason: string;
}

const env = (k: string, d = "") => (process.env[k] ?? d).trim();

/** ปิดทั้งหมดด้วย MANGO_CHECK=off — strict = เรียก Mango ไม่ได้ก็ไม่ให้ออกใบเสนอราคา */
export const mangoCheckMode = () => {
  const v = env("MANGO_CHECK", "on").toLowerCase();
  return v === "off" || v === "0" || v === "false" ? "off" : v === "strict" ? "strict" : "on";
};

const TTL_MS = Math.max(0, Number(env("MANGO_CHECK_TTL_MS", "120000")) || 120000);
const PROJECT_TTL_MS = 60 * 60 * 1000;

type MapIndex = ReturnType<typeof indexMapStatuses>;
let projectCache: { at: number; projects: { code: string; name: string }[] } | null = null;
const mapCache = new Map<string, { at: number; index: MapIndex }>();

const fresh = (at: number, ttl: number) => Date.now() - at < ttl;
const norm = (s: unknown) => String(s ?? "").trim().toLowerCase();

function newClient() {
  return createMangoClient({
    baseUrl: env("MANGO_BASE_URL") || undefined,
    user: env("MANGO_USER"),
    password: env("MANGO_PASS"),
    maincode: env("MANGO_MAINCODE") || undefined,
    timeoutMs: Math.max(5000, Number(env("MANGO_CHECK_TIMEOUT_MS", "15000")) || 15000),
  });
}

/**
 * ชื่อโครงการย่อให้เทียบกันได้: ตัดคำว่า "Project" นำหน้า แล้วเหลือแต่ตัวอักษรกับตัวเลข
 *   "Project LOVEIT" → "loveit" · "Love It Wongamat Beach Pattaya" → "loveitwongamatbeachpattaya"
 */
const squashName = (s: unknown) =>
  String(s ?? "").trim().toLowerCase().replace(/^project\s+/, "").replace(/[^a-z0-9]/g, "");

/**
 * จับคู่ชื่อโครงการฝั่ง Booking กับรายการโครงการของ Mango
 *
 * เทียบตรงตัวไม่พอ เพราะชื่อสองฝั่งยาวไม่เท่ากัน: Booking ใช้ "Project LOVEIT"
 * ส่วน Mango ใช้ "Love It Wongamat Beach Pattaya" และตาราง MANGO_PROJECT_MAP
 * มีคีย์ที่ลงท้ายด้วย " - d" ซึ่งไม่ตรงกับชื่อที่ listProjects ส่งกลับมา
 * จึงยอมให้ฝั่งใดฝั่งหนึ่งเป็นคำขึ้นต้นของอีกฝั่งได้ (ต้องยาวอย่างน้อย 4 ตัวอักษร กันจับคู่มั่ว)
 */
export function matchProjectCode(project: string, mangoProjects: { code: string; name: string }[]): string | null {
  const target = squashName(project);
  if (target.length < 3) return null;
  const hit = (c: string) =>
    c === target || (Math.min(c.length, target.length) >= 4 && (c.startsWith(target) || target.startsWith(c)));
  for (const p of mangoProjects ?? []) {
    const mapped = MANGO_PROJECT_MAP[norm(p.name)];
    const candidates = [squashName(p.name), mapped ? squashName(mapped) : ""].filter(Boolean);
    if (candidates.some(hit)) return p.code;
  }
  return null;
}

/** ชื่อโครงการฝั่ง Booking → รหัส pre_event2 ของ Mango (อ่านจาก Mango เอง ไม่ฝังรหัสไว้ในโค้ด) */
async function projectCodeOf(project: string): Promise<string | null> {
  if (!projectCache || !fresh(projectCache.at, PROJECT_TTL_MS)) {
    const client = newClient();
    await client.login();
    projectCache = { at: Date.now(), projects: await client.listProjects() };
  }
  return matchProjectCode(project, projectCache.projects);
}

/** ดัชนีสถานะของโครงการหนึ่ง เก็บแคชสั้นๆ เพื่อไม่ให้ยิง Mango ทุกครั้งที่กดออกใบเสนอราคา */
async function indexOf(code: string): Promise<MapIndex> {
  const hit = mapCache.get(code);
  if (hit && fresh(hit.at, TTL_MS)) return hit.index;
  const client = newClient();
  await client.login();
  const index = indexMapStatuses(mapDataRows(await client.fetchMapData(code)));
  mapCache.set(code, { at: Date.now(), index });
  return index;
}

/** ล้างแคช (ใช้ในเทสต์ และเมื่ออยากบังคับให้ดึงใหม่) */
export function clearMangoAvailabilityCache() {
  projectCache = null;
  mapCache.clear();
}

/**
 * ตัดสินสถานะจากดัชนีที่ดึงมาแล้ว (ฟังก์ชันบริสุทธิ์ แยกไว้เพื่อเขียนเทสต์ได้โดยไม่ต้องต่อ Mango)
 * จับคู่ด้วย "อาคาร::รหัสห้อง" ก่อน ถ้าไม่เจอจึงใช้รหัสห้องที่ไม่ซ้ำข้ามอาคาร
 */
export function resolveAvailability(
  index: Pick<MapIndex, "byBuildingCode" | "byCode">,
  unit: string,
  building = "",
): MangoAvailability {
  const roomCode = comparableCode(unit);
  const bld = String(building ?? "").trim().toUpperCase();
  const key = `${bld}::${roomCode}`;
  const raw = bld && index.byBuildingCode.has(key) ? index.byBuildingCode.get(key) : index.byCode.get(roomCode);

  if (raw === undefined) {
    return { checked: false, available: null, mangoStatus: "", status: null, reason: `ไม่พบห้อง ${unit} ใน Mango` };
  }
  const status = mapMangoStatus(raw);
  if (!status) {
    return { checked: true, available: null, mangoStatus: String(raw), status: null, reason: `Mango ส่งสถานะ "${raw}" ที่ระบบยังไม่รู้จัก` };
  }
  const available = status === "Available";
  return {
    checked: true,
    available,
    mangoStatus: String(raw),
    status,
    reason: available ? "ห้องยังว่างใน Mango" : `ห้องนี้ไม่ว่างแล้วใน Mango (สถานะ ${status})`,
  };
}

/**
 * ถาม Mango ว่าห้องนี้ยังว่างอยู่ไหม
 * @param project ชื่อโครงการฝั่ง Booking
 * @param unit    รหัสห้องฝั่ง Booking (A101, APOLLO323, PLOT 7)
 * @param building ชื่ออาคาร ถ้ารู้ จะแม่นกว่าเพราะเลขห้องซ้ำกันข้ามอาคารได้
 */
export async function checkRoomAvailableInMango(project: string, unit: string, building = ""): Promise<MangoAvailability> {
  const off = (reason: string): MangoAvailability => ({ checked: false, available: null, mangoStatus: "", status: null, reason });

  if (mangoCheckMode() === "off") return off("ปิดการตรวจสอบกับ Mango ไว้ (MANGO_CHECK=off)");
  if (!env("MANGO_USER") || !env("MANGO_PASS")) return off("ยังไม่ได้ตั้งค่าบัญชี Mango ให้บริการเว็บ");
  if (!String(unit ?? "").trim()) return off("ไม่ได้ระบุห้อง");

  try {
    const code = await projectCodeOf(project);
    if (!code) return off(`ไม่พบโครงการ "${project}" ใน Mango`);

    const index = await indexOf(code);
    const result = resolveAvailability(index, unit, building);
    return result.mangoStatus === "" && !result.checked ? off(`ไม่พบห้อง ${unit} ของ ${project} ใน Mango`) : result;
  } catch (e) {
    return off(`เรียก Mango ไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
  }
}
