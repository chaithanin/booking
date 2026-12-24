/**
 * ธีมตามเทศกาล (คริสต์มาส / ปีใหม่) — เลือกอัตโนมัติตามวันที่ (เวลาไทย) หรือกำหนดเองจากเมนู
 *   Christmas  1 ธ.ค. – 25 ธ.ค.
 *   New Year   26 ธ.ค. – 2 ม.ค.  (มีนับถอยหลังสู่เที่ยงคืนวันที่ 1 ม.ค.)
 * ส่วนที่เป็นการคำนวณล้วน ๆ อยู่ที่นี่เพื่อทดสอบได้ — การวาดอยู่ใน components/SeasonalDecor.tsx
 */
export type Season = 'christmas' | 'newyear';
export type SeasonPref = 'auto' | Season | 'off';

export const SEASON_PREFS: SeasonPref[] = ['auto', 'christmas', 'newyear', 'off'];
export const SEASON_STORAGE_KEY = 'booking_season';

const BANGKOK_MS = 7 * 3600_000;
const bangkok = (now: Date) => new Date(now.getTime() + BANGKOK_MS);

/** ธีมที่ควรใช้ตามวันที่ — null = นอกช่วงเทศกาล */
export function seasonForDate(now: Date): Season | null {
  const d = bangkok(now);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  if (m === 12) return day <= 25 ? 'christmas' : 'newyear';
  if (m === 1 && day <= 2) return 'newyear';
  return null;
}

/** ธีมที่แสดงจริง: auto → ตามวันที่, off → ไม่แสดง, อื่น ๆ → ตามที่เลือก */
export function resolveSeason(pref: SeasonPref, now: Date): Season | null {
  return pref === 'auto' ? seasonForDate(now) : pref === 'off' ? null : pref;
}

/** เที่ยงคืนปีใหม่ถัดไป (00:00 วันที่ 1 ม.ค. เวลาไทย) */
export function nextNewYear(now: Date): Date {
  const year = bangkok(now).getUTCFullYear() + 1;
  return new Date(Date.UTC(year, 0, 1) - BANGKOK_MS);
}

export type Countdown = { days: number; hours: number; minutes: number; seconds: number; done: boolean };

export function countdownTo(target: Date, now: Date): Countdown {
  const ms = Math.max(0, target.getTime() - now.getTime());
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, done: ms === 0 };
}

/** ปีที่จะแสดงในคำอวยพร: ก่อนปีใหม่ = ปีหน้า, หลังเที่ยงคืนแล้ว (1–2 ม.ค.) = ปีนี้ */
export function greetingYear(now: Date): number {
  const d = bangkok(now);
  return d.getUTCMonth() === 0 ? d.getUTCFullYear() : d.getUTCFullYear() + 1;
}

/** ผ่านเที่ยงคืนปีใหม่ไปแล้ว (1–2 ม.ค. เวลาไทย) — ไม่นับถอยหลังแล้ว แสดงคำอวยพรแทน */
export const afterNewYearMidnight = (now: Date): boolean => bangkok(now).getUTCMonth() === 0;

export function loadSeasonPref(): SeasonPref {
  try {
    const v = localStorage.getItem(SEASON_STORAGE_KEY);
    if (v && (SEASON_PREFS as string[]).includes(v)) return v as SeasonPref;
  } catch { /* ignore */ }
  return 'auto';
}

export function saveSeasonPref(pref: SeasonPref): void {
  try { localStorage.setItem(SEASON_STORAGE_KEY, pref); } catch { /* ignore */ }
}

/** อนุภาคที่ตกลงมา (หิมะ/กระดาษสี) — สร้างแบบกำหนดได้ (ไม่สุ่มจริง) ให้ภาพคงที่ทุกครั้งที่เรนเดอร์ */
export type Particle = { left: number; delay: number; duration: number; size: number; drift: number; hue: number };

export function particles(count: number): Particle[] {
  const out: Particle[] = [];
  let seed = 20261224;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < count; i++) {
    out.push({
      left: Math.round(rnd() * 1000) / 10,
      delay: -Math.round(rnd() * 200) / 10,
      duration: 12 + Math.round(rnd() * 120) / 10,
      size: 3 + Math.round(rnd() * 70) / 10,
      drift: Math.round((rnd() - 0.5) * 120),
      hue: Math.floor(rnd() * 4),
    });
  }
  return out;
}
