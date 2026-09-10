import { webhookConfig } from "./webhooks";

/**
 * ดึงทะเบียนเอเจนซี่จาก Agency Care (GET /api/integrations/booking/agencies) ให้ช่องค้นหาเอเจนซี่ในหน้าจอง/ใบเสนอราคา
 * - ใช้ URL/secret ชุดเดียวกับ webhook (AGENCY_CARE_WEBHOOK_URL → origin, AGENCY_CARE_WEBHOOK_SECRET เป็น bearer)
 * - cache ในหน่วยความจำ 5 นาที (รายชื่อ ~150 ร้าน) แล้วค้นหาในเครื่อง — ลดจำนวนครั้งที่ต้องเรียกข้ามระบบ
 */
export interface AgencyDirectoryEntry {
  code: string;
  name: string;
  status: string;
  tier?: string | null;
  level?: string | null;
  province?: string | null;
  zone?: string | null;
  phone?: string | null;
  agreementActive?: boolean | null;
  agreementExpiry?: string | null;
}

const CACHE_TTL_MS = 5 * 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

let cache: { at: number; entries: AgencyDirectoryEntry[] } | null = null;
let inflight: Promise<AgencyDirectoryEntry[]> | null = null;

/** origin ของ Agency Care จาก URL ของ webhook (เว้นว่างถ้ายังไม่ตั้งค่า) */
export function agencyCareBaseUrl(): string {
  const explicit = (process.env.AGENCY_CARE_API_URL || "").trim().replace(/\/$/, "");
  if (explicit) return explicit;
  try {
    return new URL(webhookConfig().url).origin;
  } catch {
    return "";
  }
}

export const agencyCareEnabled = () => agencyCareBaseUrl() !== "" && webhookConfig().secret !== "";

export function invalidateAgencyCache() {
  cache = null;
}

async function fetchDirectory(): Promise<AgencyDirectoryEntry[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${agencyCareBaseUrl()}/api/integrations/booking/agencies?limit=500`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${webhookConfig().secret}`, "User-Agent": "chaithanin-booking/1" },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Agency Care responded ${res.status}`);
    const body = (await res.json()) as { data?: AgencyDirectoryEntry[] };
    return Array.isArray(body.data) ? body.data : [];
  } finally {
    clearTimeout(timer);
  }
}

/** รายชื่อทั้งหมด (จาก cache ถ้ายังไม่หมดอายุ) — โยน error ถ้าเรียก Agency Care ไม่ได้และไม่มี cache */
export async function getAgencyDirectory(): Promise<AgencyDirectoryEntry[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.entries;
  if (!inflight) {
    inflight = fetchDirectory()
      .then((entries) => {
        cache = { at: Date.now(), entries };
        return entries;
      })
      .catch((e) => {
        if (cache) return cache.entries; // ใช้ของเก่าไปก่อนถ้าปลายทางล่ม
        throw e;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** ค้นหาในเครื่อง: รหัสตรงมาก่อน แล้วชื่อขึ้นต้น แล้วชื่อ/รหัส/จังหวัดมีคำนั้น */
export function searchAgencies(entries: AgencyDirectoryEntry[], q: string, limit = 20): AgencyDirectoryEntry[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return entries.slice(0, limit);
  const score = (a: AgencyDirectoryEntry) => {
    const code = a.code.toLowerCase();
    const name = a.name.toLowerCase();
    if (code === needle) return 0;
    if (name === needle) return 1;
    if (code.startsWith(needle)) return 2;
    if (name.startsWith(needle)) return 3;
    if (name.includes(needle) || code.includes(needle)) return 4;
    if ((a.province || "").toLowerCase().includes(needle) || (a.phone || "").includes(needle)) return 5;
    return -1;
  };
  return entries
    .map((a) => ({ a, s: score(a) }))
    .filter((x) => x.s >= 0)
    .sort((x, y) => x.s - y.s || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map((x) => x.a);
}
