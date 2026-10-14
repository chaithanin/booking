/**
 * ตัวเลขต่อท้าย URL รูป (`?v=`) ให้เบราว์เซอร์โหลดรูปใหม่หลัง deploy แทนที่จะใช้ของเก่าใน cache
 *
 * แยกออกมาจาก lib/utils.ts เพื่อให้โมดูลที่ utils เรียกใช้ (เช่น lib/loveitPlans.ts)
 * นำไปใช้ได้โดยไม่เกิด import วนกลับหากัน
 */
export const APP_CACHE_BUSTER = new Date().getTime();
