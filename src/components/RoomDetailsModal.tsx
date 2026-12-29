import React, { useState, useEffect } from 'react';
import { Room, RoomStatus, SaleUser } from '../types';
import { BOOKING_FEE_LARGE, BOOKING_FEE_STANDARD, formatCurrency, formatDisplayPrice, getStatusColor, cn, getBookingFee, getRoomPrice, formatRoomType, isTwoBedroom, isPriceVisible, statusInsteadOfPrice, selectedQuotaCode } from '../lib/utils';
import { X, MapPin, Ruler, Eye, Tag, Calendar, User, Phone, CheckCircle2, Clock, Edit2, ChevronLeft, ChevronRight, FileText, Link2, Check, Info, Landmark } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { OtherProjectEditModal } from './OtherProjectEditModal';
import { apiFetch } from '../lib/apiClient';
import { useT } from '../i18n';
import { QuotationModal } from './QuotationModal';
import { UnitPlans } from './UnitPlans';
import { ProjectGallery } from './ProjectGallery';
import { SalesSupportRequest } from './SalesSupportRequest';
import { projectMaterialsUrl } from '../lib/projectMaterials';
import { PaymentModal } from './PaymentModal';

interface RoomDetailsModalProps {
  room: Room | null;
  /** ห้องทั้งหมด + ฟังก์ชันเปิดห้อง — ใช้ให้กดห้องบนแปลนแล้วเปิดห้องนั้น */
  allRooms?: Room[];
  onOpenRoom?: (room: Room) => void;
  onClose: () => void;
  onUpdateStatus: (roomId: string, data: any) => void;
  isLoggedIn?: boolean;
  isAdmin?: boolean;
  buildingMap?: { [roomId: string]: { x: number; y: number; lx?: number; ly?: number; ux?: number; uy?: number } };
  isOtherProject?: boolean;
  /** ลิงก์ตรงมาห้องนี้ (?project=&room=) — ไม่ส่งมาก็ไม่แสดงปุ่มคัดลอกลิงก์ */
  shareUrl?: string;
  /** สิทธิ์รายฟังก์ชัน (ค่าเริ่มต้น: ตาม isAdmin / ล็อกอิน) */
  canEditImages?: boolean;   // room.images
  canQuote?: boolean;        // quotation.create
  canDiscount?: boolean;     // quotation.discount
  /** บัญชีเอเจนซี่ล้วน — แสดงปุ่ม Request sales support / Marketing Materials ที่ท้ายหน้า */
  isAgency?: boolean;
  /** ผู้ล็อกอิน — ส่งต่อให้ใบเสนอราคาเพื่อเติมเบอร์/อีเมล/เอเจนซี่ของผู้ออกใบ และใช้ขั้นตอนขออนุมัติส่วนลดของเอเจนซี่ */
  saleUser?: SaleUser | null;
}
import { getHardcodedImages, getRoomPreview } from '../lib/roomImages';
import { logDownload } from '../services/activity';
import { formatPricePerSqm, roomPricePerSqm } from '../lib/pricePerSqm';
export { getHardcodedImages, getRoomPreview } from '../lib/roomImages';

export const RoomDetailsModal: React.FC<RoomDetailsModalProps> = ({ 
  room, 
  allRooms,
  onOpenRoom,
  onClose, 
  shareUrl, 
  onUpdateStatus, 
  isLoggedIn = false,
  isAdmin = false,
  buildingMap = {},
  isOtherProject = false,
  canEditImages,
  canQuote,
  canDiscount,
  isAgency = false,
  saleUser = null
}) => {
  const { t, bi } = useT();
  const [customerName, setCustomerName] = React.useState('');
  const [customerMobile, setCustomerMobile] = React.useState('');
  const [quota, setQuota] = React.useState<'TC' | 'FQ' | 'TQ' | ''>('');
  const [isZoomed, setIsZoomed] = React.useState(false);
  const [currentImageIndex, setCurrentImageIndex] = React.useState(0);
  const [linkCopied, setLinkCopied] = useState(false);

  // คัดลอกลิงก์ห้อง — navigator.clipboard ใช้ได้เฉพาะหน้าที่เป็น https หรือ localhost
  // นอกนั้น (เช่นเปิดผ่าน IP ในออฟฟิศ) ต้อง fallback ไม่งั้นปุ่มกดแล้วเงียบ ไม่มีอะไรเกิดขึ้น
  const copyShareLink = async () => {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareUrl);
      else {
        const el = document.createElement('textarea');
        el.value = shareUrl;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setLinkCopied(true);
    } catch {
      // คัดลอกไม่ได้ → เลือกข้อความให้ผู้ใช้กด Ctrl+C เองยังดีกว่าไม่บอกอะไรเลย
      window.prompt('คัดลอกลิงก์นี้', shareUrl);
    }
  };
  const [isEditingExtra, setIsEditingExtra] = useState(false);
  const [extraDesc, setExtraDesc] = useState('');
  const [extraImages, setExtraImages] = useState<string[]>([]);
  // รูปที่โหลดไม่ได้ (ลิงก์เสีย/ไฟล์หาย) → ตัดออกจากแกลเลอรี ไม่แสดงกรอบว่าง
  const [brokenImages, setBrokenImages] = useState<string[]>([]);
  const [previewImageStr, setPreviewImageStr] = useState<string | null>(null);
  const [showQuotation, setShowQuotation] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const detailsRef = React.useRef<HTMLDivElement | null>(null);
  // กดห้องอื่นบนแปลน → เปิดห้องนั้นและเลื่อนกลับไปบนสุด (ไม่ค้างอยู่ที่แปลนด้านล่าง)
  useEffect(() => {
    detailsRef.current?.scrollTo?.({ top: 0 });
    const outer = detailsRef.current?.parentElement;
    outer?.scrollTo?.({ top: 0 });
  }, [room?.Room, room?.Project]);
  const mayEditImages = canEditImages ?? isAdmin;
  const mayQuote = canQuote ?? isLoggedIn;
  const mayDiscount = canDiscount ?? isAdmin;

  const projNameRaw = String((room as any)?.Project || '').toUpperCase().trim();
  const isActualOtherProject = isOtherProject || (projNameRaw && projNameRaw !== 'PROJECT LUMINA' && projNameRaw !== 'LUMINA');

  // ใบเสนอราคาเปิดค้างได้เฉพาะห้องที่กดสร้างมา — ปิดห้อง/เปลี่ยนไปห้องอื่นต้องกลับเป็นหน้ารายละเอียดห้อง
  // (คอมโพเนนต์นี้ไม่ถูกถอดออกตอนปิดห้อง สถานะนี้จึงค้างจนห้องถัดไปเปิดเป็นใบเสนอราคาทันที)
  // ผูกกับตัวตนห้อง ไม่ใช่ object — ข้อมูลห้องรีเฟรชระหว่างกรอกฟอร์มต้องไม่เด้งออก
  const roomKey = room ? `${room.Project}|${room.Building}|${room.Room}` : '';
  React.useEffect(() => {
    setShowQuotation(false);
  }, [roomKey]);

  React.useEffect(() => {
    setLinkCopied(false);
    if (room) {
      setCustomerName(room.Customer || '');
      setCustomerMobile(room.Mobile ? room.Mobile.replace('+66', '') : '');
      setQuota(room.Quota || '');
      
      setExtraDesc('');
      setExtraImages([]);
      setBrokenImages([]);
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
  if (brokenImages.length) {
    const alive = combinedImagesLocal.filter((img) => !brokenImages.includes(img));
    combinedImagesLocal = alive.length ? alive : ['/soon.jpg'];
  }
  const safeIndex = Math.min(currentImageIndex, combinedImagesLocal.length - 1);
  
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
          canDiscount={mayDiscount}
          saleUser={saleUser}
          defaultSalesPerson={saleUser?.name}
          onClose={onClose}
        />
      </AnimatePresence>
    );
  }

  return (
    <>
      {showPayment && room && (
        <PaymentModal
          project={String(room.Project ?? '')}
          unit={String(room.Room ?? '')}
          amount={getBookingFee(room)}
          onClose={() => setShowPayment(false)}
        />
      )}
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
            </div>

             {(() => {
               return (
                 <>
                   <img 
                     src={combinedImagesLocal[safeIndex] || combinedImagesLocal[0]} 
                     alt={`Room Image ${safeIndex + 1}`} 
                     className="w-full h-full object-contain p-8 cursor-zoom-in transition-transform duration-500 group-hover:scale-105"
                     referrerPolicy="no-referrer"
                     onClick={() => setIsZoomed(true)}
                     onError={(e) => {
                       const failed = combinedImagesLocal[safeIndex] || combinedImagesLocal[0];
                       if (failed && failed !== '/soon.jpg') {
                         setBrokenImages((prev) => (prev.includes(failed) ? prev : [...prev, failed]));
                         setCurrentImageIndex(0);
                       } else {
                         (e.target as HTMLImageElement).src = "/soon.jpg";
                       }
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
                         {safeIndex + 1} / {combinedImagesLocal.length}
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
          <div ref={detailsRef} className="w-full md:w-[56%] p-4 md:p-6 flex flex-col overflow-y-auto bg-white text-slate-900 md:rounded-r-2xl shrink-0 md:shrink">
            <div className="flex justify-between items-center mb-4 gap-1.5 sm:gap-2">
              <h2 className="text-base sm:text-lg font-display font-bold text-[#c9a84c]/50 truncate min-w-[5.5rem]">
                {room.Building === 'LUMINA' ? 'House' : 'Unit'} <b>{room.Room || '-'}</b>
              </h2>
              {/* ข้อมูลโครงการเพิ่มเติม: ลิงก์ Marketing Materials ของโครงการ (รูป/Virtual Tour/แปลน/แผนที่/เว็บไซต์) — ไม่มีลิงก์ = ไม่แสดงปุ่ม */}
              {isLoggedIn && projectMaterialsUrl(room.Project) && (
                <a
                  href={projectMaterialsUrl(room.Project)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="project-info-link"
                  aria-label={bi('ข้อมูลโครงการ', 'Project info')}
                  title={bi('ข้อมูลโครงการ: รูป, Virtual Tour, แปลน, แผนที่, เว็บไซต์', 'Project info: photos, virtual tours, plans, map, website')}
                  className="ml-auto shrink-0 px-2.5 py-1 rounded-md border border-[#c9a84c]/50 bg-[#c9a84c]/10 text-[#8a6d1d] hover:bg-[#c9a84c]/20 flex items-center gap-1 transition-all text-[10px] font-black uppercase tracking-wider"
                >
                  <Info size={12} />
                  <span className="hidden min-[440px]:inline">{bi('ข้อมูลโครงการ', 'Project info')}</span>
                </a>
              )}
              {mayEditImages && (
                <button
                  onClick={() => setIsEditingExtra(true)}
                  className={cn("px-2 py-1 rounded-md border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 flex items-center gap-1 transition-all text-[10px] font-bold uppercase tracking-wider", !(isLoggedIn && projectMaterialsUrl(room.Project)) && "ml-auto")}
                >
                  <Edit2 size={12} />
                  Edit
                </button>
              )}
              <span className={cn(
                "px-2.5 sm:px-3 py-1 rounded-full text-[11px] font-black uppercase font-display border whitespace-nowrap",
                (String(room.Type || '').toLowerCase().trim() === 'robby' || String(room.Type || '').toLowerCase().trim() === 'lobby') ? "text-slate-500 bg-slate-50 border-slate-200" :
                room.Status === 'Available' ? "text-emerald-600 bg-emerald-50 border-emerald-100" :
                room.Status === 'Pending' ? "text-amber-600 bg-amber-50 border-amber-100" :
                room.Status === 'Booked' ? "text-rose-600 bg-rose-50 border-rose-100" : "text-amber-600 bg-amber-50 border-amber-100"
              )}>
                {t(room.Status)}
              </span>
              {shareUrl && (
                <button
                  onClick={copyShareLink}
                  className={cn(
                    'w-8 h-8 rounded-full border flex items-center justify-center transition-all bg-transparent shrink-0',
                    linkCopied ? 'border-emerald-300 text-emerald-600' : 'border-slate-200 text-slate-400 hover:text-slate-900',
                  )}
                  title={linkCopied ? t('Link copied') : t('Copy link to this unit')}
                  aria-label={t('Copy link to this unit')}
                >
                  {linkCopied ? <Check size={14} /> : <Link2 size={14} />}
                </button>
              )}
              {isLoggedIn && mayQuote && isAvailable && (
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
            
            {/* Unit Preview: ตำแหน่งห้อง — โครงการ / ตึก / ชั้น / ห้อง (ประเภท ขนาด ราคา ราคาต่อ ตร.ม. อยู่ในกล่องด้านล่าง) */}
            <dl data-testid="unit-location" className="grid grid-cols-2 gap-x-3 gap-y-1 mb-3 text-[11px]">
              {[
                { k: bi('โครงการ', 'Project'), v: String(room.Project || '').replace(/^Project\s+/i, '') || '-' },
                { k: bi('ตึก / อาคาร', 'Building / Tower'), v: room.Building || '-' },
                { k: bi('ชั้น', 'Floor'), v: room.Floor || '-' },
                { k: bi('เลขที่ห้อง', 'Unit'), v: room.Room || '-' },
                ...(room.Quota ? [{ k: bi('ประเภทโควตา', 'Quota type'), v: room.Quota }] : []),
              ].map((row) => (
                <div key={row.k} className="flex justify-between gap-2 border-b border-slate-100 pb-1">
                  <dt className="text-slate-400 font-bold uppercase tracking-wider text-[9px] self-center">{row.k}</dt>
                  <dd className="font-bold text-slate-700 truncate">{row.v}</dd>
                </div>
              ))}
            </dl>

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
                         {!isPriceVisible(room) ? (
                           // ห้องที่ไม่ว่าง (จอง/รอชำระ/ขายแล้ว): ไม่โชว์ราคา แสดงสถานะแทน — กลับมาโชว์เองเมื่อห้องกลับเป็น Available
                           <div data-testid="price-hidden" className="flex flex-col flex-1">
                             <span className="text-slate-500 text-[9px] uppercase tracking-wider font-black mb-0.5">{t('Status')}</span>
                             <span className="text-slate-700 font-display text-sm">{t(statusInsteadOfPrice(room))}</span>
                           </div>
                         ) : isLoveitProject ? (
                           [
                             { label: 'TC', color: 'text-blue-600', val: room.PriceTC || room.Price },
                             { label: 'TQ', color: 'text-purple-600', val: room.PriceTQ || room.Price },
                             { label: 'FQ', color: 'text-amber-600', val: room.PriceFQ || room.Price }
                           ].filter((p) => !selectedQuotaCode(room) || p.label === selectedQuotaCode(room)).map((p, i) => (
                             <div key={p.label} className={`flex flex-col flex-1 ${i > 0 ? 'border-l border-slate-200 pl-3' : ''}`}>
                               <span className={`${p.color} text-[9px] uppercase tracking-wider font-black mb-0.5`}>{p.label}</span>
                               <span className="text-slate-900 font-display">{formatDisplayPrice(p.val)}</span>
                               {/* ราคาต่อตารางเมตร — ตัวเดียวที่เทียบห้องคนละขนาดกันได้ตรงๆ */}
                               <span className="text-[8px] font-bold text-slate-400 tabular-nums mt-0.5">{formatPricePerSqm(roomPricePerSqm(room, p.val))}/{t('sqm')}</span>
                             </div>
                           ))
                         ) : hasQuotaPrices ? (
                           quotaPrices.filter((p) => !selectedQuotaCode(room) || p.label === selectedQuotaCode(room)).map((p, i) => (
                             <div key={p.label} className={`flex flex-col flex-1 ${i > 0 ? 'border-l border-slate-200 pl-3' : ''}`}>
                               <span className={`${p.color} text-[9px] uppercase tracking-wider font-black mb-0.5`}>
                                 {p.label}{activeQuota === p.label ? ' ●' : ''}
                               </span>
                               <span className="text-slate-900 font-display">{formatDisplayPrice(p.val || room.Price)}</span>
                               <span className="text-[8px] font-bold text-slate-400 tabular-nums mt-0.5">{formatPricePerSqm(roomPricePerSqm(room, p.val || room.Price))}/{t('sqm')}</span>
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
                               <div className="flex items-baseline justify-between w-full gap-2">
                                 <div className="flex flex-col">
                                   <span className="text-slate-900 font-display text-xl leading-none">{formatDisplayPrice(activeVal)}</span>
                                   <span className="text-[9px] font-bold text-slate-400 tabular-nums mt-1">{formatPricePerSqm(roomPricePerSqm(room, activeVal))}/{t('sqm')}</span>
                                 </div>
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
                    label={isPriceVisible(room) ? (room.Quota ? `Price ${room.Quota}` : "Price") : t('Status')} 
                    value={isPriceVisible(room) ? formatDisplayPrice(getRoomPrice(room)) : statusInsteadOfPrice(room)} 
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

            {/* แปลนชั้นของห้องนี้ + Master Plan ของโครงการ (ทุกโครงการ) */}
            <UnitPlans room={room} rooms={allRooms} onOpenRoom={onOpenRoom} />

            {/* รูปโครงการ (เฉพาะโครงการที่มีชุดรูป) */}
            <ProjectGallery room={room} />

            {/* Preview Gallery (For all projects) */}
            <div className="mb-4">
               {extraImages.length > 0 || combinedImagesLocal.length > 1 ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                     <div className="flex items-center justify-between mb-2">
                       <span className="text-[10px] text-slate-400 font-black uppercase tracking-widest flex items-center gap-1">
                          <Eye size={10} /> Preview Gallery
                       </span>
                       {mayEditImages && (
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
                  mayEditImages ? (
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
                      {/* ค่าจองตามโควตาเดิมฝังเลข 100,000 ไว้ตายตัว — ห้องสองห้องนอนต้องเป็น 200,000 ตามประเภทห้อง */}
                      {formatCurrency(isTwoBedroom(room?.Type) ? BOOKING_FEE_LARGE : BOOKING_FEE_STANDARD)}
                    </span>
                  </div>
               </div>
            </div>

            <hr className="border-slate-100 my-4" />

            <div className="space-y-2 mt-auto">
              {isAvailable ? (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2">
                    {isLoggedIn && mayQuote && (
                      <button
                        onClick={() => setShowQuotation(true)}
                        className="w-full py-3 bg-[#c9a84c] text-slate-900 rounded-xl font-display font-bold text-sm hover:bg-[#b0923e] transition-all shadow-md flex items-center justify-center gap-2"
                      >
                        <FileText size={18} />
                        {bi('Create Quotation (สร้างใบเสนอราคา)')}
                      </button>
                    )}
                    {isLoggedIn && (
                      <button
                        type="button"
                        data-testid="open-payment"
                        onClick={() => setShowPayment(true)}
                        className="w-full py-3 bg-white text-slate-900 border-2 border-[#c9a84c] rounded-xl font-display font-bold text-sm hover:bg-[#c9a84c]/10 transition-all flex items-center justify-center gap-2"
                      >
                        <Landmark size={18} />
                        {bi('ชำระเงินจอง / โอนเงิน (Payment)', 'Pay deposit / bank transfer (Payment)')}
                      </button>
                    )}
                  </div>

                  {isLoggedIn && isAgency && !isLobby && <SalesSupportRequest room={room} />}

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
                    <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-1">Online Reservation Notice</p>
                    <p className="text-xs font-bold text-slate-600">
                      {bi('ระบบการจองออนไลน์ถูกปิดชั่วคราว คุณสามารถสร้างและดาวน์โหลดใบเสนอราคา (Quotation PDF) ได้ทันที', 'Online reservation is temporarily closed. You can still create and download a quotation PDF right away.')}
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

                    {/* เอาบล็อกชื่อลูกค้า เบอร์โทร และผู้ขาย/เอเจนซี่ ออกจากหน้ารายละเอียดห้องตามที่ผู้ดูแลระบบสั่ง
                        ข้อมูลเหล่านี้ยังดูและแก้ได้ที่ Room Management → Edit Room ตามสิทธิ์เดิม */}
                  </div>
                  <div className="flex flex-col gap-2">
                    {room.BookingID && !isLobby && (
                      <button
                        type="button"
                        onClick={() => { logDownload('report', { format: 'print', project: room.Project, label: `Booking ${room.BookingID} (${room.Room})` }); window.print(); }}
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
                          placeholder={bi('ชื่อลูกค้า (Customer Name)')} 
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
                            placeholder={bi('เบอร์โทร (Mobile Number)')} 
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
                      src={combinedImagesLocal[safeIndex] || combinedImagesLocal[0]} 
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
                          {safeIndex + 1} / {combinedImagesLocal.length}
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
