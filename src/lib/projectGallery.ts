/**
 * รูปโครงการ (ภาพการตลาด/เรนเดอร์) ที่แสดงใต้แปลนในหน้ารายละเอียดห้อง — ไฟล์อยู่ใน public/<โฟลเดอร์>/
 * โครงการที่ยังไม่มีชุดรูปจะไม่แสดงส่วนนี้ (เพิ่มโครงการใหม่ = ใส่ชุดรูปในแผนที่ด้านล่าง)
 */
export type GalleryPhoto = { src: string; th: string; en: string };
export type ProjectGallery = { match: string[]; photos: GalleryPhoto[] };

const loveit = (n: number, th: string, en: string): GalleryPhoto => ({ src: `/LOVEIT-GALLERY/${String(n).padStart(2, '0')}.webp`, th, en });

export const PROJECT_GALLERIES: ProjectGallery[] = [
  {
    match: ['LOVEIT', 'LOVE IT'],
    photos: [
      loveit(1, 'ร้านเครื่องดื่มริมสระ', 'Poolside bar'),
      loveit(2, 'โซฟาริมสระ', 'Poolside lounge'),
      loveit(3, 'คาเฟ่ริมสระ', 'Poolside café'),
      loveit(4, 'บาร์ชมพระอาทิตย์ตก', 'Sunset bar'),
      loveit(5, 'ดินเนอร์ริมสระยามค่ำคืน', 'Poolside dinner at night'),
      loveit(6, 'ห้องซาวน่า', 'Sauna'),
      loveit(7, 'สระว่ายน้ำสกายพูลบนดาดฟ้า', 'Rooftop sky pool'),
      loveit(8, 'ทางเดินสวนลีลาวดี', 'Plumeria garden walk'),
      loveit(9, 'น้ำตกและสระลากูน', 'Waterfall and lagoon pool'),
      loveit(10, 'ทัศนียภาพโครงการจากมุมสูง', 'Aerial view of the project'),
      loveit(11, 'Love it Coffee & Co.', 'Love it Coffee & Co.'),
      loveit(12, 'คาเฟ่ริมสระลากูน', 'Lagoon-side café'),
      loveit(13, 'ฟิตเนส', 'Fitness'),
      loveit(14, 'ห้องเกมและพูล', 'Game room'),
      loveit(15, 'ห้องกอล์ฟซิมูเลเตอร์', 'Golf simulator'),
      loveit(16, 'อ่างน้ำแข็งและอ่างน้ำร้อน', 'Ice bath and hot tub'),
      loveit(17, 'ล็อบบี้', 'Lobby'),
      loveit(18, 'ทางเข้าโครงการ', 'Entrance'),
      loveit(19, 'สระลากูนและสวนดอกไม้', 'Lagoon pool and flower garden'),
      loveit(20, 'เคาน์เตอร์บาร์ริมสระ', 'Poolside bar counter'),
    ],
  },
];

export const projectGalleryOf = (project: unknown, galleries: ProjectGallery[] = PROJECT_GALLERIES): GalleryPhoto[] => {
  const p = String(project ?? '').toUpperCase().trim();
  return p ? galleries.find((g) => g.match.some((k) => p.includes(k)))?.photos ?? [] : [];
};
