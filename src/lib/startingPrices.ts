/**
 * ราคาเริ่มต้นของแต่ละโครงการ (จาก "Special Price List for Promotional Units" ของ Global Top Group)
 * แสดงบนหน้า Home ให้เอเยนซีเห็นราคาเริ่มต้นของทุกโครงการในที่เดียว
 *
 * หมายเหตุ: ใบราคาต้นฉบับระบุว่า "Promotion price valid for 1-3 June 2026" ซึ่งหมดอายุแล้ว
 * จึงไม่แสดงวันที่นั้นในหน้าจอ — แสดงเฉพาะข้อความ "ราคาอ้างอิง อาจเปลี่ยนแปลงโดยไม่แจ้งล่วงหน้า"
 * เมื่อมีใบราคาใหม่ ให้แก้ตัวเลขในตารางด้านล่าง (และวันที่ใน PRICE_LIST_UPDATED_NOTE ถ้าต้องการแสดง)
 */
export type StartingPriceTab = 'loveit' | 'lumina' | 'olympus' | 'harmonia' | 'cgt' | 'other';

export interface StartingPrice {
  /** ชื่อที่แสดง */
  label: string;
  /** แท็บของโครงการในหน้า Home (ตรงกับ activeProject) */
  tab: StartingPriceTab;
  /** สำหรับแท็บ "other": ชื่อ Project ในข้อมูลห้อง (ตรงกับ selectedFloor) */
  tabName?: string;
  /** โลโก้ในโฟลเดอร์ public */
  logo: string;
  /** ราคาเริ่มต้นปกติ (บาท) — ไม่มีสำหรับโครงการ Pre-sale */
  listPrice?: number;
  /** ราคาเริ่มต้นที่ใช้ขาย (บาท) */
  price: number;
  /** โครงการเปิดขายล่วงหน้า (Pre-sale) */
  presale?: boolean;
}

export const STARTING_PRICES: StartingPrice[] = [
  { label: 'Love It Luxury', tab: 'loveit', logo: '/LOVE.jpg', price: 2_340_000, presale: true },
  { label: 'Lumina Luxury Pool Villa', tab: 'lumina', logo: '/LUMI.png', price: 12_000_000, presale: true },
  { label: 'Marina Golden Bay', tab: 'other', tabName: 'MARINA GOLDEN BAY VICTORIA', logo: '/MGB.png', listPrice: 3_900_000, price: 3_300_000 },
  { label: 'Harmonia City Garden', tab: 'harmonia', logo: '/HAR.jpg', listPrice: 2_700_000, price: 2_450_000 },
  { label: 'Olympus City Garden', tab: 'olympus', logo: '/OPL.jpg', listPrice: 2_450_000, price: 2_100_000 },
  { label: 'City Garden Tower', tab: 'cgt', logo: '/Tower.svg', listPrice: 3_900_000, price: 3_850_000 },
  { label: 'The Cloud', tab: 'other', tabName: 'THE CLOUD PATTAYA', logo: '/TC.jpg', listPrice: 3_450_000, price: 3_150_000 },
  { label: 'Paradise Ocean View', tab: 'other', tabName: 'PARADISE OCEAN VIEW', logo: '/Paradise.svg', listPrice: 8_300_000, price: 8_050_000 },
  { label: 'City Garden Pattaya', tab: 'other', tabName: 'CITY GARDEN PATTAYA', logo: '/CGT.jpg', listPrice: 3_600_000, price: 3_500_000 },
  { label: 'City Garden Tropicana', tab: 'other', tabName: 'CITY GARDEN TROPICANA', logo: '/Tropicana.png', listPrice: 2_750_000, price: 2_500_000 },
  { label: 'City Garden Pratumnak', tab: 'other', tabName: 'CITY GARDEN PRATUMNAK', logo: '/CGP.jpg', listPrice: 2_750_000, price: 2_550_000 },
];

/** ส่วนลดจากราคาปกติ (บาท) — 0 ถ้าไม่มีราคาปกติหรือไม่ได้ถูกลง */
export const startingPriceSaving = (p: StartingPrice): number =>
  p.listPrice && p.listPrice > p.price ? p.listPrice - p.price : 0;

/** ตัวเลขย่อสำหรับป้ายราคา: 2,340,000 → "2.34M", 12,000,000 → "12M" */
export const formatMillions = (n: number): string => {
  const m = n / 1_000_000;
  return `${Number(m.toFixed(2))}M`;
};

/** รายการที่ผู้ใช้เห็นได้ (Agency เห็นเฉพาะโครงการที่ได้รับมอบหมาย) เรียงจากราคาต่ำไปสูง */
export const visibleStartingPrices = (canSeeTab: (tab: StartingPriceTab) => boolean): StartingPrice[] =>
  STARTING_PRICES.filter((p) => canSeeTab(p.tab)).sort((a, b) => a.price - b.price);
