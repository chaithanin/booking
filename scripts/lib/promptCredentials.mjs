/**
 * ถามบัญชีผู้ใช้ตอนรัน แทนการต้อง export ตัวแปรทุกครั้งที่เปิด Cloud Shell ใหม่
 *
 * ที่มา (17 พ.ย. 2026): เปิด Cloud Shell ใหม่ทีไร MANGO_USER / MANGO_PASS / BOOKING_TOKEN หายหมด
 * ต้องพิมพ์ export สี่บรรทัดก่อนรันทุกรอบ และโทเค็นกับรหัสผ่านที่พิมพ์เป็นคำสั่งจะค้างอยู่ใน
 * ประวัติคำสั่งของ shell (และเคยถูกคัดลอกติดไปวางที่อื่น) — ถามตอนรันแล้วซ่อนตัวอักษรจึงปลอดภัยกว่า
 *
 * กติกา
 *   - ค่าที่ให้มาทาง environment แล้ว ไม่ถามซ้ำ (งานอัตโนมัติและคำสั่งเดิมใช้ได้เหมือนเดิมทุกอย่าง)
 *     ยกเว้นค่าตัวอย่างอย่าง "..." หรือ "<token>" ซึ่งถือว่ายังไม่ได้ให้ และถูกแทนด้วยคำตอบที่พิมพ์
 *   - มี BOOKING_TOKEN แล้ว ไม่ถามบัญชี Booking
 *   - ถามเฉพาะเมื่อรันจากหน้าจอจริง (TTY) — Cloud Run Job / CI ไม่มีคนพิมพ์ ต้องจบด้วยข้อความ
 *     "ขาดตัวแปร" เหมือนเดิม ไม่ใช่ค้างรอคำตอบไปจนหมดเวลา
 *   - รหัสผ่านไม่แสดงขณะพิมพ์ และไม่ถูกเขียนลง log
 */
import readline from "node:readline";
import { Writable } from "node:stream";
import { isPlaceholder } from "./bookingAuth.mjs";

/**
 * "มีค่าแล้ว" = ไม่ว่าง และไม่ใช่ค่าตัวอย่างที่ค้างมาจากการคัดลอกคำสั่ง (เช่น export BOOKING_TOKEN='...')
 * ค่าตัวอย่างที่ค้างอยู่ใน shell เคยทำให้สคริปต์ไม่ถามแล้วจบด้วย "ยังเป็นค่าตัวอย่าง" — ถามใหม่เลยดีกว่า
 */
const has = (v) => !isPlaceholder(v);

/**
 * รายการคำถามที่ต้องถาม จากค่าที่มีอยู่แล้ว (ฟังก์ชันบริสุทธิ์ — เทสได้โดยไม่ต้องมีหน้าจอ)
 * @param {{mangoUser?: string, mangoPass?: string, bookingToken?: string, bookingUser?: string, bookingPassword?: string}} creds
 * @param {{mango?: boolean, booking?: boolean}} need สคริปต์นี้ใช้ระบบไหนบ้าง
 */
export function credentialQuestions(creds = {}, need = { mango: true, booking: true }) {
  const out = [];
  if (need.mango) {
    if (!has(creds.mangoUser)) out.push({ key: "mangoUser", label: "Mango username: ", secret: false });
    if (!has(creds.mangoPass)) out.push({ key: "mangoPass", label: "Mango password: ", secret: true });
  }
  if (need.booking && !has(creds.bookingToken)) {
    if (!has(creds.bookingUser)) out.push({ key: "bookingUser", label: "Booking username: ", secret: false });
    if (!has(creds.bookingPassword)) out.push({ key: "bookingPassword", label: "Booking password: ", secret: true });
  }
  return out;
}

/** ถามหนึ่งคำถามจากแป้นพิมพ์ — คำถามออกทาง stderr เพื่อให้ `| tee` หรือ `> file` ยังเก็บผลลัพธ์ได้สะอาด */
function askOnTerminal({ label, secret }) {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, done) { if (!muted) process.stderr.write(chunk, encoding); done(); },
    });
    const rl = readline.createInterface({ input: process.stdin, output, terminal: true });
    let answered = false;
    rl.on("SIGINT", () => { rl.close(); process.stderr.write("\nยกเลิก\n"); process.exit(130); });
    // Ctrl+D โดยไม่ตอบ = ไม่ให้ค่า ปล่อยให้ตัวตรวจ "ขาดตัวแปร" ของสคริปต์รายงานต่อ
    rl.on("close", () => { if (!answered) { if (secret) process.stderr.write("\n"); resolve(""); } });
    rl.question(label, (answer) => {
      answered = true;
      rl.close();
      if (secret) process.stderr.write("\n"); // ปุ่ม Enter ของผู้ใช้ถูกซ่อนไปด้วย ต้องขึ้นบรรทัดใหม่เอง
      resolve(String(answer).trim());
    });
    muted = secret; // พิมพ์คำถามออกไปแล้วค่อยปิดเสียง ตัวอักษรที่พิมพ์ตามมาจึงไม่ขึ้นจอ
  });
}

/**
 * เติมค่าที่ขาดด้วยการถาม — คืนชุดค่าใหม่ ไม่แก้ของเดิม
 * @param creds ค่าที่อ่านจาก environment
 * @param {{need?: object, interactive?: boolean, ask?: Function}} opts  interactive/ask มีไว้ให้เทสแทนที่ได้
 */
export async function promptMissingCredentials(creds = {}, opts = {}) {
  const interactive = opts.interactive ?? Boolean(process.stdin.isTTY && process.stderr.isTTY);
  const ask = opts.ask ?? askOnTerminal;
  const filled = { ...creds };
  if (!interactive) return filled;
  // โทเค็นตัวอย่างต้องล้างทิ้ง ไม่งั้นตัวตรวจของสคริปต์จะยังฟ้องว่าเป็นค่าตัวอย่าง ทั้งที่ได้รหัสผ่านมาแล้ว
  if (has(creds.bookingToken) === false) filled.bookingToken = "";
  for (const question of credentialQuestions(creds, opts.need)) {
    filled[question.key] = String((await ask(question)) ?? "").trim();
  }
  return filled;
}
