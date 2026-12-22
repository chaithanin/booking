import { Room } from '../types';
import { getMarinaRoomTypeImage } from '../marina';
import { getHarmoniaRoomTypeImage, isHarmoniaRoom } from '../harmonia';
import { getOlympusRoomTypeImage, isOlympusRoom } from '../olympus';
import { getImagesForProjectAndRoom } from '../imageMap';
import { getProjectUnitPlanUrl } from './projectUnitPlans';
import room2Files from '../constants/room2_files.json';

/**
 * ตรรกะหารูปห้อง (แยกออกจาก RoomDetailsModal เพื่อให้ server ใช้ทำรายงาน "ห้องที่ยังไม่มีรูป" ได้)
 * - getHardcodedImages: รูปจริงของห้องที่ฝังไว้ในโค้ด (/ROOM2, NAS map)
 * - getRoomPreview:     รูปแรกที่ใช้แสดง (รูปที่เลือกเอง → รูปจริง → แปลนตามประเภท → /soon.jpg)
 */
export const getHardcodedImages = (room: Room): string[] => {
  const projName = String((room as any).Project || '').toUpperCase().trim();
  const roomNum = String(room.Room || '').trim().toUpperCase();
  const b = String(room.Building || '').trim().toUpperCase();
  const fullRoom = roomNum.startsWith(b) || b.length > 2 ? roomNum : `${b}${roomNum}`;

  const isRoom = (target: string) => roomNum === target || fullRoom === target || fullRoom.replace(' ', '') === target.replace(' ', '');
  const isProject = (names: string[]) => names.some(n => projName.includes(n));

  // Find exact files uploaded and present in our static checklist
  const exactFiles = room2Files.filter(f => {
    const p = f.toUpperCase();
    if (isProject(['THE CLOUD', 'CLOUD PATTAYA'])) {
      if (isRoom('1112') || isRoom('A1112') || isRoom('B1112') || isRoom('C1112')) return p.includes('/1112/');
      if (isRoom('1212') || isRoom('A1212') || isRoom('B1212') || isRoom('C1212')) return p.includes('/1212/');
      if (isRoom('308') || isRoom('A308') || isRoom('B308') || isRoom('C308')) return p.includes('/308/');
      if (isRoom('412') || isRoom('A412') || isRoom('B412') || isRoom('C412')) return p.includes('/412/');
      if (isRoom('610') || isRoom('A610') || isRoom('B610') || isRoom('C610')) return p.includes('/610/');
      if (isRoom('809') || isRoom('A809') || isRoom('B809') || isRoom('C809')) return p.includes('/809/');
    }
    return false;
  }).sort((a,b) => {
    // Sort numerically by file name
    const numA = parseInt(a.split('/').pop() || '0');
    const numB = parseInt(b.split('/').pop() || '0');
    return numA - numB;
  });

  if (exactFiles.length > 0) return exactFiles;

  const createArr = (count: number, ext: string, basePath: string) => 
    Array.from({ length: count }, (_, i) => `/ROOM2/${basePath}/${i + 1}.${ext}`);

  if (isProject(['PATTAYA', 'CITY GARDEN PATTAYA']) && !isProject(['CLOUD', 'PRATUMNAK', 'TOWER'])) {

    if (isRoom('A702')) return createArr(7, 'jpg', 'City Garden Pattaya/A702');
  } else if (isProject(['PRATUMNAK'])) {
    if (isRoom('B810')) return createArr(8, 'jpg', 'City Garden Pratumnak/B810');
  } else if (isProject(['TROPICANA'])) {
    if (isRoom('608') || isRoom('A608') || isRoom('B608') || isRoom('C608')) return createArr(18, 'jpg', 'City Garden Tropicana/608');
    if (isRoom('819') || isRoom('A819') || isRoom('B819') || isRoom('C819')) return createArr(12, 'jpg', 'City Garden Tropicana/819');
  } else if (isProject(['OLYMPUS'])) {
    if (isRoom('A809-810') || isRoom('A809') || isRoom('A810') || roomNum === '809-810' || roomNum === '809' || roomNum === '810') return createArr(16, 'jpg', 'Olympus City Garden/A809-810');
    if (isRoom('B614')) return createArr(16, 'jpg', 'Olympus City Garden/B614');
  } else if (isProject(['PARADISE OCEAN VIEW', 'PARADISE'])) {
    if (isRoom('407') || isRoom('A407') || isRoom('B407') || isRoom('C407')) return createArr(21, 'jpg', 'Paradise Ocean View/407');
    if (isRoom('605') || isRoom('A605') || isRoom('B605') || isRoom('C605')) return Array.from({ length: 11 }, (_, i) => `/ROOM2/Paradise Ocean View/605/${i + 16}.jpg`);
    if (isRoom('606') || isRoom('A606') || isRoom('B606') || isRoom('C606')) return createArr(15, 'jpg', 'Paradise Ocean View/606');
    if (isRoom('702') || isRoom('A702') || isRoom('B702') || isRoom('C702')) return createArr(22, 'jpg', 'Paradise Ocean View/702');
    if (isRoom('703') || isRoom('A703') || isRoom('B703') || isRoom('C703')) return createArr(16, 'JPG', 'Paradise Ocean View/703');
  } else if (isProject(['THE CLOUD', 'CLOUD PATTAYA'])) {
    if (isRoom('1112') || isRoom('A1112') || isRoom('B1112') || isRoom('C1112')) return createArr(4, 'jpg', 'The Cloud Pattaya/1112');
    if (isRoom('1212') || isRoom('A1212') || isRoom('B1212') || isRoom('C1212')) return createArr(10, 'jpg', 'The Cloud Pattaya/1212');
    if (isRoom('308') || isRoom('A308') || isRoom('B308') || isRoom('C308')) return createArr(18, 'jpg', 'The Cloud Pattaya/308');
    if (isRoom('412') || isRoom('A412') || isRoom('B412') || isRoom('C412')) return createArr(22, 'jpg', 'The Cloud Pattaya/412');
    if (isRoom('610') || isRoom('A610') || isRoom('B610') || isRoom('C610')) return createArr(18, 'jpg', 'The Cloud Pattaya/610');
    if (isRoom('809') || isRoom('A809') || isRoom('B809') || isRoom('C809')) return [
      ...createArr(6, 'jpg', 'The Cloud Pattaya/809'),
      '/ROOM2/The Cloud Pattaya/809/7.jpeg',
      '/ROOM2/The Cloud Pattaya/809/8.jpg',
      '/ROOM2/The Cloud Pattaya/809/9.jpg'
    ];
  }

  // Harmonia: ใช้แปลนยูนิตในเครื่อง (public/HARMONIA) แทนลิงก์ Unit Plan บน GCS ของ Agency Care
  if (isProject(['HARMONIA'])) return [];

  // Fallback to our new dynamic glob search
  if (!projName) return [];
  const fullImages = getImagesForProjectAndRoom(projName, fullRoom);
  if (fullImages.length > 0) return fullImages;
  
  return getImagesForProjectAndRoom(projName, roomNum);
};

export const getRoomPreview = (room: Room, extraImages: string[] = []) => {
    if (extraImages.length > 0) return extraImages[0];

    // รูปที่ผู้ดูแลเลือกไว้เองต้องชนะกติกาอัตโนมัติด้านล่าง ไม่งั้นเลือกแล้วหน้าจอไม่เปลี่ยน
    const chosen = String(room.ImageUrl ?? '').trim();
    if (chosen) return chosen;

    const hardcoded = getHardcodedImages(room);
    if (hardcoded.length > 0) {
      return hardcoded[0];
    }

    /**
     * รูปของแบบห้องที่ผู้ดูแลอัปไว้ ต้องชนะรูปที่ฝังไว้ในโค้ดด้านล่าง
     *
     * ด้านล่างเป็นตารางที่ฝังไว้ตั้งแต่ก่อนมีระบบแบบห้อง และเลือกรูปจาก "เลขท้ายห้อง"
     * โดยไม่ดู Type ของห้องเลย อัปรูปใหม่กี่ครั้งหน้าจองก็ไม่เปลี่ยน เพราะไฟล์พวกนั้น
     * เป็นไฟล์นิ่งในโฟลเดอร์ public ที่แก้ได้ด้วยการ deploy เท่านั้น
     * (รูปจริงของห้องที่ถ่ายมาจริงๆ ยังชนะอยู่ข้างบน เพราะเป็นห้องนั้นจริง ไม่ใช่แบบแปลน)
     */
    const typeImage = String((room as any).TypeImageUrl ?? '').trim();
    if (typeImage) return typeImage;

    const projName = String((room as any).Project || '').toUpperCase().trim();

    if (projName.includes('MARINA')) {
      const marinaImg = getMarinaRoomTypeImage(room.Type);
      if (marinaImg) return marinaImg;
    }

    if (isHarmoniaRoom(room)) {
      const harmoniaImg = getHarmoniaRoomTypeImage(room);
      if (harmoniaImg) return harmoniaImg;
    }

    if (isOlympusRoom(room)) {
      const olympusImg = getOlympusRoomTypeImage(room);
      if (olympusImg) return olympusImg;
    }

    // Tower / Pratumnak / The Cloud / Tropicana / Paradise / Pattaya: แปลนยูนิตจาก Sales Kit เลือกตามขนาดห้อง
    const unitPlan = getProjectUnitPlanUrl(room);
    if (unitPlan) return unitPlan;

    const roomType = String(room.Type || '').trim();
    const b = String(room.Building || '').toUpperCase().trim();
    const isBuildingA = b === 'A' || b === 'BUILDING A' || b === 'CONDO A';
    
    const isLoveitProject = (!projName || projName.includes('LOVEIT') || projName.includes('LOVE IT')) && (['A', 'B', 'C', 'D'].includes(b) || b.startsWith('BUILDING') || !b);

    if (isLoveitProject) {
      if (isBuildingA) {
        const roomNum = String(room.Room).trim();
        const suffix = roomNum.slice(-2);
        
        switch (suffix) {
          case '01': return "/T/TA002.jpg";
          case '02': return "/T/TA001.jpg";
          case '03': return "/T/TA008.jpg";
          case '04': return "/T/TA002.jpg";
          case '05': return "/T/TA001.jpg";
          case '06': return "/T/TA002.jpg";
          case '07': return "/T/TA003.jpg";
          case '08': return "/T/TA002.jpg";
          case '09': return "/T/TA001.jpg";
          case '10': return "/T/TA005.jpg";
          case '11': return "/T/TA005.jpg";
          case '12': return "/T/TA005.jpg";
          case '13': return "/T/TA001.jpg";
          case '14': return "/T/TA002.jpg";
          case '15': return "/T/TA004.jpg";
          case '16': return "/T/TA001.jpg";
          case '17': return "/T/TA002.jpg";
          case '18': return "/T/TA006.jpg";
          case '19': return "/T/TA006.jpg";
          case '20': return "/T/TA006.jpg";
          case '21': return "/T/TA001.jpg";
          case '22': return "/T/TA007.jpg";
          case '23': return "/T/TA002.jpg";
          case '24': return "/T/TA001.jpg";
        }

        if (roomType.includes('TYPE 001') || roomType.includes('TYPE001')) return "/T/TA001.jpg";
        if (roomType.includes('TYPE 002') || roomType.includes('TYPE002')) return "/T/TA002.jpg";
        if (roomType.includes('TYPE 003') || roomType.includes('TYPE003')) return "/T/TA003.jpg";
        if (roomType.includes('TYPE 004') || roomType.includes('TYPE004')) return "/T/TA004.jpg";
        if (roomType.includes('TYPE 005') || roomType.includes('TYPE005')) return "/T/TA005.jpg";
        if (roomType.includes('TYPE 006') || roomType.includes('TYPE006')) return "/T/TA006.jpg";
        if (roomType.includes('TYPE 007') || roomType.includes('TYPE007')) return "/T/TA007.jpg";
        if (roomType.includes('TYPE 008') || roomType.includes('TYPE008')) return "/T/TA008.jpg";
        if (roomType.includes('TYPE 009') || roomType.includes('TYPE009')) return "/T/TA009.jpg";
        if (roomType.includes('TYPE 010') || roomType.includes('TYPE010')) return "/T/TA010.jpg";
      }

      if (String(room.Building).toUpperCase().includes('B')) {
        const roomNum = String(room.Room).trim();
        const suffix = roomNum.slice(-2);
        
        switch (suffix) {
          case '01': return "/T/TB004.jpg";
          case '02': return "/T/TB001.jpg";
          case '03': return "/T/TB007.jpg";
          case '04': return "/T/TB008.jpg";
          case '05': return "/T/TB006.jpg";
          case '06': return "/T/TB005.jpg";
          case '07': return "/T/TB001.jpg";
          case '08': return "/T/TB004.jpg";
          case '09': return "/T/TB002.jpg";
          case '10': return "/T/TB001.jpg";
          case '11': return "/T/TB002.jpg";
          case '12': return "/T/TB011.jpg";
          case '13': return "/T/TB002.jpg";
          case '14': return "/T/TB001.jpg";
          case '15': return "/T/TB002.jpg";
          case '16': return "/T/TB001.jpg";
          case '17': return "/T/TB002.jpg";
          case '18': return "/T/TB001.jpg";
          case '19': return "/T/TB002.jpg";
          case '20': return "/T/TB003.jpg";
          case '21': return "/T/TB002.jpg";
          case '22': return "/T/TB001.jpg";
          case '23': return "/T/TB002.jpg";
          case '24': return "/T/TB003.jpg";
          case '25': return "/T/TB009.jpg";
        }

        if (roomType.includes('TYPE 001') || roomType.includes('TYPE001')) return "/T/TB001.jpg";
        if (roomType.includes('TYPE 002') || roomType.includes('TYPE002')) return "/T/TB002.jpg";
        if (roomType.includes('TYPE 003') || roomType.includes('TYPE003')) return "/T/TB001.jpg";
        if (roomType.includes('TYPE 004') || roomType.includes('TYPE004')) return "/T/TB004.jpg";
        if (roomType.includes('TYPE 005') || roomType.includes('TYPE005')) return "/T/TB005.jpg";
        if (roomType.includes('TYPE 006') || roomType.includes('TYPE006')) return "/T/TB006.jpg";
        if (roomType.includes('TYPE 007') || roomType.includes('TYPE007')) return "/T/TB007.jpg";
        if (roomType.includes('TYPE 008') || roomType.includes('TYPE008')) return "/T/TB008.jpg";
        if (roomType.includes('TYPE 009') || roomType.includes('TYPE009')) return "/T/TB009.jpg";
        if (roomType.includes('TYPE 010') || roomType.includes('TYPE010')) return "/T/TB011.jpg";
      }

      if (String(room.Building).toUpperCase().includes('C')) {
        const roomNum = String(room.Room).trim();
        const suffix = roomNum.slice(-2);
        
        switch (suffix) {
          case '01': return "/T/TC1.jpg";
          case '02': return "/T/TC2.jpg";
          case '03': return "/T/TC11.jpg";
          case '04': return "/T/TC10.jpg";
          case '05': return "/T/tc09.jpg";
          case '06': return "/T/tc09.jpg";
          case '07': return "/T/TC5.jpg";
          case '08': return "/T/TC2.jpg";
          case '09': return "/T/TC1.jpg";
          case '10': return "/T/TC7.jpg";
          case '11': return "/T/TC6.jpg";
          case '12': return "/T/TC7.jpg";
          case '13': return "/T/TC2.jpg";
          case '14': return "/T/TC1.jpg";
          case '15': return "/T/TC4.jpg";
          case '16': return "/T/TC3.jpg";
          case '17': return "/T/TC5.jpg";
          case '18': return "/T/TC1.jpg";
          case '19': return "/T/TC2.jpg";
          case '20': return "/T/TC1.jpg";
          case '21': return "/T/TC2.jpg";
          case '22': return "/T/TC8.jpg";
        }
      }

      if (String(room.Building).toUpperCase().includes('D')) {
        const roomNum = String(room.Room).trim();
        const suffix = roomNum.slice(-2);
        
        switch (suffix) {
          case '01': return "/T/TD01.jpg";
          case '02': return "/T/TD02.jpg";
          case '03': return "/T/TD08.jpg";
          case '04': return "/T/TD02.jpg";
          case '05': return "/T/TD01.jpg";
          case '06': return "/T/TD05.png";
          case '07': return "/T/TD02.jpg";
          case '08': return "/T/TD01.jpg";
          case '09': return "/T/TD04.jpg";
          case '10': return "/T/TD02.jpg";
          case '11': return "/T/TD01.jpg";
          case '12': return "/T/TD09.png";
          case '13': return "/T/TD02.jpg";
          case '14': return "/T/TD01.jpg";
          case '15': return "/T/TD06.jpg";
          case '16': return "/T/TD01.jpg";
          case '17': return "/T/TD05.png";
          case '18': return "/T/TD03.jpg";
          case '19': return "/T/TD01.jpg";
          case '20': return "/T/TD02.jpg";
          case '21': return "/T/TD02.jpg";
          case '22': return "/T/TD02.jpg";
          case '23': return "/T/TD07.jpg";
          case '24': return "/T/TD09.png";
        }
      }
    }

    if (String(room.Building).toUpperCase() === 'LUMINA' || String(room.Building).toUpperCase().includes('HOUSE')) {
      const roomNumSuffix = String(room.Room).toUpperCase().replace('L', '');
      switch (roomNumSuffix) {
        case '10': return "/LB.jpg";
        case '11': return "/LA.jpg";
        case '12': return "/LA.jpg";
        case '13': return "/LA.jpg";
        case '14': return "/LA.jpg";
        case '15': return "/LA.jpg";
        case '16': return "/LA.jpg";
        case '17': return "/LA.jpg";
        case '18': return "/LC.jpg";
        case '19': return "/LA.jpg";
        case '20': return "/LA.jpg";
        case '21': return "/LA.jpg";
        case '22': return "/LA.jpg";
        case '23': return "/LB.jpg";
        case '24': return "/LA.jpg";
      }
    }

    // LUMINA Houses specific previews fallback by type
    const roomTypeUpper = roomType.toUpperCase();
    if (roomTypeUpper.includes('BLISS') || roomTypeUpper.includes('LOVE VILLA')) return "/LA.jpg";
    if (roomTypeUpper.includes('AUPHORIA')) return "/LB.jpg";
    if (roomTypeUpper.includes('COSMICA')) return "/LC.jpg";

    // If it's Lumina but none of the above matched, default to LA for Lumina
    if (String(room.Building).toUpperCase().includes('LUMINA') || String(room.Room || '').startsWith('L')) {
      return "/LA.jpg";
    }

    const roomStrUpper = String(room.Room || '').toUpperCase();
    
    // Custom mapping for Love it based on Room ID
    if (roomStrUpper.startsWith('D')) {
      if (roomStrUpper.endsWith('10')) return "/T/TD02.jpg"; // 110, 210, etc.
      if (roomStrUpper.endsWith('05')) return "/T/TD01.jpg"; // 105, 205, etc.
      if (roomStrUpper.endsWith('06')) return "/T/TD05.png"; // 106, 206, etc. (TD05 is a .png file)
      if (roomStrUpper.endsWith('15')) return "/T/TD06.jpg"; // 115, 215, etc.
      if (roomStrUpper.endsWith('21')) return "/T/TD02.jpg"; // 121, 221, etc.
    }
    
    if (roomStrUpper.startsWith('C')) {
      if (roomStrUpper.endsWith('03')) return "/T/TC11.jpg"; // 103, 203, etc.
    }

    // Fallback logic for other buildings (Love it condo)
    const sizeStr = String(room.Size).toUpperCase();
    const sizeValue = parseFloat(sizeStr.replace(/[^0-9.]/g, ''));
    
    if (sizeValue === 39) return "/T/T003.jpg";
    if (sizeValue === 52) return "/T/T004.jpg";
    if (sizeValue === 41) return "/T/T007.jpg";
    if (sizeValue === 65) return "/T/T009.jpg";
    if (sizeValue === 62.32) return "/T/T010.jpg";
    
    return "/soon.jpg";
  };


/** photo = รูปห้องจริง, plan = แปลน/เรนเดอร์/รูปประเภทห้อง, none = ไม่มีรูป (รวม placeholder /soon.jpg) */
export type ImageKind = 'photo' | 'plan' | 'none';

export const PLACEHOLDER_IMAGE = '/soon.jpg';

const PLAN_PATTERNS: RegExp[] = [
  /^\/T\//i,                       // LOVEIT type plans (/T/TA001.jpg ...)
  /^\/L[ABC]\.jpg$/i,              // LUMINA house types
  /\/MARINA\//i,                   // Marina unit-type plans
  /\/HARMONIA\//i,                 // Harmonia unit-type plans / floor plans
  /\/OLYMPUS\//i,                  // Olympus unit-type plans / building plans
  /Unit(%20| )Plan/i,              // Harmonia unit plans
  /ChatGPT/i,                      // AI renders
  /\/UNI_\d+_/i,                   // CGT unit plans
  /\/(CGP|CGPR|CGT|CGTR|OPL|POV|TCP|HCP)(%20| )[A-Z]?\d+[^/]*\/[^/]*\.png$/i, // "<code> <room>/2Bedroom70.png"
  /(^|\/)(studio|\d?bedroom\d*|\d?bed(room)?(corner)?)[^/]*\.(png|jpe?g|webp|svg)$/i,
];

export const classifyImage = (url: string): ImageKind => {
  const u = String(url || '').trim();
  if (!u || u === PLACEHOLDER_IMAGE) return 'none';
  if (u.startsWith('data:')) return 'photo'; // รูปที่อัปโหลดเอง (base64) ถือเป็นรูปจริง
  return PLAN_PATTERNS.some((re) => re.test(u)) ? 'plan' : 'photo';
};

export interface RoomImageSummary {
  photos: string[];
  plans: string[];
  sources: string[];
}

/**
 * รวมรูปทุกแหล่งของห้องหนึ่ง แล้วแยกเป็นรูปจริง / แปลน
 * @param detailImages รูปจาก RoomDetail (ที่อัปโหลดผ่านหน้าแก้ไข)
 */
export const summarizeRoomImages = (room: Room, detailImages: string[] = []): RoomImageSummary => {
  const photos = new Set<string>();
  const plans = new Set<string>();
  const sources = new Set<string>();
  const counted = new Set<string>();
  const add = (url: string, source: string) => {
    const kind = classifyImage(url);
    if (kind === 'none') return;
    // รูปเดียวกันอาจมาจากหลายแหล่ง (เช่น รูปที่เลือกเองก็เป็นค่าที่ getRoomPreview คืนมาด้วย)
    // นับแหล่งแรกที่เจอซึ่งเจาะจงกว่า ไม่ให้รายงานว่ามาจาก "preview" ซ้ำอีกแหล่ง
    if (counted.has(url)) return;
    counted.add(url);
    (kind === 'photo' ? photos : plans).add(url);
    if (kind === 'photo') sources.add(source);
  };
  if (room.ImageUrl) add(String(room.ImageUrl), 'room.imageUrl');
  for (const u of detailImages) add(String(u), 'room-details');
  for (const u of getHardcodedImages(room)) add(u, 'hardcoded');
  const preview = getRoomPreview(room);
  if (preview) add(preview, 'preview');
  return { photos: [...photos], plans: [...plans], sources: [...sources] };
};
