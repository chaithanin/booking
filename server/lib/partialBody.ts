/**
 * คืนเฉพาะช่องที่ผู้เรียกส่งมาจริง
 *
 * zod 4 เติมค่า default ให้ช่องที่ไม่ได้ส่งมา **แม้จะเรียก .partial() แล้ว** — ตัวอย่าง
 *
 *   roomTypeBody.partial().parse({ standardPrice: 4200000 })
 *   → { sqm: 0, bedrooms: 0, bathrooms: 0, standardPrice: 4200000, description: "" }
 *
 * ตัวจัดการ PATCH เขียนด้วยเงื่อนไข `if (b.x !== undefined)` ซึ่งถูกต้องถ้า .partial()
 * ทำงานอย่างที่ชื่อบอก แต่พอ zod เติม default มาให้ เงื่อนไขก็เป็นจริงทุกช่อง ผลคือ
 * **แก้ช่องเดียว ช่องอื่นถูกตั้งเป็นค่าว่างหมด** เช่นแก้ราคาแล้วขนาดกับจำนวนห้องน้ำ
 * กลายเป็น 0 และคำอธิบายหายไป โดยไม่มีอะไรฟ้อง
 *
 * (เจอจากของจริง: ตั้งราคาแบบห้อง 17 แบบ แล้วจำนวนห้องน้ำของ 17 แบบนั้นกลับเป็น 0)
 */
export function onlySent<T extends object>(parsed: T, raw: unknown): Partial<T> {
  const sent = new Set(raw && typeof raw === "object" ? Object.keys(raw) : []);
  const out: Partial<T> = {};
  for (const k of Object.keys(parsed) as (keyof T & string)[]) if (sent.has(k)) out[k] = parsed[k];
  return out;
}
