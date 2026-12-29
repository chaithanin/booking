import React, { useState } from 'react';
import { QuotationRequest, Room, SaleUser } from '../types';
import { X, Printer, Save, Send, ShieldCheck, Landmark, Share2, Copy, Check, Download, Mail, MessageCircle, FileText, Globe } from 'lucide-react';
import { BOOKING_FEE_STANDARD, formatCurrency, formatDisplayPrice, getBookingFee, getRoomPrice } from '../lib/utils';
import { harmoniaFloorPlanUrl } from '../lib/unitPlans';
import { MAX_DISCOUNT, QUOTATION_UNAVAILABLE_MESSAGE, agencyQuotationAction, applyDiscount, clampDiscount, isFullName, isQuotationFormValid, parseDiscountFromRemark, quotationLogoFor } from '../lib/quotation';
import { getFloorPlanUrl } from '../lib/utils';
import { getRoomPreview } from './RoomDetailsModal';
import { saveQuotation, checkQuotationExists, checkRoomStatusInMango, QuotationData, MangoRoomStatus } from '../services/api';
import { apiFetch } from '../lib/apiClient';
import { submitQuotationApproval } from '../services/quotationApproval';
import { logQuotationDownload } from '../services/activity';
import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { useT } from '../i18n';
import { isValidEmail, isValidPhone } from '../lib/userContact';
import { PaymentModal } from './PaymentModal';
import { channelUrl, quotationPdfFileName, sharePdfFile, type ShareChannel } from '../lib/quotationShare';
import { PRIVACY_NOTICE_EN, PRIVACY_NOTICE_TH, PRIVACY_FOOTER_EN, PRIVACY_FOOTER_TH } from '../lib/quotation';

interface QuotationModalProps {
  initialData?: QuotationData;
  room?: Room | null;
  roomPlanSrc?: string | null; // The selected room plan image
  allRooms?: Room[];
  defaultSalesPerson?: string;
  saleUser?: SaleUser | null;
  /** สิทธิ์ใส่ส่วนลด (quotation.discount) — ปิด = ช่องส่วนลดอ่านอย่างเดียว */
  canDiscount?: boolean;
  /**
   * BK-07: ออกใบเสนอราคาจากคำขอส่วนลดที่อนุมัติแล้ว (เอเจนซี่) — ส่วนลด/ห้อง/โควตา/ชื่อลูกค้าล็อกตามคำขอ
   * เซิร์ฟเวอร์ตรวจซ้ำว่าส่วนลดเท่ากับที่อนุมัติ และผูกเลขใบกับคำขอ (ใช้ได้ครั้งเดียว)
   */
  approvedRequest?: QuotationRequest | null;
  onClose: () => void;
}

/** ช่องค้นหาเอเจนซี่จากทะเบียน Agency Care (ผ่าน /api/agencies/search) — พิมพ์รหัสหรือชื่อแล้วเลือกจากรายการ */

const AgencySearchInput: React.FC<{ value: string; onChange: (name: string, code: string) => void; disabled?: boolean }> = ({ value, onChange, disabled }) => {
  const { bi } = useT();
  const [options, setOptions] = useState<{ code: string; name: string; status: string; province?: string | null; tier?: string | null }[]>([]);
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<string>('');
  const timer = React.useRef<number | null>(null);
  const search = (q: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{ source: string; data: typeof options }>(`/api/agencies/search?q=${encodeURIComponent(q)}&limit=12`);
        setOptions(res?.data || []);
        setSource(res?.source || '');
        setOpen(true);
      } catch {
        setOptions([]);
      }
    }, 250);
  };
  return (
    <div className="relative">
      <input
        type="text"
        className="w-full border p-2 rounded disabled:bg-slate-50 disabled:text-slate-500"
        value={value}
        disabled={disabled}
        placeholder={bi('พิมพ์รหัสหรือชื่อเอเจนซี่ เช่น AG-001', 'Type an agency code or name, e.g. AG-001')}
        onChange={e => { onChange(e.target.value, ''); search(e.target.value); }}
        onFocus={() => { if (!disabled) search(value); }}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        aria-label="Agency"
        autoComplete="off"
      />
      {open && options.length > 0 && (
        <ul className="absolute z-20 left-0 right-0 mt-1 max-h-56 overflow-auto bg-white border border-slate-200 rounded-lg shadow-lg text-sm" role="listbox">
          {options.map(o => (
            <li key={o.code} role="option" aria-selected={o.name === value}
              onMouseDown={e => { e.preventDefault(); onChange(o.name, o.code); setOpen(false); }}
              className="px-3 py-1.5 cursor-pointer hover:bg-slate-100 flex items-center justify-between gap-2">
              <span className="font-semibold truncate">{o.name}</span>
              <span className="text-[10px] text-slate-500 shrink-0">{o.code}{o.province ? ` · ${o.province}` : ''}{o.status && o.status !== 'active' ? ` · ${o.status}` : ''}</span>
            </li>
          ))}
          {source === 'local' && <li className="px-3 py-1 text-[10px] text-slate-400">{bi('รายชื่อจากระบบนี้ (ยังไม่ได้เชื่อม Agency Care)', 'Names from this system (Agency Care not connected)')}</li>}
        </ul>
      )}
    </div>
  );
};

/** ต่ำกว่านี้ (px) = จอแคบ ใช้เลย์เอาต์มือถือ (ตรงกับ breakpoint lg ของ Tailwind) */
const NARROW_BREAKPOINT = 1024;
/** ใบ A4 กว้าง 210mm ≈ 794px — ย่อให้พอดีความกว้างพื้นที่แสดง (เผื่อขอบ) ไม่เกิน 0.9 และไม่เล็กจนอ่านไม่ออก */
const A4_WIDTH_PX = 794;
export const narrowPreviewScale = (containerWidth: number) =>
  containerWidth > 0 ? Math.max(0.3, Math.min(0.9, (containerWidth - 16) / A4_WIDTH_PX)) : 0.45;

export const QuotationModal: React.FC<QuotationModalProps> = ({ room, roomPlanSrc, allRooms, defaultSalesPerson, saleUser, initialData, onClose, canDiscount = true, approvedRequest }) => {
  const { bi, lang } = useT();
  // ค่าตั้งต้นของฟอร์ม: ใบที่บันทึกแล้ว หรือข้อมูลจากคำขอส่วนลดที่อนุมัติแล้ว
  const seed: Partial<QuotationData> | undefined = initialData ?? (approvedRequest?.pdfData as Partial<QuotationData> | undefined);
  const [customerName, setCustomerName] = useState(seed?.ContactName || approvedRequest?.customerName || '');
  // เบอร์โทร/อีเมลบนใบเสนอราคาเป็นของ "เอเจนซี่/ผู้ขายที่ออกใบ" ไม่ใช่ของลูกค้า — เติมจากโปรไฟล์ผู้ล็อกอินให้เอง
  // ใบเก่าที่เปิดดูซ้ำใช้ค่าที่บันทึกไว้ในใบ
  const [telNo, setTelNo] = useState(seed?.Phone || saleUser?.phone || '');
  const [email, setEmail] = useState(seed?.Email || saleUser?.email || '');
  const [agencyName, setAgencyName] = useState(seed?.Agency || (saleUser?.isAgency ? saleUser.name : ''));
  const [agencyCode, setAgencyCode] = useState(seed?.agency_id || '');
  const [salesPerson, setSalesPerson] = useState(seed?.SalesPerson || defaultSalesPerson || saleUser?.name || '');
  const initQuota = (approvedRequest?.quota || seed?.Quota) as any;
  const [quota, setQuota] = useState<'Foreigner' | 'Thai' | 'Thai Company'>(
    ['Foreigner', 'Thai', 'Thai Company'].includes(initQuota) ? initQuota : 'Foreigner'
  );
  
  // เงินจองขั้นต่ำ = ค่าจองของห้องนั้น (ห้องสองห้องนอนและ LUMINA คือ 200,000 ที่เหลือ 100,000)
  const [deposit, setDeposit] = useState(() => getBookingFee(room) || BOOKING_FEE_STANDARD);
  const [installmentsCount, setInstallmentsCount] = useState(24);
  const [discount, setDiscount] = useState(() => (approvedRequest ? approvedRequest.approvedDiscount || 0 : parseDiscountFromRemark(initialData?.Remark)));
  // BK-06: เอเจนซี่ใส่ได้แค่ "ส่วนลดที่ขอ" — ไม่แสดงในใบเสนอราคาจนกว่าจะอนุมัติ
  const [requestedDiscount, setRequestedDiscount] = useState(0);
  const [savedQuotationNo, setSavedQuotationNo] = useState('');
  
  // Template Customization Options
  const [includeFloorPlan, setIncludeFloorPlan] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [printError, setPrintError] = useState(false);

  const availableProjects = allRooms ? Array.from(new Set(allRooms.map(r => r.Project).filter(Boolean))) : [];
  const [manualProject, setManualProject] = useState(seed?.Project || room?.Project || availableProjects[0] || '');
  
  const initialRoomMatch = seed && allRooms ? allRooms.find(r => r.Project === seed.Project && r.Room === seed.Unit) : null;
  const [manualBuilding, setManualBuilding] = useState(initialRoomMatch?.Building || room?.Building || '');
  const [manualFloor, setManualFloor] = useState(initialRoomMatch?.Floor || room?.Floor || '');
  const [manualRoom, setManualRoom] = useState(seed?.Unit || room?.Room || '');

  React.useEffect(() => {
    if (!manualProject && availableProjects.length > 0) {
      setManualProject(availableProjects[0]);
    }
  }, [availableProjects, manualProject]);


  const availableRoomsInProject = allRooms ? allRooms.filter(r => r.Project === manualProject && r.Status === 'Available') : [];
  const availableBuildings = Array.from(new Set(availableRoomsInProject.map(r => r.Building).filter(Boolean)))
    .filter(b => String(b).trim() !== '')
    .sort();
  const availableFloorsInBuilding = Array.from(new Set(
    availableRoomsInProject.filter(r => !manualBuilding || r.Building === manualBuilding).map(r => r.Floor).filter(Boolean)
  )).sort((a,b) => Number(a) - Number(b));
  
  const availableRoomsInFloor = availableRoomsInProject.filter(r => 
    (!manualBuilding || r.Building === manualBuilding) && 
    (!manualFloor || r.Floor === manualFloor)
  );

  const selectedRoomFromAll = allRooms?.find(r => r.Project === manualProject && r.Room === manualRoom) || null;
  const activeRoom = room || selectedRoomFromAll;
  const minDeposit = getBookingFee(activeRoom) || BOOKING_FEE_STANDARD;

  // ย้ายห้อง/เลือกห้องทีหลังแล้วค่าจองขั้นต่ำสูงขึ้น → ดันเงินจองขึ้นให้ ไม่ปล่อยให้ฟอร์มค้างที่ค่าที่ผ่านไม่ได้
  React.useEffect(() => {
    setDeposit((cur) => (cur < minDeposit ? minDeposit : cur));
  }, [minDeposit]);

  // Generate Quotation Number
  const currentProjectName = activeRoom?.Project || manualProject;

  // ตรวจกับ Mango ว่าห้องยังว่างอยู่ไหม — เตือนตั้งแต่เลือกห้อง ไม่ต้องรอจนกดบันทึกแล้วถูกปฏิเสธ
  const [mangoStatus, setMangoStatus] = useState<MangoRoomStatus | null>(null);
  const [mangoChecking, setMangoChecking] = useState(false);
  const checkProject = activeRoom?.Project || manualProject;
  const checkUnit = activeRoom?.Room || manualRoom;
  const checkBuilding = activeRoom?.Building || manualBuilding;
  React.useEffect(() => {
    let cancelled = false;
    if (!checkProject || !checkUnit) { setMangoStatus(null); return; }
    setMangoChecking(true);
    checkRoomStatusInMango(checkProject, checkUnit, checkBuilding).then((r) => {
      if (!cancelled) { setMangoStatus(r); setMangoChecking(false); }
    });
    return () => { cancelled = true; };
  }, [checkProject, checkUnit, checkBuilding]);
  const mangoBlocks = mangoStatus?.checked === true && mangoStatus.available === false;
  // ห้องในระบบนี้จอง/ขายไปแล้ว → ออกใบใหม่ไม่ได้ (ใบที่บันทึกไว้แล้วเปิดดู/พิมพ์ซ้ำได้ตามเดิม)
  const unitBlocked = !initialData && mangoStatus?.quotable === false;

  
  React.useEffect(() => {
    if (currentProjectName === 'Project LUMINA' && quota === 'Foreigner') {
      setQuota('Thai');
    }
  }, [currentProjectName, quota]);

  const [randomSuffix] = useState(Date.now().toString().slice(-3));
  
  const quotationNo = React.useMemo(() => {
    if (seed?.QuotationNo) return seed.QuotationNo.replace('No. ', '');
    const prefix = currentProjectName === 'Project LOVEIT' ? 'LV' : currentProjectName === 'Project LUMINA' ? 'LU' : 'QT';
    const date = new Date();
    const d = String(date.getDate()).padStart(2, '0');
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const y = String(date.getFullYear()).slice(-2);
    return `${prefix}00${d}${m}${y}${randomSuffix}`;
  }, [currentProjectName, randomSuffix]);

  const dateStr = new Intl.DateTimeFormat('en-US', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(new Date());

  const validUntilDate = new Date();
  validUntilDate.setDate(validUntilDate.getDate() + 2);
  const validUntilStr = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: 'long', day: 'numeric'
  }).format(validUntilDate);

  // มือถือ/จอแคบ: แสดงทีละส่วน (ฟอร์ม หรือ ตัวอย่างใบ) และย่อใบ A4 ให้พอดีความกว้างจอ — จอกว้างยังวางข้างกันเหมือนเดิม
  const [mobileView, setMobileView] = useState<'form' | 'preview'>('form');
  const [previewWrapW, setPreviewWrapW] = useState(0);
  const previewWrapRef = React.useRef<HTMLDivElement | null>(null);
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < NARROW_BREAKPOINT);
  React.useEffect(() => {
    const onResize = () => {
      setIsNarrow(window.innerWidth < NARROW_BREAKPOINT);
      if (previewWrapRef.current) setPreviewWrapW(previewWrapRef.current.clientWidth);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileView]);
  const previewScale = isNarrow ? narrowPreviewScale(previewWrapW) : 0.9;
  const isAgencyUser = !!saleUser?.isAgency;
  const customerNameOk = isFullName(customerName);
  const phoneOk = isValidPhone(telNo);
  const emailOk = isValidEmail(email);
  const isFormValid = isQuotationFormValid({
    isAgency: isAgencyUser,
    customerName,
    telNo,
    email,
    salesPerson,
    room: activeRoom?.Room || manualRoom || '',
    project: activeRoom?.Project || manualProject || '',
    deposit,
    minDeposit,
    installmentsCount,
  });
  // เอเจนซี่: ไม่ขอส่วนลด = ออกใบเสนอราคาราคามาตรฐานเองได้ทันที, ขอส่วนลด = ส่งคำขอ (BK-06)
  // ออกจากคำขอที่อนุมัติแล้ว = ออกใบได้ด้วยส่วนลดที่อนุมัติ (BK-07)
  const agencyRequestMode = isAgencyUser && !approvedRequest && !initialData;
  const agencyAction = approvedRequest ? 'issue' : agencyQuotationAction(agencyRequestMode ? requestedDiscount : discount);
  const lockedByRequest = !!approvedRequest;

  const [isSaved, setIsSaved] = useState(!!initialData);
  // ส่ง PDF ได้เมื่อ: ข้อมูลครบ + ห้องยังเสนอราคาได้ + (เอเจนซี่) บันทึกแล้วและเป็นใบที่ออกได้ — เหมือนเงื่อนไขปุ่ม Print PDF
  const canSharePdf = isFormValid && !unitBlocked && (!isAgencyUser || (isSaved && agencyAction === 'issue'));

  /** วาดใบเสนอราคาที่แสดงอยู่เป็นไฟล์ PDF (A4 หน้าเดียว) — ใช้ทั้งตอนบันทึกและตอนส่งทาง LINE/WhatsApp/Email */
  const renderQuotationPdf = async (): Promise<Blob | null> => {
    const printElem = document.querySelector('.print-page') as HTMLElement | null;
    if (!printElem) return null;
    const originalTransform = printElem.style.transform;
    printElem.style.transform = 'none';
    let canvas: HTMLCanvasElement;
    try {
      canvas = await toCanvas(printElem, { pixelRatio: 2, backgroundColor: '#ffffff' });
    } finally {
      printElem.style.transform = originalTransform;
    }
    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    // ใบเสนอราคาพอดีหนึ่งหน้า A4 จึงย่อให้พอดีหน้าเดียว
    pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
    return pdf.output('blob');
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  // ส่ง PDF ทาง LINE / WhatsApp / Email — เปิดหน้าต่างแชร์ของเครื่อง (แนบไฟล์จริง) ถ้าแนบไม่ได้ให้ดาวน์โหลดแล้วเปิดช่องทางนั้น
  const [showPayment, setShowPayment] = useState(false);
  const [sharing, setSharing] = useState<ShareChannel | null>(null);
  const [shareNote, setShareNote] = useState('');
  const pdfCache = React.useRef<{ sig: string; file: File } | null>(null);
  const handleSharePdf = async (channel: ShareChannel) => {
    if (sharing) return;
    setSharing(channel);
    setShareNote('');
    try {
      const printElem = document.querySelector('.print-page') as HTMLElement | null;
      const noText = document.getElementById('quotation-no-display')?.textContent?.trim() || `No. ${quotationNo}`;
      // ใบเดิมที่ยังไม่มีอะไรเปลี่ยน ใช้ไฟล์ที่สร้างไว้แล้ว (ทำให้กดซ้ำบน iPhone ส่งได้ทันที)
      const sig = `${noText}|${includeFloorPlan}|${printElem?.innerText ?? ''}`;
      let file = pdfCache.current?.sig === sig ? pdfCache.current.file : null;
      if (!file) {
        const blob = await renderQuotationPdf();
        if (!blob) throw new Error('quotation preview not found');
        file = new File([blob], quotationPdfFileName(noText), { type: 'application/pdf' });
        pdfCache.current = { sig, file };
      }
      const subject = `Quotation ${noText} - ${currentProjectName}`;
      const text = `Quotation ${noText}\nUnit: ${activeRoom?.Room || manualRoom}\nProject: ${currentProjectName}\nCustomer: ${customerName}\nSpecial Price: ${formatCurrency(specialPrice)}`;
      const result = await sharePdfFile(file, { text, subject });
      if (result === 'needs-tap') {
        setShareNote(bi('PDF พร้อมแล้ว กดปุ่มอีกครั้งเพื่อส่ง', 'PDF is ready — tap the button again to send it.'));
        return;
      }
      if (result === 'unsupported') {
        downloadBlob(file, file.name);
        const url = channelUrl(channel, text, subject);
        if (channel === 'email') window.location.href = url;
        else window.open(url, '_blank');
        setShareNote(bi('ดาวน์โหลด PDF แล้ว — แนบไฟล์ในแอปที่เปิดขึ้น', 'PDF downloaded — attach it in the app that just opened.'));
      }
      if (result === 'shared' || result === 'unsupported') {
        logQuotationDownload(isSaved ? (savedQuotationNo || noText) : noText, 'pdf'); // BK-08 + audit log
      }
    } catch (e) {
      console.error('Error sharing PDF:', e);
      setShareNote(bi('สร้างไฟล์ PDF ไม่สำเร็จ ลองอีกครั้ง', 'Could not create the PDF. Please try again.'));
    } finally {
      setSharing(null);
    }
  };

  const handleSave = async () => {
    if (!isFormValid || unitBlocked) return;
    try {
      setIsSaving(true);
      // ตรวจสถานะห้องล่าสุดอีกครั้งก่อนบันทึก — กันกรณีเซลส์อีกคนเพิ่งจองห้องนี้ระหว่างที่ฟอร์มเปิดค้างอยู่
      // (เซิร์ฟเวอร์ตรวจซ้ำในธุรกรรมอีกชั้น ที่นี่แค่แจ้งเร็วและไม่ปล่อยให้พิมพ์ PDF ต่อ)
      if (!initialData) {
        const fresh = await checkRoomStatusInMango(activeRoom?.Project || manualProject || '', activeRoom?.Room || manualRoom || '', activeRoom?.Building || manualBuilding || '');
        if (fresh?.quotable === false) {
          setMangoStatus(fresh);
          alert(QUOTATION_UNAVAILABLE_MESSAGE);
          setIsSaving(false);
          return;
        }
      }
      // Save quotation to Tab QUATATION
      const expireDate = new Date();
      expireDate.setDate(expireDate.getDate() + 30);
      
      let currentQuotationNo = quotationNo;
      let isDuplicate = await checkQuotationExists(`No. ${currentQuotationNo}`);
      
      // Loop to ensure unique
      while (isDuplicate) {
        console.log(`[API] Quotation ${currentQuotationNo} already exists, generating a new one...`);
        await new Promise(r => setTimeout(r, 50)); // prevent rapid tight loop
        const newSuffix = Date.now().toString().slice(-3);
        currentQuotationNo = currentQuotationNo.slice(0, -3) + newSuffix;
        isDuplicate = await checkQuotationExists(`No. ${currentQuotationNo}`);
      }

      // Update the display immediately before print, just in case a new one was generated
      const displayElem = document.getElementById('quotation-no-display');
      if (displayElem) {
        displayElem.innerText = `No. ${currentQuotationNo}`;
      }

      const quotationData = {
        Project: activeRoom?.Project || manualProject || '',
        QuotationNo: `No. ${currentQuotationNo}`,
        Date: dateStr,
        CustomerID: `CU-${Date.now().toString().slice(-6)}`,
        Agency: agencyName || (saleUser?.isAgency ? saleUser.name : ''),
        ContactName: customerName || '',
        Email: email || '',
        Quota: quota || '',
        Phone: telNo || '',
        Status: 'Issued',
        ExpireDate: validUntilStr,
        SalesPerson: salesPerson || saleUser?.name || saleUser?.id || '',
        Unit: activeRoom?.Room || manualRoom || '',
        Remark: `Unit: ${activeRoom?.Room || manualRoom}, Quota: ${quota}${appliedDiscount > 0 ? `, Discount: ${appliedDiscount}` : ''}${approvedRequest ? `, Approval: ${approvedRequest.id}` : ''}`,
        agency_id: saleUser?.isAgency ? saleUser.id : (agencyCode || ''),
        created_by: saleUser?.name || saleUser?.id || ''
      };
      
      console.log('--- PREPARING TO SAVE QUOTATION ---');
      console.log('Quotation Data payload structure:', JSON.stringify(quotationData, null, 2));
      
      if (isAgencyUser && activeRoom?.Status !== 'Available') {
        alert('Cannot submit quotation. Room is not available.');
        setIsSaving(false);
        return;
      }

      if (isAgencyUser && agencyAction === 'request-approval') {
        await submitQuotationApproval({
          quotationNo: `No. ${currentQuotationNo}`,
          room: activeRoom?.Room || manualRoom || '',
          project: activeRoom?.Project || manualProject || '',
          agency: agencyName || '',
          salesPerson: salesPerson || '',
          customerName: customerName || '',
          agencyPhone: telNo || '',
          agencyEmail: email || '',
          customerPassport: '',
          customerIDCard: '',
          nationality: quota === 'Foreigner' ? 'Foreigner' : 'Thai',
          price: sellingPrice || activeRoom?.Price || 0,
          currentPrice: activeRoom?.Price || 0,
          quota,
          requestedDiscount: clampDiscount(requestedDiscount),
          pdfData: quotationData,
          createdBy: saleUser?.name
        });
        setIsSaved(true);
        alert(bi(
          'ส่งคำขอส่วนลดแล้ว ติดตามสถานะได้ที่ Quotation List → Discount Requests',
          'Discount request submitted. Track its status in Quotation List → Discount Requests.',
        ));
        onClose();
        return;
      }

      // เซิร์ฟเวอร์เป็นคนตัดสินใจสุดท้าย ถ้าไม่ผ่าน (เช่น Mango บอกว่าห้องไม่ว่างแล้ว) ต้องไม่ออกไฟล์ PDF ตามมา
      const saved = await saveQuotation(approvedRequest ? { ...quotationData, discountRequestId: approvedRequest.id } : quotationData);
      if (!saved) { setIsSaving(false); return; }
      setIsSaved(true);
      setSavedQuotationNo(`No. ${currentQuotationNo}`);

      // Generate and download PDF
      setTimeout(async () => {
        try {
          const blob = await renderQuotationPdf();
          if (blob) {
            downloadBlob(blob, `Quotation_${currentQuotationNo}.pdf`);
            logQuotationDownload(`No. ${currentQuotationNo}`, 'pdf'); // BK-08 + audit log
          }
        } catch (pdfErr) {
          console.error('Error generating PDF:', pdfErr);
        }
      }, 500);

    } catch (err) {
      console.error('Failed to save quotation:', err);
    } finally {
      setIsSaving(false);
    }
  };

  const handlePrintOnly = () => {
    if (unitBlocked) return;
    if (isSaved) logQuotationDownload(savedQuotationNo || `No. ${quotationNo}`, 'print'); // BK-08 + audit log
    try {
      if (window.self !== window.top) {
        setPrintError(true);
      }
      window.print();
    } catch (e) {
      setPrintError(true);
    }
  };

  // Pricing calculations
  const basePrice = activeRoom ? (activeRoom.Price || 0) : 0;
  let sellingPrice = 0;
  if (quota === 'Foreigner') sellingPrice = activeRoom ? (activeRoom.PriceFQ || basePrice) : basePrice;
  else if (quota === 'Thai') sellingPrice = activeRoom ? (activeRoom.PriceTQ || basePrice) : basePrice;
  else if (quota === 'Thai Company') sellingPrice = activeRoom ? (activeRoom.PriceTC || basePrice) : basePrice;
  
  if (sellingPrice === 0) sellingPrice = basePrice;
  
  // Special Price = ราคาขายตามโควตา − ส่วนลด (ไม่เกิน MAX_DISCOUNT และไม่เกินราคาขาย)
  const { applied: appliedDiscount, specialPrice } = applyDiscount(sellingPrice, discount);
  
  // Payment calculations based on Special Price
  const depositBaht = Math.max(minDeposit, deposit);
  const depositPct = specialPrice > 0 ? (depositBaht / specialPrice) * 100 : 0;
  
  const isTC = quota === 'Thai Company';
  const contractRate = isTC ? 0.2 : 0.3;
  const installRate = isTC ? 0.3 : 0.5;
  
  const contractBaht = Math.max(0, (contractRate * specialPrice) - depositBaht);
  const contractPct = specialPrice > 0 ? (contractBaht / specialPrice) * 100 : 0;
  
  const installmentBahtTotal = installRate * specialPrice;
  const installmentPct = installRate * 100;
  
  const onKeyBaht = Math.max(0, specialPrice - depositBaht - contractBaht - installmentBahtTotal);
  const onKeyPct = specialPrice > 0 ? (onKeyBaht / specialPrice) * 100 : 0;
  
  // Adjust installment slices if needed
  const installmentPerMonth = installmentsCount > 0 ? Math.floor(installmentBahtTotal / installmentsCount) : 0;
  const lastInstallment = installmentBahtTotal - (installmentPerMonth * (installmentsCount - 1));

  // Other Fees
  const sqm = parseFloat(activeRoom ? (activeRoom.Size || '0') : '0') || 0;
  const transferFee = (specialPrice * 0.01);
  const electricMeter = 10000;
  const sinkingFund = 600 * sqm;
  const commonFee = 50 * sqm * 12;
  const totalOtherFees = transferFee + electricMeter + sinkingFund + commonFee;
  const grandTotal = specialPrice + totalOtherFees;

  const floorPlanImage = activeRoom ? getFloorPlanUrl(activeRoom) : undefined;
  const roomPlanImage = activeRoom ? (roomPlanSrc || getRoomPreview(activeRoom)) : undefined;

  const displayImages: { title: string; src: string }[] = [];
  const activeProjStr = String(currentProjectName || '').toUpperCase().trim();

  if (includeFloorPlan) {
    if (activeProjStr.includes('HARMONIA')) {
      const harmoniaImg = harmoniaFloorPlanUrl(activeRoom?.Floor || manualFloor);
      displayImages.push({
        title: bi('Floor Plan / ผังชั้น'),
        src: harmoniaImg
      });
      // Harmonia เคยได้แต่ผังชั้น ไม่มีแปลนห้อง (แปลนยูนิตอยู่ที่ getRoomPreview → public/HARMONIA)
      if (roomPlanImage) {
        displayImages.push({
          title: bi('Room Plan / แปลนห้อง'),
          src: roomPlanImage
        });
      }
    } else {
      if (floorPlanImage) {
        displayImages.push({
          title: bi('Floor Plan / ผังชั้น'),
          src: floorPlanImage
        });
      }
      if (roomPlanImage) {
        displayImages.push({
          title: bi('Room Plan / แปลนห้อง'),
          src: roomPlanImage
        });
      }
    }
  }

  return (
    <>
    <div className="fixed inset-0 z-50 flex flex-col lg:flex-row items-stretch lg:items-center justify-center bg-black/60 p-2 lg:p-4 gap-2 lg:gap-0" data-testid="quotation-modal">
      <style>
        {`
          @media print {
            @page { size: A4 portrait; margin: 0; }
            html, body { 
              width: 210mm; 
              height: 297mm; 
              margin: 0 !important; 
              padding: 0 !important; 
              background: white; 
            }
            body * { visibility: hidden; }
            
            .print-page, .print-page * { visibility: visible; }
            .print-hidden { display: none !important; }
            
            .fixed.inset-0 {
              position: static !important;
              display: block !important;
              background: transparent !important;
              padding: 0 !important;
            }

            .print-container {
              display: block !important;
              overflow: visible !important;
              position: absolute;
              left: 0;
              top: 0;
              margin: 0 !important;
              padding: 0 !important;
              width: 210mm !important;
              height: 297mm !important;
              background: white !important;
            }

            .print-page {
              position: absolute;
              left: 0;
              top: 0;
              margin: 0 !important;
              padding: 6mm 10mm !important;
              box-shadow: none !important;
              width: 210mm !important;
              height: 297mm !important;
              box-sizing: border-box !important;
              transform: none !important;
              page-break-after: avoid !important;
              page-break-inside: avoid !important;
              overflow: hidden !important;
            }
          }
        `}
      </style>
      {/* มือถือ: สลับดู ฟอร์ม / ตัวอย่างใบเสนอราคา (ซ่อนตอนพิมพ์และบนจอกว้าง) */}
      <div className="print-hidden lg:hidden flex shrink-0 gap-1 rounded-xl bg-white p-1 shadow-lg" role="tablist" data-testid="qt-mobile-tabs">
        {([['form', bi('กรอกข้อมูล', 'Form')], ['preview', bi('ตัวอย่างใบเสนอราคา', 'Quotation preview')]] as const).map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={mobileView === id} data-testid={`qt-tab-${id}`}
            onClick={() => setMobileView(id)}
            className={`flex-1 rounded-lg py-2 text-sm font-bold ${mobileView === id ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>
            {label}
          </button>
        ))}
        <button type="button" onClick={onClose} aria-label="Close" className="px-3 rounded-lg text-slate-500 hover:bg-slate-100"><X size={18} /></button>
      </div>
      {/* Editor Panel (Hidden when printing) */}
      <div className={`print-hidden w-full lg:w-[400px] bg-white rounded-xl shadow-2xl flex-col min-h-0 flex-1 lg:flex-none lg:h-full lg:max-h-[90vh] lg:mr-4 shrink-0 overflow-y-auto ${mobileView === 'form' ? 'flex' : 'hidden lg:flex'}`}>
        <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10">
          <h2 className="text-lg font-bold">Generate Quotation</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full"><X size={18} /></button>
        </div>
        <div className="p-4 space-y-4">
          <div className="border-b pb-4">
            <label className="block text-xs font-bold mb-1">Quota <span className="text-red-500">*</span></label>
            <select className="w-full border p-2 rounded bg-slate-50" value={quota} onChange={e => setQuota(e.target.value as any)} disabled={lockedByRequest}>
              {currentProjectName !== 'Project LUMINA' && <option value="Foreigner">Foreigner</option>}
              <option value="Thai">Thai</option>
              <option value="Thai Company">Thai Company</option>
            </select>
          </div>
          {!room && (
            <div className="grid grid-cols-2 gap-2 pb-4 border-b">
              <div className="col-span-2">
                <label className="block text-xs font-bold mb-1">Project Name <span className="text-red-500">*</span></label>
                <select className="w-full border p-2 rounded bg-white" value={manualProject} disabled={lockedByRequest} onChange={e => { 
                  setManualProject(e.target.value); 
                  setManualBuilding('');
                  setManualFloor('');
                  setManualRoom(''); 
                }}>
                  {availableProjects.map((p, i) => <option key={`${p}-${i}`} value={p}>{p}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Building <span className="text-red-500">*</span></label>
                <select className="w-full border p-2 rounded bg-white" value={manualBuilding} disabled={lockedByRequest} onChange={e => {
                  setManualBuilding(e.target.value);
                  setManualFloor('');
                  setManualRoom('');
                }}>
                  <option value="">All</option>
                  {availableBuildings.map(b => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Floor</label>
                <select className="w-full border p-2 rounded bg-white" value={manualFloor} disabled={lockedByRequest} onChange={e => {
                  setManualFloor(e.target.value);
                  setManualRoom('');
                }}>
                  <option value="">All</option>
                  {availableFloorsInBuilding.map(f => (
                    <option key={f} value={f}>FL {f}</option>
                  ))}
                </select>
              </div>

              {(mangoChecking || mangoStatus) && (
                <div className="col-span-2">
                  {mangoChecking ? (
                    <div className="text-[11px] text-slate-500 border border-slate-200 bg-slate-50 rounded p-2">
                      กำลังตรวจสถานะห้องกับ Mango…
                    </div>
                  ) : unitBlocked ? (
                    <div className="text-[11px] font-bold text-rose-700 border border-rose-300 bg-rose-50 rounded p-2" role="alert">
                      {QUOTATION_UNAVAILABLE_MESSAGE}
                      {mangoStatus?.dbStatus ? ` (${mangoStatus.dbStatus})` : ''}
                    </div>
                  ) : mangoBlocks ? (
                    <div className="text-[11px] font-bold text-rose-700 border border-rose-300 bg-rose-50 rounded p-2">
                      {mangoStatus?.reason} — ออกใบเสนอราคาห้องนี้ไม่ได้
                    </div>
                  ) : mangoStatus?.checked && mangoStatus.available ? (
                    <div className="text-[11px] text-emerald-700 border border-emerald-200 bg-emerald-50 rounded p-2">
                      ตรวจกับ Mango แล้ว ห้องยังว่างอยู่
                    </div>
                  ) : mangoStatus?.checked === false ? (
                    <div className="text-[11px] text-amber-700 border border-amber-200 bg-amber-50 rounded p-2">
                      ตรวจกับ Mango ไม่ได้ ({mangoStatus.reason})
                    </div>
                  ) : null}
                </div>
              )}

              <div className="col-span-2">
                <label className="block text-xs font-bold mb-1">Room <span className="text-red-500">*</span></label>
                <select className="w-full border p-2 rounded bg-white" value={manualRoom} disabled={lockedByRequest} onChange={e => setManualRoom(e.target.value)}>
                  <option value="">Select Room</option>
                  {availableRoomsInFloor.map((r, i) => (
                    <option key={`${r.Room}-${i}`} value={r.Room}>Building {r.Building || '-'} FL {r.Floor || '-'} Room {String(r.Room || '').slice(-3)}</option>
                  ))}
                </select>
              </div>
              
              <div>
                <label className="block text-xs font-bold mb-1">SQM</label>
                <input type="text" className="w-full border p-2 rounded bg-slate-50 text-slate-500" value={activeRoom?.Size || '0'} disabled />
              </div>
            </div>
          )}
          {/* ราคา/ส่วนลด — แสดงทั้งตอนเปิดจากห้องและตอนเลือกห้องเอง */}
          <div className="grid grid-cols-2 gap-2 pb-4 border-b">
            <div>
              <label className="block text-xs font-bold mb-1">{bi("Selling Price / ราคาขาย")}</label>
              <input type="text" className="w-full border p-2 rounded bg-slate-50 text-slate-500" value={formatCurrency(sellingPrice)} disabled />
            </div>
            {agencyRequestMode ? (
              <div>
                {/* BK-06: เอเจนซี่ "ขอ" ส่วนลดได้เท่านั้น — ใบเสนอราคายังเป็นราคามาตรฐานจนกว่าจะอนุมัติ */}
                <label className="block text-xs font-bold mb-1">{bi("Request Discount / ขอส่วนลด ")}<span className="font-normal text-slate-500">(max {formatCurrency(MAX_DISCOUNT)})</span></label>
                <input
                  type="number"
                  min={0}
                  max={MAX_DISCOUNT}
                  step={1000}
                  inputMode="numeric"
                  aria-label="Requested discount"
                  className="w-full border p-2 rounded"
                  value={requestedDiscount || ''}
                  placeholder="0"
                  onChange={e => setRequestedDiscount(clampDiscount(Number(e.target.value)))}
                />
                {requestedDiscount > 0 && (
                  <div className="text-[10px] text-amber-700 mt-1">
                    {bi('เป็นคำขอเท่านั้น ใบเสนอราคาจะมีส่วนลดหลังได้รับอนุมัติ', 'Request only — the quotation shows the discount after approval')}
                  </div>
                )}
              </div>
            ) : (
            <div>
              <label className="block text-xs font-bold mb-1">{approvedRequest ? bi("Approved Discount / ส่วนลดที่อนุมัติ ") : bi("Discount / ส่วนลด ")}<span className="font-normal text-slate-500">(max {formatCurrency(MAX_DISCOUNT)})</span></label>
              <input
                type="number"
                min={0}
                max={MAX_DISCOUNT}
                step={1000}
                inputMode="numeric"
                aria-label="Discount"
                className={`w-full border p-2 rounded ${canDiscount && !isAgencyUser ? '' : 'bg-slate-50 text-slate-400'}`}
                value={discount || ''}
                placeholder="0"
                disabled={!canDiscount || isAgencyUser}
                title={approvedRequest ? `Approved in request ${approvedRequest.id}` : canDiscount ? undefined : 'No permission to apply a discount (quotation.discount)'}
                onChange={e => setDiscount(clampDiscount(Number(e.target.value)))}
              />
              {appliedDiscount < clampDiscount(discount) && (
                <div className="text-[10px] text-red-600 mt-1">{bi("Discount cannot exceed selling price / ส่วนลดเกินราคาขาย")}</div>
              )}
            </div>
            )}
            <div className="col-span-2">
              <label className="block text-xs font-bold mb-1">{bi("Special Price / ราคาพิเศษ (net)")}</label>
              <input type="text" className="w-full border p-2 rounded bg-emerald-50 font-bold text-emerald-800" value={formatCurrency(specialPrice)} disabled />
            </div>
          </div>
          <div>
            <label htmlFor="qt-customer-name" className="block text-xs font-bold mb-1">{bi('Customer Full Name / ชื่อ-นามสกุลลูกค้า')} <span className="text-red-500">*</span></label>
            <input id="qt-customer-name" data-testid="qt-customer-name" type="text" autoComplete="off" className={`w-full border p-2 rounded disabled:bg-slate-50 ${customerName.trim() && !customerNameOk ? 'border-red-400' : ''}`} value={customerName} disabled={lockedByRequest} onChange={e => setCustomerName(e.target.value)} placeholder={bi('ชื่อ นามสกุล', 'First name + last name')} />
            {customerName.trim() && !customerNameOk && (
              <div className="mt-1 text-[11px] text-red-500" data-testid="qt-name-hint">{bi('กรอกชื่อและนามสกุลให้ครบจึงจะออกใบเสนอราคาได้', 'Enter the full name (first and last name) to issue the quotation.')}</div>
            )}
            <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50 p-2 text-[11px] leading-snug text-sky-900" data-testid="qt-privacy-notice">
              <div className="font-bold flex items-center gap-1"><ShieldCheck size={12} /> {bi('Customer data privacy / การคุ้มครองข้อมูลลูกค้า')}</div>
              <div className="mt-0.5">{bi(PRIVACY_NOTICE_TH, PRIVACY_NOTICE_EN)}</div>
            </div>
          </div>
          <div>
            <label htmlFor="qt-agency-phone" className="block text-xs font-bold mb-1">{bi('Agency Tel No. / เบอร์โทรเอเจนซี่')} <span className="text-red-500">*</span> <span className="text-[10px] font-normal text-slate-400">{bi('(not the customer / ไม่ใช่ของลูกค้า)')}</span></label>
            <input id="qt-agency-phone" data-testid="qt-agency-phone" type="tel" inputMode="tel" autoComplete="tel" className={`w-full border p-2 rounded ${!phoneOk ? 'border-red-300' : ''}`} value={telNo} onChange={e => setTelNo(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label htmlFor="qt-agency-email" className="block text-xs font-bold mb-1">{bi('Agency Email / อีเมลเอเจนซี่')} <span className="text-red-500">*</span> <span className="text-[10px] font-normal text-slate-400">{bi('(not the customer / ไม่ใช่ของลูกค้า)')}</span></label>
            <input id="qt-agency-email" data-testid="qt-agency-email" type="email" inputMode="email" autoComplete="email" className={`w-full border p-2 rounded ${!emailOk ? 'border-red-300' : ''}`} value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-bold mb-1">Sales Person {!isAgencyUser && <span className="text-red-500">*</span>}</label>
            <input type="text" className="w-full border p-2 rounded" value={salesPerson} onChange={e => setSalesPerson(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-bold mb-1">Agency <span className="text-[10px] font-normal text-slate-400">{bi('(ค้นหาจาก Agency Care)', '(search Agency Care)')}</span></label>
            <AgencySearchInput
              value={agencyName}
              onChange={(name, code) => { setAgencyName(name); setAgencyCode(code); }}
              disabled={!!saleUser?.isAgency}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t">
            <div>
              <label className="block text-xs font-bold mb-1">{bi(`Deposit (฿) Min ${formatCurrency(minDeposit)}`)}</label>
              <input type="number" className="w-full border p-2 rounded text-xs font-semibold" value={deposit} onChange={e => setDeposit(Number(e.target.value))} min={minDeposit} />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">No. of Installments</label>
              <input type="number" className="w-full border p-2 rounded text-xs font-semibold" value={installmentsCount} onChange={e => setInstallmentsCount(Number(e.target.value))} />
            </div>
          </div>

          {/* Template Settings & Customization */}
          <div className="mt-4 pt-4 border-t space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1">
                <Globe size={13} className="text-[#c9a84c]" /> Template & Layout
              </span>
              <span className="text-[10px] font-bold text-slate-500">EN / TH</span>
            </div>

            <div className="space-y-1.5 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={includeFloorPlan} onChange={e => setIncludeFloorPlan(e.target.checked)} className="rounded text-slate-900" />
                <span>{bi('แนบผังห้อง (Floor Plan)', 'Attach floor plan')}</span>
              </label>
            </div>
          </div>

          {/* Quick Share Buttons */}
          <div className="mt-4 pt-3 border-t" data-testid="qt-share">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider mb-1 flex items-center gap-1">
              <Share2 size={12} /> Direct Share & Export
            </span>
            <p className="text-[11px] text-slate-500 mb-2">{bi('ส่งใบเสนอราคาเป็นไฟล์ PDF ให้ลูกค้า', 'Send the quotation to the customer as a PDF file')}</p>
            <div className="grid grid-cols-4 gap-1.5">
              {([
                ['line', 'LINE', <MessageCircle size={14} key="i" />, 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'],
                ['whatsapp', 'WhatsApp', <Share2 size={14} key="i" />, 'bg-green-50 text-green-700 border-green-200 hover:bg-green-100'],
                ['email', 'Email', <Mail size={14} key="i" />, 'bg-sky-50 text-sky-700 border-sky-200 hover:bg-sky-100'],
              ] as const).map(([ch, label, icon, cls]) => (
                <button
                  key={ch}
                  type="button"
                  data-testid={`qt-share-${ch}`}
                  disabled={!canSharePdf || !!sharing}
                  onClick={() => handleSharePdf(ch)}
                  className={`p-2 rounded-lg border text-[10px] font-bold flex flex-col items-center justify-center gap-1 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${cls}`}
                >
                  {sharing === ch ? <span className="h-3.5 w-3.5 rounded-full border-2 border-current border-t-transparent animate-spin" /> : icon}
                  {label}
                  <span className="text-[9px] font-semibold opacity-70 flex items-center gap-0.5"><FileText size={9} /> PDF</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  const link = `${window.location.origin}?quotation=${quotationNo}`;
                  navigator.clipboard.writeText(link);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="p-2 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold flex flex-col items-center justify-center gap-1 hover:bg-slate-200 transition-colors"
              >
                {copiedLink ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                {copiedLink ? 'Copied' : 'Copy'}
              </button>
            </div>
            {!canSharePdf && (
              <p className="mt-1.5 text-[11px] text-slate-500" data-testid="qt-share-hint">
                {isAgencyUser && isFormValid && !(isSaved && agencyAction === 'issue')
                  ? bi('กด Save ก่อน จึงจะส่ง PDF ได้', 'Save the quotation first, then send the PDF.')
                  : bi('กรอกข้อมูลที่จำเป็นให้ครบก่อนส่ง PDF', 'Complete the required fields to send the PDF.')}
              </p>
            )}
            {shareNote && <p className="mt-1.5 text-[11px] font-semibold text-sky-700" role="status" data-testid="qt-share-note">{shareNote}</p>}
          </div>
          {/* ชำระเงินจอง: บัญชีธนาคาร/QR ของโครงการ และส่งสำเนาสลิปให้ทีมงาน — จองได้จากใบเสนอราคาที่บันทึกแล้ว */}
          <div className="mt-3">
            <button
              type="button"
              data-testid="qt-pay"
              disabled={!isSaved || unitBlocked}
              onClick={() => setShowPayment(true)}
              className="w-full rounded-lg border-2 border-[#c9a84c] bg-white py-2.5 text-sm font-bold text-slate-900 flex items-center justify-center gap-2 hover:bg-[#c9a84c]/10 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Landmark size={16} /> {bi('ชำระเงินจอง / ส่งสลิป', 'Pay deposit / send pay slip')}
            </button>
            {!isSaved && <p className="mt-1 text-[11px] text-slate-500" data-testid="qt-pay-hint">{bi('กด Save ก่อน จึงจะชำระเงินจองจากใบเสนอราคานี้ได้', 'Save the quotation first, then pay the deposit from it.')}</p>}
          </div>

        </div>
        <div className="p-4 border-t mt-auto sticky bottom-0 bg-white">
          <div className="flex gap-2">
            <button 
              onClick={handleSave}
              disabled={isSaving || !isFormValid || unitBlocked}
              className={`flex-1 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                (isSaving || !isFormValid || unitBlocked) ? 'bg-gray-400 cursor-not-allowed' : (isSaved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#c9a84c] hover:bg-[#b0923e]')
              }`}
            >
              {isAgencyUser && agencyAction === 'request-approval' ? (
                 <><Send size={18} /> {isSaving ? 'Submitting...' : (isSaved ? 'Submitted' : 'Request Discount')}</>
              ) : (
                 <><Save size={18} /> {isSaving ? 'Saving...' : (isSaved ? 'Saved' : (isAgencyUser ? 'Save & Download PDF' : 'Save'))}</>
              )}
            </button>
            {/* เอเจนซี่พิมพ์ได้หลังบันทึกแล้วเท่านั้น เพื่อให้ทุกใบที่ส่งถึงลูกค้ามีบันทึกในระบบ */}
            {(!isAgencyUser || (isSaved && agencyAction === 'issue')) && (
                <button 
                onClick={handlePrintOnly}
                className={`flex-1 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                    (!isFormValid || unitBlocked) ? 'bg-gray-400 cursor-not-allowed' : 'bg-slate-800 hover:bg-slate-900'
                }`}
                disabled={!isFormValid || unitBlocked}
                >
                <Printer size={18} /> Print PDF
                </button>
            )}
          </div>
          {!isFormValid && (
            <div className="mt-2 text-xs text-red-500 text-center" data-testid="qt-invalid-hint">
              {bi(
                `ต้องกรอกก่อนออกใบ: ห้อง, ชื่อ-นามสกุลลูกค้า, เบอร์โทรและอีเมลของเอเจนซี่${isAgencyUser ? '' : ' และชื่อผู้ขาย'}`,
                `Required before issuing: a room, the customer's full name (first + last name), the agency's phone and email${isAgencyUser ? '' : ', and a sales person'}.`
              )}
            </div>
          )}
          {printError && (
            <div className="mt-2 text-xs text-red-500 text-center font-semibold animate-in fade-in">
              * Print may not work in preview.<br/>Please click "Open in new tab" icon (top right) to print.
            </div>
          )}
        </div>
      </div>

      {/* Preview / Print Area (A4 size wrapper) */}
      <div ref={previewWrapRef} data-testid="qt-preview-pane" className={`flex-1 min-w-0 min-h-0 lg:max-h-[90vh] overflow-y-auto overflow-x-hidden lg:overflow-x-auto bg-slate-200 p-2 lg:p-4 rounded-xl print-container ${mobileView === 'preview' ? 'block' : 'fixed left-[-10000px] top-0 w-[794px] lg:static lg:left-auto lg:w-auto lg:block'}`}>
        {/* Actual A4 Page */}
        <div className="bg-white mx-auto shadow-sm print-page flex flex-col relative" style={isNarrow
          ? { width: '210mm', height: '297mm', padding: '8mm 12mm', transform: `scale(${previewScale})`, transformOrigin: 'top left', marginBottom: `-${Math.round(1123 * (1 - previewScale))}px`, overflow: 'hidden' }
          : { width: '210mm', height: '297mm', padding: '8mm 12mm', transform: 'scale(0.9)', transformOrigin: 'top center', marginBottom: '-25mm', overflow: 'hidden' }}>
          
          {/* Header */}
          <div className="flex justify-between items-start mb-6">
            <div className="w-[200px]">
              <img src={quotationLogoFor(currentProjectName)} alt={currentProjectName} className="h-[50px] object-contain mb-1" />
            </div>
            <div className="text-right">
              <h1 className="text-2xl font-black mb-1">{bi("QUOTATION / ใบเสนอราคา")}</h1>
              <div id="quotation-no-display" className="text-[13px] font-bold mb-0.5">No. {quotationNo}</div>
              <div className="text-[11px] text-slate-500">{bi("(Actual Selling Price / ราคาเสนอขายจริง)")}</div>
            </div>
          </div>

          <div className="flex flex-col gap-1 text-[13px] mb-3 w-full">
            <div className="flex justify-between items-start">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[185px] shrink-0">{bi("CUSTOMER / ชื่อลูกค้า :")}</span>
                  <span>{customerName || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[185px] shrink-0">{bi("AGENCY TEL / เบอร์โทรเอเจนซี่ :")}</span>
                  <span>{telNo || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[185px] shrink-0">{bi("AGENCY EMAIL / อีเมลเอเจนซี่ :")}</span>
                  <span>{email || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[185px] shrink-0">{bi("SALES PERSON / ผู้ขาย :")}</span>
                  <span>{salesPerson || '-'}</span>
                </div>
                {agencyName && (
                  <div className="flex items-center gap-2">
                    <span className="font-bold w-[185px] shrink-0">{bi("AGENCY / เอเจนซี่ :")}</span>
                    <span>{agencyName}{agencyCode && agencyCode !== agencyName ? ` (${agencyCode})` : ''}</span>
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5 items-end">
                <div className="flex items-center gap-2">
                  <span className="font-bold">{bi("DATE / วันที่ :")}</span>
                  <span>{dateStr}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">{bi("QUOTA / โควต้า :")}</span>
                  <span>{quota}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex gap-4 mb-1">
            <div className="flex-1 text-[13px]">
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{bi("Project / โครงการ:")}</div>
                <div>{currentProjectName}</div>
              </div>
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{bi("Unit / ยูนิต:")}</div>
                <div>
                  {activeRoom 
                    ? <>Building <b>{activeRoom.Building || '-'}</b>&nbsp;&nbsp;&nbsp;FL <b>{activeRoom.Floor || '-'}</b>&nbsp;&nbsp;&nbsp;Room <b>{String(activeRoom.Room || '').slice(-3)}</b></>
                    : manualRoom}
                </div>
              </div>
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{bi("SQM / ขนาด ตร.ม.:")}</div>
                <div>{(parseFloat(activeRoom?.Size || '0') || 0).toFixed(2)}</div>
              </div>
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{bi("Selling Price / ราคาขาย:")}</div>
                <div className={appliedDiscount > 0 ? 'text-slate-500 line-through' : 'font-bold'}>{formatCurrency(sellingPrice)}</div>
              </div>
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase text-slate-500">{bi("Discount / ส่วนลด:")}</div>
                <div className="font-bold text-slate-500">{appliedDiscount > 0 ? `- ${formatCurrency(appliedDiscount)}` : formatCurrency(0)}</div>
              </div>
              <div className="grid grid-cols-[200px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{bi("Special Price / ราคาพิเศษ:")}</div>
                <div className="font-bold">{formatCurrency(specialPrice)}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[1.2fr_1fr] gap-6 mt-1">
            {/* Payment Plan */}
            <div className="text-[11px]">
              <div className="font-bold mb-1.5 uppercase text-[12px]">{bi("Payment Plan / แผนการชำระเงิน:")}</div>
              <div className="grid grid-cols-[95px_48px_85px_28px_1fr] gap-x-2 gap-y-1 mb-2 items-center">
                <div className="uppercase">{bi("Deposit / จอง:")}</div>
                <div className="text-right">{(deposit / specialPrice * 100).toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(depositBaht)}</div>
                <div>Baht</div>
                <div>{bi("today / วันจอง")}</div>

                <div className="uppercase">{bi("Contract / สัญญา:")}</div>
                <div className="text-right">{contractPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(contractBaht)}</div>
                <div>Baht</div>
                <div>{bi("after 14 days / 14 วัน")}</div>

                <div className="uppercase">{bi("Install / ผ่อน:")}</div>
                <div className="text-right">{installmentPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(installmentBahtTotal)}</div>
                <div>Baht</div>
                <div>{bi("after 30 days / 30 วัน")}</div>

                <div className="col-start-3 text-center border-b border-black mt-0.5">{installmentsCount}</div>
                <div className="col-start-4 col-span-2 mt-0.5">{bi("Installments / จำนวนงวด")}</div>

                {installmentsCount > 1 && (
                  <>
                    <div className="col-start-2 text-right">#1-{installmentsCount - 1}</div>
                    <div className="text-right border-b border-black">{formatCurrency(installmentPerMonth)}</div>
                    <div className="col-start-4 col-span-2">{bi("Each inst. / งวดละ")}</div>
                  </>
                )}
                
                {installmentsCount > 0 && (
                  <>
                    <div className="col-start-2 text-right">#{installmentsCount}</div>
                    <div className="text-right border-b border-black">{formatCurrency(lastInstallment)}</div>
                    <div className="col-start-4 col-span-2">{bi("Each inst. / งวดละ")}</div>
                  </>
                )}

                <div className="uppercase mt-0.5">{bi("On Key / โอน:")}</div>
                <div className="text-right mt-0.5">{onKeyPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black mt-0.5">{formatCurrency(onKeyBaht)}</div>
                <div className="mt-0.5"></div>
                <div className="mt-0.5"></div>

                <div className="uppercase font-bold mt-1">{bi("Total / รวม:")}</div>
                <div className="font-bold text-right col-start-3 mt-1">{formatCurrency(specialPrice)}</div>
              </div>
            </div>

            {/* Other Fees */}
            <div className="text-[11px]">
              <div className="font-bold mb-1.5 uppercase text-[12px]">{bi("Other Fees / ค่าใช้จ่ายอื่นๆ:")}</div>
              <div className="grid grid-cols-[150px_80px_1fr] gap-x-2 gap-y-1 mb-2">
                <div>{bi("Transfer fee 1% / ค่าโอน")}</div>
                <div className="text-right border-b border-black">{formatCurrency(transferFee)}</div>
                <div className="text-[9px]">{bi("(1% of selling price, one time / จ่ายวันโอน)")}</div>

                <div>{bi("Electric meter / ค่ามิเตอร์ไฟ")}</div>
                <div className="text-right border-b border-black">{formatCurrency(electricMeter)}</div>
                <div className="text-[9px]">(10,000 THB - One Time)</div>

                <div>{bi("Sinking fund / กองทุนส่วนกลาง")}</div>
                <div className="text-right border-b border-black">{formatCurrency(sinkingFund)}</div>
                <div className="text-[9px]">(600THB x SQM - one time)</div>

                <div>{bi("Common fee 50 B/sqm / ค่าส่วนกลาง")}</div>
                <div className="text-right border-b border-black">{formatCurrency(commonFee)}</div>
                <div className="text-[9px]">(50 THB x SQM x 12 - Yearly)</div>

                <div className="uppercase mt-1 font-bold">{bi("Total Fees / รวม:")}</div>
                <div className="text-right mt-1 font-bold">{formatCurrency(totalOtherFees)}</div>
                <div></div>

                <div className="uppercase font-bold col-span-3 bg-gray-200 px-2 mt-2 py-1.5 flex items-center justify-between">
                  <div>{bi("Grand Total / ยอดรวมสุทธิ")}</div>
                  <div className="text-right text-[13px]">{formatCurrency(grandTotal)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Attachment Images: Floor Plan + Room Plan in one frame */}
          {displayImages.length > 0 && (
            <div
              style={{ border: '1.5px solid #1e293b' }}
              className="mt-1.5 mb-1.5 w-full h-[155px] p-1.5 bg-white box-border rounded shadow-xs overflow-hidden flex gap-3"
            >
              {displayImages.slice(0, 2).map((img, idx) => (
                <div key={idx} className="flex-1 min-w-0 h-full flex flex-col items-center justify-center overflow-hidden">
                  <span className="text-[9px] font-bold mb-1 text-slate-800 uppercase tracking-tight truncate w-full text-center">
                    {img.title}
                  </span>
                  <img
                    src={img.src}
                    alt={img.title}
                    className="flex-1 min-h-0 w-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Remarks */}
          <div className="mt-1 text-sm">
            <div className="flex gap-4">
              <div className="font-italic uppercase font-bold w-[185px] shrink-0">{bi("Remarks / หมายเหตุ:")}</div>
              <div>
                <div className="italic text-[10px] mt-0.5">{bi("Hereby, both parties agree with these conditions. / ทั้งสองฝ่ายตกลงยอมรับเงื่อนไขและรายละเอียดข้างต้นนี้")}</div>
                <div className="italic text-[10px]">{bi("*We have the right to sell this unit without prior notice if no deposit is placed. / *ขอสงวนสิทธิ์ในการจำหน่ายยูนิตนี้โดยไม่ต้องแจ้งให้ทราบล่วงหน้าหากยังไม่วางเงินจอง")}</div>
                <div className="italic text-[9px] text-slate-500 mt-0.5" data-testid="qt-privacy-footer">{bi(PRIVACY_FOOTER_TH, PRIVACY_FOOTER_EN)}</div>
              </div>
            </div>
          </div>

          {/* Signatures */}
          <div className="mt-4 text-sm pb-0">
            <div className="pt-2 break-inside-avoid">
              <div className="font-bold mb-2 text-[13px]">{bi("Offer By / เสนอโดย:")}</div>
              <div className="grid grid-cols-2 gap-y-3 gap-x-12 px-8 pb-0">
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{bi("Assistant Manager / ผช.ผู้จัดการ")}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold truncate w-full min-h-[18px]">{customerName || '\u00a0'}</div>
                  <div className="text-[11px] text-center text-slate-600">{bi("Customer name / ลูกค้า")}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{bi("Manager / ผู้จัดการ")}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{bi("Sale Representative / เจ้าหน้าที่ฝ่ายขาย")}</div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
    {showPayment && (
      <PaymentModal
        project={String(currentProjectName || '')}
        unit={String(activeRoom?.Room || manualRoom || '')}
        quotationNo={savedQuotationNo || `No. ${quotationNo}`}
        customerName={customerName}
        amount={depositBaht}
        onClose={() => setShowPayment(false)}
      />
    )}
    </>
  );
};
