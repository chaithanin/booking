/**
 * รูปโครงการ (ภาพการตลาด/เรนเดอร์) ที่แสดงใต้แปลนในหน้ารายละเอียดห้อง — ไฟล์อยู่ใน public/<โฟลเดอร์>/
 * โครงการที่ยังไม่มีชุดรูปจะไม่แสดงส่วนนี้ (เพิ่มโครงการใหม่ = ใส่ชุดรูปในแผนที่ด้านล่าง)
 */
export type GalleryPhoto = { src: string; th: string; en: string };
export type ProjectGallery = { match: string[]; photos: GalleryPhoto[] };

const photoIn = (dir: string) => (n: number, th: string, en: string): GalleryPhoto => ({ src: `/${dir}/${String(n).padStart(2, '0')}.webp`, th, en });
const loveit = photoIn('LOVEIT-GALLERY');
const tower = photoIn('CGT-GALLERY');
const pratumnak = photoIn('CGP-GALLERY');
const tropicana = photoIn('CGTR-GALLERY');
const harmonia = photoIn('HARMONIA-GALLERY');
const marina = photoIn('MARINA-GALLERY');
const olympus = photoIn('OLYMPUS-GALLERY');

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
  {
    match: ['CITY GARDEN TOWER'],
    photos: [
      tower(1, 'คาเฟ่และเคาน์เตอร์บาร์', 'Café and bar counter'),
      tower(2, 'ห้องพักผ่อนและโต๊ะพูล', 'Lounge and pool table'),
      tower(3, 'ฟิตเนส', 'Fitness'),
      tower(4, 'ลานสวนและม้านั่งไม้', 'Garden courtyard'),
      tower(5, 'ล็อบบี้และเลานจ์', 'Lobby lounge'),
      tower(6, 'ห้องสตีม', 'Steam room'),
      tower(7, 'ห้องซาวน่า', 'Sauna'),
      tower(8, 'สระว่ายน้ำ', 'Swimming pool'),
      tower(9, 'อาคารมองจากด้านล่าง', 'The tower from below'),
      tower(10, 'อาคารและลานสวน', 'Tower and garden courtyard'),
      tower(11, 'ระเบียงดาดฟ้ายามค่ำคืน', 'Sky terrace at night'),
      tower(12, 'อาคารและสระน้ำในสวน', 'Tower and garden pond'),
      tower(13, 'วิวเมืองพัทยายามค่ำคืน', 'Pattaya city view at night'),
      tower(14, 'อาคารยามแดดจ้า', 'The tower in the sun'),
      tower(15, 'วิวจากระเบียงห้องยามค่ำคืน', 'Night view from a balcony'),
      tower(16, 'ระเบียงดาดฟ้ายามพระอาทิตย์ตก', 'Sky terrace at sunset'),
      tower(17, 'อาคารและสระว่ายน้ำ', 'Tower and pool'),
      tower(18, 'สระว่ายน้ำลายเรขาคณิต', 'Geometric-tile pool'),
      tower(19, 'ลานสวนหน้าล็อบบี้', 'Garden in front of the lobby'),
      tower(20, 'ยอดอาคาร', 'The tower top'),
    ],
  },
  {
    match: ['CITY GARDEN PRATUMNAK'],
    photos: [
      pratumnak(1, 'ทางเข้าอาคารและบันไดไฟ', 'Entrance and lit steps'),
      pratumnak(2, 'อาคารมองจากด้านล่าง', 'The building from below'),
      pratumnak(3, 'สระว่ายน้ำมองจากหน้าต่าง', 'Pool seen from a window'),
      pratumnak(4, 'ต้นปาล์มและตัวอาคาร', 'Palm and façade'),
      pratumnak(5, 'ตัวอาคารยามแดดจ้า', 'The building in the sun'),
      pratumnak(6, 'อาคารและสระว่ายน้ำ', 'Building and pool'),
      pratumnak(7, 'สวนดอกกุหลาบ', 'Rose garden'),
      pratumnak(8, 'อาคารยามพลบค่ำ', 'Buildings at dusk'),
      pratumnak(9, 'ฟิตเนสยามค่ำคืน', 'Fitness at night'),
      pratumnak(10, 'ลานสวนยามพลบค่ำ', 'Courtyard at dusk'),
      pratumnak(11, 'สระว่ายน้ำและสวนหญ้า', 'Pool and lawn'),
      pratumnak(12, 'มุมสระว่ายน้ำและสวน', 'Pool corner and garden'),
      pratumnak(13, 'สระว่ายน้ำระหว่างอาคาร', 'Pool between the buildings'),
      pratumnak(14, 'ทางเดินสวนกุหลาบยามเย็น', 'Rose garden walk at sunset'),
      pratumnak(15, 'สระว่ายน้ำและเตียงอาบแดด', 'Pool and sun loungers'),
      pratumnak(16, 'สระว่ายน้ำยามพลบค่ำ', 'Pool at dusk'),
      pratumnak(17, 'สวนและม้านั่งริมสระยามค่ำ', 'Poolside seating at night'),
      pratumnak(18, 'สระว่ายน้ำและเตียงอาบแดดริมอาคาร', 'Pool and loungers by the building'),
      pratumnak(19, 'ลายเหล็กดัดและแผงไม้ระแนง', 'Ironwork balcony and timber fins'),
      pratumnak(20, 'อาคารและต้นไม้มองจากด้านล่าง', 'The building and trees from below'),
      pratumnak(21, 'ทางเดินริมสระว่ายน้ำ', 'Poolside walkway'),
    ],
  },
  {
    match: ['CITY GARDEN TROPICANA'],
    photos: [
      tropicana(1, 'ฟิตเนส', 'Fitness'),
      tropicana(2, 'อาคารยามพลบค่ำ', 'The building at dusk'),
      tropicana(3, 'เครื่องออกกำลังกาย', 'Gym equipment'),
      tropicana(4, 'ลานสระว่ายน้ำและสวนยามค่ำ', 'Pool garden at night'),
      tropicana(5, 'ทางเดินสวน', 'Garden path'),
      tropicana(6, 'ห้องซาวน่า', 'Sauna'),
      tropicana(7, 'ระเบียงห้องติดสระว่ายน้ำ', 'Balcony beside the pool'),
      tropicana(8, 'ห้องล็อกเกอร์และห้องน้ำ', 'Locker and changing room'),
      tropicana(9, 'ฟิตเนสและวิวสวน', 'Fitness with garden view'),
      tropicana(10, 'ล็อบบี้และเลานจ์', 'Lobby lounge'),
      tropicana(11, 'สระว่ายน้ำและเตียงอาบแดด', 'Pool and sun loungers'),
      tropicana(12, 'สระว่ายน้ำหน้าห้อง (Pool Access)', 'Pool beside the units'),
      tropicana(13, 'อาคารยามค่ำคืน', 'The building at night'),
      tropicana(14, 'ดอกไม้และระเบียงห้อง', 'Flowers and balcony'),
      tropicana(15, 'ต้นลีลาวดีและระเบียงริมสระ', 'Plumeria and poolside balcony'),
      tropicana(16, 'ลานกลางและฟิตเนส', 'Courtyard and fitness'),
      tropicana(17, 'สวนและตัวอาคารยามพลบค่ำ', 'Garden and building at dusk'),
      tropicana(18, 'ฟิตเนสและห้องเปลี่ยนเสื้อผ้า', 'Fitness and changing room'),
      tropicana(19, 'สะพานข้ามสระว่ายน้ำ', 'Bridge over the pool'),
      tropicana(20, 'ระเบียงและสวนลีลาวดี', 'Balcony and plumeria garden'),
    ],
  },
  {
    match: ['HARMONIA'],
    photos: [
      harmonia(1, 'สระว่ายน้ำและลานกระเบื้องโมเสก (ภาพจำลอง)', 'Pool and mosaic promenade (render)'),
      harmonia(2, 'ภาพมุมสูงของโครงการ (ภาพจำลอง)', 'Aerial view of the project (render)'),
      harmonia(3, 'สระว่ายน้ำบนดาดฟ้า (ภาพจำลอง)', 'Rooftop pools (render)'),
      harmonia(4, 'ซุ้มเสาและสระว่ายน้ำ (ภาพจำลอง)', 'Colonnade and pool (render)'),
      harmonia(5, 'ดาดฟ้าพร้อมสระและเลานจ์ (ภาพจำลอง)', 'Rooftop pool and lounge (render)'),
      harmonia(6, 'ซุ้มทางเข้าหน้าโครงการ (ภาพจำลอง)', 'Entrance colonnade (render)'),
      harmonia(7, 'ซุ้มเสาจากถนน (ภาพจำลอง)', 'Colonnade from the street (render)'),
      harmonia(8, 'สระว่ายน้ำและอาคารโค้ง (ภาพจำลอง)', 'Pool and curved building (render)'),
      harmonia(9, 'สะพานข้ามสระ (ภาพจำลอง)', 'Bridge over the pool (render)'),
      harmonia(10, 'สระว่ายน้ำลายโมเสกและสวน (ภาพจำลอง)', 'Mosaic pool and garden (render)'),
      harmonia(11, 'คลับเฮาส์และฟิตเนส (ภาพจำลอง)', 'Clubhouse and fitness (render)'),
      harmonia(12, 'ลานนั่งเล่นและสระยาว (ภาพจำลอง)', 'Terrace and long pool (render)'),
      harmonia(13, 'สระว่ายน้ำมองจากบนสวน (ภาพจำลอง)', 'Pool seen above the garden (render)'),
    ],
  },
  {
    match: ['MARINA'],
    photos: [
      marina(1, 'สระสกายพูลและผนังต้นไม้ (ภาพจำลอง)', 'Sky pool and green wall (render)'),
      marina(2, 'อาคารยามค่ำและสกายพูล (ภาพจำลอง)', 'Tower and sky pool at dusk (render)'),
      marina(3, 'อินฟินิตี้พูลบนดาดฟ้ายามพระอาทิตย์ตก (ภาพจำลอง)', 'Rooftop infinity pool at sunset (render)'),
      marina(4, 'เตียงอาบแดดริมสระมองทะเล (ภาพจำลอง)', 'Sunbeds by the pool facing the sea (render)'),
      marina(5, 'ตึกคู่ยามค่ำคืน (ภาพจำลอง)', 'The twin towers at night (render)'),
      marina(6, 'ตึกคู่มองจากด้านล่าง (ภาพจำลอง)', 'The twin towers from below (render)'),
      marina(7, 'ภาพมุมสูงของตึกคู่และเมืองพัทยา (ภาพจำลอง)', 'Aerial view of the towers and Pattaya (render)'),
      marina(8, 'สกายเลานจ์ชมวิว (ภาพจำลอง)', 'Sky lounge with city views (render)'),
      marina(9, 'เตียงอาบแดดในสระยามเย็น (ภาพจำลอง)', 'Sunbeds in the pool at dusk (render)'),
      marina(10, 'ดินเนอร์บนที่สูงชมวิวเมือง (ภาพประกอบ)', 'Dinner above the city (illustration)'),
    ],
  },
  {
    match: ['OLYMPUS'],
    photos: [
      olympus(1, 'สระว่ายน้ำและโคมไฟคลาสสิก', 'Pool and classic lantern'),
      olympus(2, 'บันไดทางเข้ายามค่ำคืน', 'Entrance steps at night'),
      olympus(3, 'ทางเดินริมสระยามค่ำคืน', 'Poolside walk at night'),
      olympus(4, 'ซุ้มเสาโครินเทียน', 'Corinthian colonnade'),
      olympus(5, 'สระว่ายน้ำและเตียงอาบแดดยามกลางวัน', 'Pool and loungers by day'),
      olympus(6, 'ประติมากรรมสิงโตและซุ้มเสายามค่ำ', 'Lion sculpture and colonnade at night'),
      olympus(7, 'สระว่ายน้ำมุมต่ำ', 'Pool at water level'),
      olympus(8, 'เงาสะท้อนอาคารบนสระ', 'Building reflected in the pool'),
      olympus(9, 'ฟิตเนส', 'Fitness'),
      olympus(10, 'สะพานและสระว่ายน้ำ', 'Bridge and pool'),
      olympus(11, 'สระว่ายน้ำยามค่ำคืนและตัวอาคาร', 'Pool and buildings at night'),
      olympus(12, 'เตียงอาบแดดและร่มริมสระ', 'Loungers and parasol by the pool'),
      olympus(13, 'ทางเดินสวนริมอาคาร', 'Garden walk along the buildings'),
      olympus(14, 'แจกันและสระว่ายน้ำยามค่ำ', 'Urn and pool at night'),
      olympus(15, 'แจกันคลาสสิกริมสระยามพลบค่ำ', 'Classic urns by the pool at dusk'),
      olympus(16, 'สระว่ายน้ำและผนังลายใบไม้ยามค่ำ', 'Pool and leaf-pattern screens at night'),
      olympus(17, 'ต้นลีลาวดีและแจกันริมสระ', 'Bougainvillea urn and pool'),
      olympus(18, 'ทางเดินริมสระยามพลบค่ำ', 'Poolside path at dusk'),
      olympus(19, 'สระว่ายน้ำมองจากสะพานยามค่ำคืน', 'Pool seen from the bridge at night'),
    ],
  },
];

export const projectGalleryOf = (project: unknown, galleries: ProjectGallery[] = PROJECT_GALLERIES): GalleryPhoto[] => {
  const p = String(project ?? '').toUpperCase().trim();
  return p ? galleries.find((g) => g.match.some((k) => p.includes(k)))?.photos ?? [] : [];
};
