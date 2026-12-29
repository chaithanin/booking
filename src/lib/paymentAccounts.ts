/**
 * บัญชีรับชำระเงินจอง/ชำระเงินของแต่ละโครงการ (ข้อมูลจากฝ่ายบริหาร ใช้แสดงบนใบเสนอราคา/หน้าห้อง)
 * - Love It: Chaithanin Co., Ltd. (ธนาคารกรุงเทพ) — หนังสือแจ้งบัญชี FN-EX-CHTN002/2025
 * - Lumina: Chaithanin Co., Ltd. (ธนาคารกสิกรไทย) — หนังสือแจ้งบัญชี FN-EX-CHTN002/2025
 * - โครงการอื่นทั้งหมด: บริษัท เดอะ ซัน ไลท์ เรสซิเด้นซ์ 9 จำกัด — กสิกรไทย และ ธนาคารกรุงเทพ
 * ลูกค้าต้องส่งสำเนาสลิปทางอีเมล (ตามหนังสือแจ้งบัญชี) — slipEmail คืออีเมลของโครงการที่รับสลิป
 * ข้อมูลที่ไม่ได้ให้มา (เช่น ชนิดบัญชีของ Love It) เว้นว่างไว้ ไม่เดาเอง
 */

export type BankAccount = {
  id: string;
  /** ชื่อย่อสำหรับปุ่ม/หัวการ์ด */
  short: string;
  bankEN: string;
  bankTH: string;
  accountNameEN: string;
  accountNameTH: string;
  accountNo: string;
  typeEN?: string;
  typeTH?: string;
  branchEN?: string;
  branchTH?: string;
  swift: string;
  addressEN: string;
  addressTH: string;
  /** ที่อยู่บริษัทผู้รับเงิน (ถ้ามี) */
  companyAddress?: string;
  /** อีเมลที่ให้ลูกค้าส่งสำเนาสลิปการโอน (ถ้ามี) */
  slipEmail?: string;
};

const SUN_LIGHT = {
  accountNameEN: 'The Sun Light Residence 9 Co., Ltd.',
  accountNameTH: 'บริษัท เดอะ ซัน ไลท์ เรสซิเด้นซ์ 9 จำกัด',
};

export const KBANK_SUNLIGHT: BankAccount = {
  id: 'kbank-sunlight',
  short: 'K-Bank',
  bankEN: 'KASIKORNBANK PUBLIC COMPANY LIMITED, BANGKOK THAILAND',
  bankTH: 'ธนาคารกสิกรไทย จำกัด (มหาชน) กรุงเทพฯ ประเทศไทย',
  ...SUN_LIGHT,
  accountNo: '173-1-40517-0',
  typeEN: 'Saving Account',
  typeTH: 'บัญชีออมทรัพย์',
  branchEN: 'Pattaya Tai Branch',
  branchTH: 'พัทยาใต้',
  swift: 'KASITHBK',
  addressEN: '20/188 Moo10, Pattaya Tai Road, Nong Prue, Bang Lamung, Chon Buri 20150',
  addressTH: '20/188 หมู่ 10 ถนนพัทยาใต้ ต. หนองปรือ อ.บางละมุง จ.ชลบุรี 20150',
};

export const BBL_SUNLIGHT: BankAccount = {
  id: 'bbl-sunlight',
  short: 'BBL',
  bankEN: 'Bangkok Bank Public Company Limited (BBL)',
  bankTH: 'ธนาคารกรุงเทพ จำกัด (มหาชน)',
  ...SUN_LIGHT,
  accountNo: '342-4-80770-3',
  typeEN: 'Saving Account',
  typeTH: 'บัญชีออมทรัพย์',
  branchEN: 'Banglamung Branch',
  branchTH: 'บางละมุง',
  swift: 'BKKBTHBK',
  addressEN: '44/5 Moo 5, Pattaya-Naklua Road, Naklua, Banglamung, Chonburi 20150 Thailand',
  addressTH: '44/5 หมู่ 5 ถนนพัทยา-นาเกลือ ต.นาเกลือ อ.บางละมุง จ.ชลบุรี 20150 ประเทศไทย',
};

const CHAITHANIN = {
  accountNameEN: 'CHAITHANIN CO., LTD.',
  accountNameTH: 'CHAITHANIN CO., LTD.',
  companyAddress: '333/48 M.12 Nongprue, Banglamung, Chonburi',
};

export const BBL_LOVEIT: BankAccount = {
  id: 'bbl-loveit',
  short: 'BBL',
  bankEN: 'Bangkok Bank Public Company Limited',
  bankTH: 'ธนาคารกรุงเทพ จำกัด (มหาชน)',
  ...CHAITHANIN,
  accountNo: '342-4-67055-6',
  branchEN: 'Bang Lamung',
  branchTH: 'Bang Lamung',
  swift: 'BKKBTHBK',
  addressEN: '333, Silom Road, Bangruk, Bangkok, Thailand',
  addressTH: '333, Silom Road, Bangruk, Bangkok, Thailand',
  slipEmail: 'info@loveitwongamatbeach.com',
};

export const KBANK_LUMINA: BankAccount = {
  id: 'kbank-lumina',
  short: 'K-Bank',
  bankEN: 'Kasikornbank Public Company Limited',
  bankTH: 'ธนาคารกสิกรไทย จำกัด (มหาชน)',
  ...CHAITHANIN,
  accountNo: '330-2-55221-6',
  branchEN: 'Pattaya Tai',
  branchTH: 'Pattaya Tai',
  swift: 'KASITHBK',
  addressEN: '400/22, Phahon Yothin Building, Phahon Yothin Road, Sam Sen Nai, Phaya Thai, Bangkok, Thailand',
  addressTH: '400/22, Phahon Yothin Building, Phahon Yothin Road, Sam Sen Nai, Phaya Thai, Bangkok, Thailand',
  slipEmail: 'info@luminaluxurypoolvilla.com',
};

export const isLoveItProject = (project?: string | null): boolean => {
  const p = String(project ?? '').toUpperCase().trim();
  return p === 'PROJECT LOVEIT' || p === 'LOVEIT' || p === 'LOVE IT';
};

export const isLuminaProject = (project?: string | null): boolean => String(project ?? '').toUpperCase().includes('LUMINA');

/** บัญชีที่รับชำระของโครงการนี้ */
export const paymentAccountsFor = (project?: string | null): BankAccount[] =>
  isLoveItProject(project) ? [BBL_LOVEIT] : isLuminaProject(project) ? [KBANK_LUMINA] : [KBANK_SUNLIGHT, BBL_SUNLIGHT];

/** อีเมลที่ให้ลูกค้าส่งสำเนาสลิป (null = ยังไม่มีอีเมลของโครงการนี้) */
export const paymentSlipEmailFor = (project?: string | null): string | null =>
  paymentAccountsFor(project).find((a) => a.slipEmail)?.slipEmail ?? null;

/** เลขบัญชีเฉพาะตัวเลข — ใช้ตอนคัดลอกไปวางในแอปธนาคาร */
export const accountDigits = (a: BankAccount): string => a.accountNo.replace(/\D/g, '');

/**
 * QR code สำหรับชำระเงินของแต่ละโครงการ — ไฟล์อยู่ใน public/payment-qr/ (ฝ่ายบริหารเป็นผู้ให้ไฟล์ ห้ามสร้างเอง
 * เพราะ QR ธนาคารต้องออกจากแอปธนาคาร) ใส่ชื่อไฟล์ที่นี่เมื่อได้รับไฟล์แล้ว โครงการที่ยังไม่มีจะไม่แสดงช่อง QR
 */
export const PAYMENT_QR_FILES: Record<string, string> = {
  // 'LOVEIT': '/payment-qr/loveit.png',
};
export const paymentQrFor = (project?: string | null): string | null => {
  const p = String(project ?? '').toUpperCase().trim();
  const key = Object.keys(PAYMENT_QR_FILES).find((k) => p.includes(k));
  return key ? PAYMENT_QR_FILES[key] : null;
};

/** ข้อความรายละเอียดบัญชีสำหรับคัดลอกส่งต่อ */
export const formatTransferText = (a: BankAccount, lang: 'th' | 'en'): string => {
  const th = lang === 'th';
  const lines = [
    th ? `ชื่อบัญชี: ${a.accountNameTH}` : `Account name: ${a.accountNameEN}`,
    th ? `ธนาคาร: ${a.bankTH}` : `Bank: ${a.bankEN}`,
    th ? `เลขที่บัญชี: ${a.accountNo}` : `Account no.: ${a.accountNo}`,
    a.typeEN ? (th ? `ประเภท: ${a.typeTH ?? a.typeEN}` : `Account type: ${a.typeEN}`) : '',
    a.branchEN ? (th ? `สาขา: ${a.branchTH ?? a.branchEN}` : `Branch: ${a.branchEN}`) : '',
    `Swift: ${a.swift}`,
    th ? `ที่อยู่ธนาคาร: ${a.addressTH}` : `Bank address: ${a.addressEN}`,
    a.companyAddress ? (th ? `ที่อยู่บริษัท: ${a.companyAddress}` : `Company address: ${a.companyAddress}`) : '',
  ];
  return lines.filter(Boolean).join('\n');
};
