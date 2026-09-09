import React, { useState, useEffect } from 'react';
import { Room, RoomStatus } from '../types';
import { formatCurrency, formatDisplayPrice, getStatusColor, cn, getBookingFee, getRoomPrice, formatRoomType } from '../lib/utils';
import { X, MapPin, Ruler, Eye, Tag, Calendar, User, Phone, CheckCircle2, Clock, Edit2, ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { OtherProjectEditModal } from './OtherProjectEditModal';
import { apiFetch } from '../lib/apiClient';
import { getMarinaRoomTypeImage } from '../marina';
import { useT } from '../i18n';
import { QuotationModal } from './QuotationModal';

interface RoomDetailsModalProps {
  room: Room | null;
  onClose: () => void;
  onUpdateStatus: (roomId: string, data: any) => void;
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  buildingMap?: { [roomId: string]: { x: number; y: number; lx?: number; ly?: number; ux?: number; uy?: number } };
  isOtherProject?: boolean;
}

import { getImagesForProjectAndRoom } from '../imageMap';
import room2Files from '../constants/room2_files.json';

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

  // Fallback to our new dynamic glob search
  if (!projName) return [];
  const fullImages = getImagesForProjectAndRoom(projName, fullRoom);
  if (fullImages.length > 0) return fullImages;
  
  return getImagesForProjectAndRoom(projName, roomNum);
};

export const getRoomPreview = (room: Room, extraImages: string[] = []) => {
    if (extraImages.length > 0) return extraImages[0];
    
    const hardcoded = getHardcodedImages(room);
    if (hardcoded.length > 0) {
      return hardcoded[0];
    }
    
    const projName = String((room as any).Project || '').toUpperCase().trim();

    if (projName.includes('MARINA')) {
      const marinaImg = getMarinaRoomTypeImage(room.Type);
      if (marinaImg) return marinaImg;
    }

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

export const RoomDetailsModal: React.FC<RoomDetailsModalProps> = ({ 
  room, 
  onClose, 
  onUpdateStatus, 
  isLoggedIn = false,
  isAdmin = false,
  buildingMap = {},
  isOtherProject = false
}) => {
  const { t } = useT();
  const [customerName, setCustomerName] = React.useState('');
  const [customerMobile, setCustomerMobile] = React.useState('');
  const [quota, setQuota] = React.useState<'TC' | 'FQ' | 'TQ' | ''>('');
  const [isZoomed, setIsZoomed] = React.useState(false);
  const [currentImageIndex, setCurrentImageIndex] = React.useState(0);
  const [isEditingExtra, setIsEditingExtra] = useState(false);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraImages, setExtraImages] = useState<string[]>([]);
  const [previewImageStr, setPreviewImageStr] = useState<string | null>(null);
  const [showQuotation, setShowQuotation] = useState(false);

  const projNameRaw = String((room as any)?.Project || '').toUpperCase().trim();
  const isActualOtherProject = isOtherProject || (projNameRaw && projNameRaw !== 'PROJECT LUMINA' && projNameRaw !== 'LUMINA');

  React.useEffect(() => {
    if (room) {
      setCustomerName(room.Customer || '');
      setCustomerMobile(room.Mobile ? room.Mobile.replace('+66', '') : '');
      setQuota(room.Quota || '');
      
      setExtraDesc('');
      setExtraImages([]);
      setCurrentImageIndex(0);
      setPreviewImageStr(null);
      
      if (isActualOtherProject) {
        const fetchDetails = async () => {
          let fbImages: string[] = [];
          try {
            const docId = encodeURIComponent(`${room.Project}_${room.Building}_${room.Room}`);
            const res = await apiFetch<{ data: { description?: string; images?: string[] } | null }>(`/api/room-details/${docId}`);
            if (res?.data) {
              setExtraDesc(res.data.description || '');
              fbImages = res.data.images || [];
            } else {
              setExtraDesc('');
            }
          } catch(e) {
            console.warn("Could not fetch firebase details", e);
          } finally {
            const hardcoded = getHardcodedImages(room);
            const remainingHardcoded = hardcoded.slice(1);
            
            // Merge remaining hardcoded and fbImages, ensuring no duplicates
            const allExtra = [...new Set([...remainingHardcoded, ...fbImages])];
            setExtraImages(allExtra);
          }
        };
        fetchDetails();
      }
    }
  }, [room, isActualOtherProject]);

  if (!room) return null;

  const roomTypeNormalized = String(room.Type || '').toLowerCase().trim();
  const isLobby = roomTypeNormalized === 'robby' || roomTypeNormalized === 'lobby';
  const isAvailable = room.Status === 'Available' && !isLobby;

  const hardcoded = getHardcodedImages(room);
  let combinedImagesLocal = [getRoomPreview(room)];

  if (extraImages.length > 0) {
    // If there are extra images, append them to the preview image
    // Then we will filter out soon.jpg if other images exist
    combinedImagesLocal = [getRoomPreview(room), ...extraImages];
  } else if (hardcoded.length > 1) {
    combinedImagesLocal = hardcoded;
  }
  
  if (combinedImagesLocal.length > 1) {
    combinedImagesLocal = combinedImagesLocal.filter(img => img !== '/soon.jpg');
  }
  
  const hasMultipleImages = combinedImagesLocal.length > 1;

  const handleStatusUpdate = (status: RoomStatus) => {
    let bookingId = room.BookingID;
    if ((status === 'Booked' || status === 'Waiting Payment') && !bookingId) {
      bookingId = customerMobile || String(Date.now()).slice(-8);
    }

    const clearInfo = status === 'Available';

    onUpdateStatus(room.Room, {
      Status: status,
      Customer: clearInfo ? '' : (customerName || room.Customer || ''),
      Mobile: clearInfo ? '' : (customerMobile ? '+66' + customerMobile : (room.Mobile || '')),
      BookingID: clearInfo ? '' : (bookingId || ''),
      Note: clearInfo ? '' : (room.Note || ''),
      Sale: clearInfo ? '' : (room.Sale || ''),
      Agency: clearInfo ? '' : (room.Agency || ''),
      Quota: clearInfo ? '' : (quota || room.Quota || ''),
      timestamp: new Date().toISOString()
    });
  };

  if (showQuotation) {
    return (
      <AnimatePresence>
        <QuotationModal 
          key="quotation-modal"
          room={room}
          roomPlanSrc={previewImageStr || combinedImagesLocal[0]}
          onClose={onClose}
        />
      </AnimatePresence>
    );
  }

  return (
    <>
      <AnimatePresence>
        {room && (
          <div key="room-details-modal-wrapper" className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="absolute inset-0 bg-black/85 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.93 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.93 }}
          className="relative w-[95vw] max-w-[850px] max-h-[90vh] md:h-[600px] bg-white rounded-2xl shadow-2xl flex flex-col md:flex-row border border-slate-200 overflow-y-auto md:overflow-visible"
        >
          {/* Left Side: Plan Image */}
          <div className="w-full md:w-[44%] h-[200px] md:h-full bg-slate-50 flex flex-col relative border-b md:border-b-0 md:border-r border-slate-200 md:rounded-l-2xl md:overflow-visible group shrink-0">
            {/* Unit Callout - Pop out design */}
            <div className="absolute -top-4 -left-4 z-[60] pointer-events-none animate-in fade-in zoom-in duration-500 scale-[0.75] origin-top-left md:scale-100 md:-top-6 md:-left-6 lg:-top-10 lg:-left-10 md:absolute">
               <div className="bg-slate-900 border border-white/10 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.4)] pointer-events-auto ring-1 ring-white/10 rounded-[2.5rem] px-7 py-6">
                  <div className="flex items-center gap-3 mb-2">
                     <div className={cn("w-2.5 h-2.5 rounded-full shadow-[0_0_12px_rgba(0,0,0,0.5)]", getStatusColor(room.Status, room))} />
                     <div className="text-[11px] font-black text-slate-400 uppercase tracking-[0.4em]">{t('Unit Number')}</div>
                  </div>
                  <div className="text-3xl font-black text-white tracking-tighter mb-1.5 leading-none">
                     <span className="font-bold text-[#c9a84c]">{room.Room || '-'}</span>
                  </div>
                  <div className="text-xl font-bold text-[#c9a84c]/80 tracking-tight">
                     {formatRoomType(room.Type)} {room.Size ? parseFloat(room.Size).toFixed(0) + 'SQM' : ''}
                  </div>
               </div>
               {/* Dynamic Connecting Line */}
               <svg className="absolute top-[85%] left-[85%] w-[400px] h-[400px] overflow-visible hidden md:block">
                  <motion.line 
                     initial={{ pathLength: 0, opacity: 0 }}
                     animate={{ pathLength: 1, opacity: 0.2 }}
                     x1="0" y1="0" 
                     x2="220" y2="180" 
                     stroke="#c9a84c" 
                     strokeWidth="2.5" 
                     strokeDasharray="6 4" 
                     strokeLinecap="round"
                  />
               </svg>
            </div>

             {(() => {
               return (
                 <>
                   <img 
                     src={combinedImagesLocal[currentImageIndex] || combinedImagesLocal[0]} 
                     alt={`Room Image ${currentImageIndex + 1}`} 
                     className="w-full h-full object-contain p-8 cursor-zoom-in transition-transform duration-500 group-hover:scale-105"
                     referrerPolicy="no-referrer"
                     onClick={() => setIsZoomed(true)}
                     onError={(e) => {
                       (e.target as HTMLImageElement).src = "/soon.jpg";
                     }}
                   />
                   {hasMultipleImages && (
                     <>
                       <button 
                         className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/50 hover:bg-white text-slate-800 p-2 rounded-full shadow transition-all opacity-0 group-hover:opacity-100"
                         onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(prev => prev === 0 ? combinedImagesLocal.length - 1 : prev - 1); }}
                       >
                         <ChevronLeft size={20} />
                       </button>
                       <button 
                         className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/50 hover:bg-white text-slate-800 p-2 rounded-full shadow transition-all opacity-0 group-hover:opacity-100"
                         onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(prev => prev === combinedImagesLocal.length - 1 ? 0 : prev + 1); }}
                       >
                         <ChevronRight size={20} />
                       </button>
                       <div className="absolute top-4 left-4 bg-black/40 text-white text-[10px] font-bold px-3 py-1 rounded-full pointer-events-none">
                         {currentImageIndex + 1} / {combinedImagesLocal.length}
                       </div>
                     </>
                   )}
                 </>
               );
             })()}
             
             <div className="absolute bottom-4 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/60 backdrop-blur-md px-3 py-1.5 rounded-full flex items-center gap-2 pointer-events-none">
                <Eye size={12} className="text-white" />
                <span className="text-[10px] font-black text-white uppercase tracking-widest">{t('Click to expand')}</span>
             </div>

             {/* Target Point Dot removed */}
          </div>

          {/* Right Side: Details */}
          <div className="w-full md:w-[56%] p-4 md:p-6 flex flex-col overflow-y-auto bg-white text-slate-900 md:rounded-r-2xl shrink-0 md:shrink">
            <div className="flex justify-between items-center mb-4 gap-2">
              <h2 className="text-lg font-display font-bold text-[#c9a84c]/50 truncate">
                {room.Building === 'LUMINA' ? 'House' : 'Unit'} <b>{room.Room || '-'}</b>
              </h2>
              {isAdmin && (
                <button
                  onClick={() => setIsEditingExtra(true)}
                  className="px-2 py-1 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center gap-1 transition-all text-[10px] font-bold uppercase tracking-wider ml-auto"
                >
                  <Edit2 size={12} />
                  Edit
                </button>
              )}
              <span className={cn(
                "px-3 py-1 rounded-full text-[11px] font-black uppercase font-display border whitespace-nowrap",
                (String(room.Type || '').toLowerCase().trim() === 'robby' || String(room.Type || '').toLowerCase().trim() === 'lobby') ? "text-slate-500 bg-slate-50 border-slate-200" :
                room.Status === 'Available' ? "text-emerald-600 bg-emerald-50 border-emerald-100" :
                room.Status === 'Pending' ? "text-amber-600 bg-amber-50 border-amber-100" :
                room.Status === 'Booked' ? "text-rose-600 bg-rose-50 border-rose-100" : "text-amber-600 bg-amber-50 border-amber-100"
              )}>
                {t(room.Status)}
              </span>
              {isLoggedIn && (
                <button 
                  onClick={() => setShowQuotation(true)}
                  className="w-8 h-8 rounded-full border border-[#c9a84c]/30 text-[#c9a84c] hover:bg-[#c9a84c]/10 flex items-center justify-center transition-all bg-transparent shrink-0"
                  title="Generate Quotation"
                >
                  <FileText size={14} />
                </button>
              )}
              <button 
                onClick={onClose}
                className="w-8 h-8 rounded-full border border-slate-200 text-slate-400 hover:text-slate-900 flex items-center justify-center transition-all bg-transparent shrink-0"
              >
                <X size={14} />
              </button>
            </div>
            
            {(() => {
              if (isActualOtherProject) {
                const b = String(room.Building || '').toUpperCase().trim();
                const isLoveitProject = (!projNameRaw || projNameRaw.includes('LOVEIT') || projNameRaw.includes('LOVE IT')) && (['A', 'B', 'C', 'D'].includes(b) || b.startsWith('BUILDING') || !b);
                // โครงการอื่น (เช่น Marina) ที่มีราคา TC / FQ / TQ จากชีต ให้แสดงครบทั้ง 3 ราคา
                const quotaPrices = [
                  { label: 'TC', color: 'text-blue-600', val: Number(room.PriceTC) || 0 },
                  { label: 'TQ', color: 'text-purple-600', val: Number(room.PriceTQ) || 0 },
                  { label: 'FQ', color: 'text-amber-600', val: Number(room.PriceFQ) || 0 },
                ];
                const hasQuotaPrices = quotaPrices.some((p) => p.val > 0);
                const activeQuota = String(room.Quota || '').toUpperCase().trim();

                return (
                  <div className="grid grid-cols-3 gap-2 mb-4">
                    <DetailBox label={t('Type')} value={formatRoomType(room.Type)} />
                    <DetailBox label={t('Size')} value={`${room.Size} SQ.M`} />
                    <DetailBox label={t('View')} value={room.View} />
                    <div className="col-span-3 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                      <span className="block text-[9px] text-slate-400 font-black uppercase tracking-widest mb-1.5">{t('Price & Quota')}</span>
                      <div className="flex justify-between items-center text-xs font-bold w-full">
                         {isLoveitProject ? (
                           [
                             { label: 'TC', color: 'text-blue-600', val: room.PriceTC || room.Price },
                             { label: 'TQ', color: 'text-purple-600', val: room.PriceTQ || room.Price },
                             { label: 'FQ', color: 'text-amber-600', val: room.PriceFQ || room.Price }
                           ].map((p, i) => (
                             <div key={p.label} className={`flex flex-col flex-1 ${i > 0 ? 'border-l border-slate-200 pl-3' : ''}`}>
                               <span className={`${p.color} text-[9px] uppercase tracking-wider font-black mb-0.5`}>{p.label}</span>
                               <span className="text-slate-900 font-display">{formatDisplayPrice(p.val)}</span>
                             </div>
                           ))
                         ) : hasQuotaPrices ? (
                           quotaPrices.map((p, i) => (
                             <div key={p.label} className={`flex flex-col flex-1 ${i > 0 ? 'border-l border-slate-200 pl-3' : ''}`}>
                               <span className={`${p.color} text-[9px] uppercase tracking-wider font-black mb-0.5`}>
                                 {p.label}{activeQuota === p.label ? ' ●' : ''}
                               </span>
                               <span className="text-slate-900 font-display">{formatDisplayPrice(p.val || room.Price)}</span>
                             </div>
                           ))
                         ) : (
                           (() => {
                             let activeLabel = room.Quota || 'PRICE';
                             let activeVal = getRoomPrice(room);
                             
                             if (!activeVal) {
                               if (room.PriceTC) { activeLabel = 'TC'; activeVal = room.PriceTC; }
                               else if (room.PriceTQ) { activeLabel = 'TQ'; activeVal = room.PriceTQ; }
                               else if (room.PriceFQ) { activeLabel = 'FQ'; activeVal = room.PriceFQ; }
                               else { activeVal = room.Price; }
                             }

                             let color = 'text-slate-600';
                             if (activeLabel === 'TC' || activeLabel === 'Thai Company') color = 'text-blue-600';
                             else if (activeLabel === 'TQ' || activeLabel === 'Thai Quota' || activeLabel === 'Thai') color = 'text-purple-600';
                             else if (activeLabel === 'FQ' || activeLabel === 'Foreign Quota' || activeLabel === 'Foreign') color = 'text-amber-600';

                             return (
                               <div className="flex items-baseline justify-between w-full">
                                 <span className="text-slate-900 font-display text-xl leading-none">{formatDisplayPrice(activeVal)}</span>
                                 <span className={`${color} text-lg uppercase tracking-wider font-black leading-none`}>{activeLabel}</span>
                               </div>
                             );
                           })()
                         )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-2 gap-2 mb-4">
                  <DetailBox label={t('Type')} value={formatRoomType(room.Type)} />
                  <DetailBox label={t('Size')} value={`${room.Size} SQ.M`} />
                  <DetailBox label={t('View')} value={room.View} />
                  <DetailBox 
                    label={room.Quota ? `Price ${room.Quota}` : "Price"} 
                    value={formatDisplayPrice(getRoomPrice(room))} 
                    className="bg-emerald-50 border-emerald-100"
                  />
                </div>
              );
            })()}

            {/* Extra Description */}
            {extraDesc && (
              <div className="mb-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <span className="block text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5 flex items-center gap-1"><Tag size={10} /> Details</span>
                <p className="text-xs text-slate-700 whitespace-pre-wrap">{extraDesc}</p>
              </div>
            )}

            {/* Preview Gallery (For all projects) */}
            <div className="mb-4">
               {extraImages.length > 0 || combinedImagesLocal.length > 1 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                     <div className="flex items-center justify-between mb-2">
                       <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest flex items-center gap-1">
                          <Eye size={10} /> Preview Gallery
                       </span>
                       {isAdmin && (
                         <button
                           onClick={() => setIsEditingExtra(true)}
                           className="text-[9px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded font-bold hover:bg-slate-300 transition-colors uppercase tracking-widest"
                         >
                           Edit
                         </button>
                       )}
                     </div>
                     <div className="flex gap-2 overflow-x-auto pb-2 snap-x">
                       {combinedImagesLocal.map((img, idx) => (
                         <img 
                           key={idx} 
                           src={img} 
                           alt="gallery" 
                           className="h-16 w-16 object-cover rounded-lg shrink-0 cursor-pointer snap-center shadow-sm hover:scale-105 transition-all outline outline-1 outline-slate-200"
                           onClick={() => {
                             setCurrentImageIndex(idx);
                             setIsZoomed(true);
                           }}
                           referrerPolicy="no-referrer"
                         />
                       ))}
                     </div>
                  </div>
               ) : (
                  isAdmin ? (
                    <button
                      onClick={() => setIsEditingExtra(true)}
                      className="w-full bg-[#c9a84c]/10 text-[#c9a84c] border border-[#c9a84c]/30 rounded-xl p-3 flex items-center justify-center gap-2 hover:bg-[#c9a84c]/20 transition-all font-bold text-sm"
                    >
                      <Eye size={16} />
                      Preview Gallery
                    </button>
                  ) : null
               )}
            </div>

            {/* Booking Fee Info (For all projects) */}
            <div className="mb-4">
               <div className="bg-[#c9a84c]/10 border border-[#c9a84c]/30 rounded-xl p-3 flex items-center justify-between">
                  <div>
                    <span className="block text-[8px] font-black uppercase text-[#c9a84c] tracking-widest leading-none mb-1">{t('Booking Fee')}</span>
                    <span className="text-xl font-black text-slate-900 tracking-tighter">
                      {formatCurrency(getBookingFee(room))}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[8px] font-black uppercase text-slate-400 tracking-widest leading-none mb-1">{t('Quota Fee Info')}</span>
                    <span className="text-[10px] font-bold text-slate-600">
                      100,000
                    </span>
                  </div>
               </div>
            </div>

            <hr className="border-slate-100 my-4" />

            <div className="space-y-2 mt-auto">
              {isAvailable ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2">
                    {isLoggedIn && (
                      <button
                        onClick={() => setShowQuotation(true)}
                        className="w-full py-3 bg-[#c9a84c] text-slate-900 rounded-xl font-display font-bold text-sm hover:bg-[#b0923e] transition-all shadow-md flex items-center justify-center gap-2"
                      >
                        <FileText size={18} />
                        Create Quotation (สร้างใบเสนอราคา)
                      </button>
                    )}
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
                    <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1">Online Reservation Notice</p>
                    <p className="text-xs font-bold text-slate-600">
                      ระบบการจองออนไลน์ถูกปิดชั่วคราว คุณสามารถสร้างและดาวน์โหลดใบเสนอราคา (Quotation PDF) ได้ทันที
                    </p>
                  </div>

                  <button
                    onClick={onClose}
                    className="w-full py-2.5 bg-slate-100 text-slate-700 rounded-lg font-display font-bold text-xs hover:bg-slate-200 transition-colors"
                  >
                    {t('Close Preview')}
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5">{isLobby ? t('Room Type') : t('Booking Status')}</p>
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "px-2.5 py-1 rounded-md text-[10px] font-black uppercase tracking-wider",
                            isLobby ? "text-slate-600 bg-slate-100" :
                            room.Status === 'Pending' ? "text-amber-600 bg-amber-50" :
                            room.Status === 'Booked' ? "text-rose-600 bg-rose-50" : "text-amber-600 bg-amber-50"
                          )}>
                            {isLobby ? formatRoomType(room.Type) : room.Status}
                          </span>
                        </div>
                      </div>
                      {room.BookingID && !isLobby && (
                        <div className="text-right">
                          <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5">Booking ID</p>
                          <p className="text-sm font-mono font-bold text-[#c9a84c] tracking-wider">{room.BookingID}</p>
                        </div>
                      )}
                    </div>

                    {!isLobby && (
                      <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                        <div>
                          <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5">{t('Customer Name')}</p>
                          <p className="text-sm font-bold text-slate-900">{room.Customer || 'System Reserved'}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5">{t('Mobile Number')}</p>
                          <p className="text-sm font-bold text-slate-900">{room.Mobile || 'Contact Unavailable'}</p>
                        </div>
                      </div>
                    )}

                    {!isLobby && (room.Sale || room.Agency) && (
                      <div className="pt-2 border-t border-slate-200">
                        <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1.5">Sale / Agency Information</p>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-slate-900 font-medium">{room.Sale || '-'}</span>
                          {room.Agency && <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded uppercase font-bold tracking-tighter">{room.Agency}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-2">
                    {room.BookingID && !isLobby && (
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="w-full py-3 bg-slate-800 text-white text-center rounded-lg font-display font-bold text-sm hover:bg-slate-700 transition-colors"
                      >
                        🖨️ Print Booking Document
                      </button>
                    )}
                    <button
                      onClick={onClose}
                      className="w-full py-3 bg-slate-100 text-slate-900 rounded-lg font-display font-bold text-sm hover:bg-slate-200 transition-colors"
                    >
                      {t('Close')}
                    </button>
                  </div>
                  {isAdmin && (
                    <div className="pt-4 border-t border-slate-200 mt-4">
                      <p className="text-[10px] font-black uppercase tracking-widest mb-2 text-center text-rose-500">Admin Overrides & Booking Info</p>

                      <div className="space-y-2 mb-4">
                        <input 
                          className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 outline-none focus:border-[#c9a84c]/50 transition-all font-bold" 
                          placeholder="ชื่อลูกค้า (Customer Name)" 
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                        />
                        <div className="relative group">
                          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-black text-[#c9a84c] border-r border-slate-200 pr-2 pointer-events-none">
                            +66
                          </div>
                          <input 
                            type="tel"
                            className="w-full bg-white border border-slate-200 rounded-lg pl-12 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-[#c9a84c]/50 transition-all font-bold" 
                            placeholder="เบอร์โทร (Mobile Number)" 
                            value={customerMobile}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setCustomerMobile(val);
                            }}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <button 
                            onClick={() => setQuota('TC')} 
                            className={cn("py-2 text-[10px] uppercase font-black tracking-wider rounded-lg transition-all border", quota === 'TC' ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50")}
                          >TC</button>
                          <button 
                            onClick={() => setQuota('TQ')} 
                            className={cn("py-2 text-[10px] uppercase font-black tracking-wider rounded-lg transition-all border", quota === 'TQ' ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50")}
                          >Thai Quota</button>
                          <button 
                            onClick={() => setQuota('FQ')} 
                            className={cn("py-2 text-[10px] uppercase font-black tracking-wider rounded-lg transition-all border", quota === 'FQ' ? "bg-slate-800 border-slate-800 text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50")}
                          >Foreign Quota</button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        <button onClick={() => handleStatusUpdate('Available')} className="py-2.5 text-[10px] uppercase font-black tracking-wider rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors">Set Available</button>
                        <button onClick={() => handleStatusUpdate('Pending')} className="py-2.5 text-[10px] uppercase font-black tracking-wider rounded-lg bg-amber-50 text-amber-600 hover:bg-amber-100 transition-colors">Set Pending</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      </div>
        )}
      </AnimatePresence>
      
      {/* Zoom Modal Overlay */}
      <AnimatePresence>
        {isZoomed && (
          <div key="zoom-modal-wrapper" className="fixed inset-0 z-[10001] flex items-center justify-center p-4 md:p-8">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsZoomed(false)}
              className="absolute inset-0 bg-black/95 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative z-10 w-full h-full flex items-center justify-center pointer-events-none group"
            >
              {(() => {
                return (
                  <>
                    <img 
                      src={combinedImagesLocal[currentImageIndex] || combinedImagesLocal[0]} 
                      alt="Zoomed Room Plan" 
                      className="max-w-full max-h-full object-contain pointer-events-auto shadow-2xl"
                      referrerPolicy="no-referrer"
                    />
                    
                    {hasMultipleImages && (
                      <>
                        <button 
                          className="absolute left-8 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white w-12 h-12 rounded-full flex items-center justify-center transition-all pointer-events-auto backdrop-blur-md border border-white/20 opacity-0 group-hover:opacity-100"
                          onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(prev => prev === 0 ? combinedImagesLocal.length - 1 : prev - 1); }}
                        >
                          <ChevronLeft size={24} />
                        </button>
                        <button 
                          className="absolute right-8 top-1/2 -translate-y-1/2 bg-white/10 hover:bg-white/20 text-white w-12 h-12 rounded-full flex items-center justify-center transition-all pointer-events-auto backdrop-blur-md border border-white/20 opacity-0 group-hover:opacity-100"
                          onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(prev => prev === combinedImagesLocal.length - 1 ? 0 : prev + 1); }}
                        >
                          <ChevronRight size={24} />
                        </button>
                        <div className="absolute top-4 left-4 bg-white/10 text-white text-xs font-bold px-4 py-2 rounded-full pointer-events-none backdrop-blur-md border border-white/20">
                          {currentImageIndex + 1} / {combinedImagesLocal.length}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
              
              <button 
                onClick={() => setIsZoomed(false)}
                className="absolute top-4 right-4 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all pointer-events-auto backdrop-blur-md border border-white/20"
              >
                <X size={24} />
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isEditingExtra && (
          <OtherProjectEditModal 
            key="other-project-edit-modal"
            room={room} 
            onClose={() => setIsEditingExtra(false)} 
            onUpdateSuccess={(imgs, desc) => {
              const hardcoded = getHardcodedImages(room);
              const remainingHardcoded = hardcoded.slice(1);
              const allExtra = [...new Set([...remainingHardcoded, ...imgs])];
              setExtraImages(allExtra);
              setExtraDesc(desc);
            }} 
          />
        )}
      </AnimatePresence>

    </>
  );
};

const DetailBox: React.FC<{ label: string; value: string; className?: string }> = ({ label, value, className }) => (
  <div className={cn("bg-slate-50 rounded-lg p-2.5 border border-slate-200 hover:border-[#c9a84c]/30 transition-all", className)}>
    <span className="block text-[9px] text-slate-400 font-black uppercase tracking-widest mb-0.5">{label}</span>
    <span className="text-xs font-semibold text-slate-900 font-display break-words">{value}</span>
  </div>
);

const DetailRow: React.FC<{ label: string; value: string; valueClassName?: string }> = ({ label, value, valueClassName }) => (
  <div className="flex justify-between items-baseline border-b border-slate-50 pb-2">
    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</span>
    <span className={cn("text-sm font-bold text-slate-800 uppercase", valueClassName)}>{value}</span>
  </div>
);
