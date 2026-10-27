/**
 * หน้าโหลด — ใช้ตอนที่ React ขึ้นแล้วแต่ยังรอข้อมูลห้อง
 *
 * หน้าตาต้องเหมือนหน้าโหลดตัวแรกใน index.html เป๊ะ เพราะสองอันนี้สลับกันตอนแอปเริ่มทำงาน
 * ถ้าหน้าตาต่างกันผู้ใช้จะเห็นภาพกระพริบ · แก้ที่นี่แล้วต้องไปแก้ใน index.html ด้วย
 *
 * ที่ต้องมีสองชุดเพราะอันใน index.html ต้องขึ้นก่อนที่ไฟล์ JS จะโหลดเสร็จ
 * จะ import คอมโพเนนต์นี้ไปใช้ตรงนั้นไม่ได้
 */
export const SplashScreen: React.FC = () => (
  <div
    className="fixed inset-0 z-50 flex items-center justify-center p-6"
    style={{ background: 'radial-gradient(120% 90% at 25% 15%, #faf2e8 0%, #efe7da 45%, #ddd1c2 100%)' }}
    role="status"
    aria-label="Loading"
  >
    <img
      src="/splash.webp"
      alt="Chaithanin"
      className="w-full max-w-[860px] max-h-[70vh] object-contain rounded-[18px] splash-breathe"
      style={{ boxShadow: '0 24px 60px -24px rgba(90, 70, 45, 0.35), 0 2px 8px rgba(90, 70, 45, 0.08)' }}
    />
  </div>
);
