import React, { useState } from 'react';
import { Room, SaleUser } from '../types';
import { X, Printer, Save, Send, Share2, Copy, Check, Download, Mail, MessageCircle, FileText, Globe } from 'lucide-react';
import { formatCurrency, formatDisplayPrice, getRoomPrice } from '../lib/utils';
import { getFloorPlanUrl } from '../lib/utils';
import { getRoomPreview, getHardcodedImages } from './RoomDetailsModal';
import { saveQuotation, checkQuotationExists, QuotationData } from '../services/api';
import { submitQuotationApproval } from '../services/quotationApproval';
import { toCanvas } from 'html-to-image';
import { jsPDF } from 'jspdf';

interface QuotationModalProps {
  initialData?: QuotationData;
  room?: Room | null;
  roomPlanSrc?: string | null; // The selected room plan image
  allRooms?: Room[];
  defaultSalesPerson?: string;
  saleUser?: SaleUser | null;
  onClose: () => void;
}

export const QuotationModal: React.FC<QuotationModalProps> = ({ room, roomPlanSrc, allRooms, defaultSalesPerson, saleUser, initialData, onClose }) => {
  const [customerName, setCustomerName] = useState(initialData?.ContactName || '');
  const [telNo, setTelNo] = useState(initialData?.Phone || '');
  const [email, setEmail] = useState(initialData?.Email || '');
  const [agencyName, setAgencyName] = useState(initialData?.Agency || saleUser?.name || '');
  const [salesPerson, setSalesPerson] = useState(initialData?.SalesPerson || defaultSalesPerson || saleUser?.name || '');
  const initQuota = initialData?.Quota as any;
  const [quota, setQuota] = useState<'Foreigner' | 'Thai' | 'Thai Company'>(
    ['Foreigner', 'Thai', 'Thai Company'].includes(initQuota) ? initQuota : 'Foreigner'
  );
  
  const [deposit, setDeposit] = useState(100000);
  const [installmentsCount, setInstallmentsCount] = useState(24);
  const [discount, setDiscount] = useState(0);
  
  // Template Customization Options
  const [templateLang, setTemplateLang] = useState<'TH' | 'EN'>('TH');
  const [includeFloorPlan, setIncludeFloorPlan] = useState(true);
  const [includeMasterPlan, setIncludeMasterPlan] = useState(true);
  const [includePhotos, setIncludePhotos] = useState(true);
  const [includePromotions, setIncludePromotions] = useState(true);
  const [promoDetails, setPromoDetails] = useState('แถมฟรี เฟอร์นิเจอร์ตกแต่งครบชุด + เครื่องปรับอากาศ + ฟรีค่าใช้จ่ายวันโอน');
  const [copiedLink, setCopiedLink] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [printError, setPrintError] = useState(false);

  const availableProjects = allRooms ? Array.from(new Set(allRooms.map(r => r.Project).filter(Boolean))) : [];
  const [manualProject, setManualProject] = useState(initialData?.Project || room?.Project || availableProjects[0] || '');
  
  const initialRoomMatch = initialData && allRooms ? allRooms.find(r => r.Project === initialData.Project && r.Room === initialData.Unit) : null;
  const [manualBuilding, setManualBuilding] = useState(initialRoomMatch?.Building || room?.Building || '');
  const [manualFloor, setManualFloor] = useState(initialRoomMatch?.Floor || room?.Floor || '');
  const [manualRoom, setManualRoom] = useState(initialData?.Unit || room?.Room || '');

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

  // Generate Quotation Number
  const currentProjectName = activeRoom?.Project || manualProject;
  
  React.useEffect(() => {
    if (currentProjectName === 'Project LUMINA' && quota === 'Foreigner') {
      setQuota('Thai');
    }
  }, [currentProjectName, quota]);

  const [randomSuffix] = useState(Date.now().toString().slice(-3));
  
  const quotationNo = React.useMemo(() => {
    if (initialData?.QuotationNo) return initialData.QuotationNo.replace('No. ', '');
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

  const isFormValid = customerName.trim() !== '' &&
    telNo.trim() !== '' &&
    email.trim() !== '' &&
    salesPerson.trim() !== '' &&
    (activeRoom?.Room || manualRoom) !== '' &&
    (activeRoom?.Project || manualProject) !== '' &&
    deposit >= 100000 &&
    installmentsCount > 0;

  const [isSaved, setIsSaved] = useState(!!initialData);

  const handleSave = async () => {
    if (!isFormValid) return;
    try {
      setIsSaving(true);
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
        CustomerID: telNo || `CU-${Date.now().toString().slice(-6)}`,
        Agency: agencyName || saleUser?.name || saleUser?.id || '',
        ContactName: customerName || '',
        Email: email || '',
        Quota: quota || '',
        Phone: telNo || '',
        Status: 'Issued',
        ExpireDate: validUntilStr,
        SalesPerson: salesPerson || saleUser?.name || saleUser?.id || '',
        Unit: activeRoom?.Room || manualRoom || '',
        Remark: `Unit: ${activeRoom?.Room || manualRoom}, Quota: ${quota}`,
        agency_id: saleUser?.id || '',
        created_by: saleUser?.name || saleUser?.id || ''
      };
      
      console.log('--- PREPARING TO SAVE QUOTATION ---');
      console.log('Quotation Data payload structure:', JSON.stringify(quotationData, null, 2));
      
      if (saleUser?.isAgency) {
        if (activeRoom?.Status !== 'Available') {
            alert('Cannot submit quotation. Room is not available.');
            setIsSaving(false);
            return;
        }

        await submitQuotationApproval({
          quotationNo: `No. ${currentQuotationNo}`,
          room: activeRoom?.Room || manualRoom || '',
          project: activeRoom?.Project || manualProject || '',
          agency: agencyName || '',
          salesPerson: salesPerson || '',
          customerName: customerName || '',
          customerPhone: telNo || '',
          customerEmail: email || '',
          customerPassport: '',
          customerIDCard: '',
          nationality: quota === 'Foreigner' ? 'Foreigner' : 'Thai',
          price: activeRoom?.Price || 0,
          currentPrice: activeRoom?.Price || 0,
          pdfData: quotationData,
          createdBy: saleUser?.name
        });
        setIsSaved(true);
        alert('Quotation submitted for approval.');
        onClose();
        return;
      }

      await saveQuotation(quotationData);
      setIsSaved(true);

      // Generate and download PDF
      setTimeout(async () => {
        try {
          const printElem = document.querySelector('.print-page') as HTMLElement;
          if (printElem) {
            const originalTransform = printElem.style.transform;
            printElem.style.transform = 'none';

            const canvas = await toCanvas(printElem, { 
              pixelRatio: 2,
              backgroundColor: '#ffffff'
            });
            
            printElem.style.transform = originalTransform;

            const imgData = canvas.toDataURL('image/jpeg', 0.95);
            const pdf = new jsPDF('p', 'mm', 'a4');
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
            
            // A4 page is 297mm height, if the content exceeds, it might need multi-page or fit-to-page.
            // But quotation fits beautifully in one A4 page, so we just scale it to fit.
            pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight);
            pdf.save(`Quotation_${currentQuotationNo}.pdf`);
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
  let specialPrice = 0;
  if (quota === 'Foreigner') specialPrice = activeRoom ? (activeRoom.PriceFQ || basePrice) : basePrice;
  else if (quota === 'Thai') specialPrice = activeRoom ? (activeRoom.PriceTQ || basePrice) : basePrice;
  else if (quota === 'Thai Company') specialPrice = activeRoom ? (activeRoom.PriceTC || basePrice) : basePrice;
  
  if (specialPrice === 0) specialPrice = basePrice;
  
  // Payment calculations based on Special Price
  const depositBaht = Math.max(100000, deposit);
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

  const getMasterPlanUrl = (projectName?: string) => {
    const p = String(projectName || '').toUpperCase().trim();
    if (p.includes('HARMONIA')) return '/HamoMain.jpg';
    if (p.includes('LOVEIT') || p.includes('LOVE IT') || !p) return '/loveall.jpg';
    if (p.includes('OLYMPUS') || p.includes('OPL')) return '/OPL.jpg';
    if (p.includes('TOWER') || p.includes('CGT')) return '/CGT.jpg';
    if (p.includes('PATTAYA') || p.includes('CGP')) return '/CGP.jpg';
    if (p.includes('CLOUD') || p.includes('TROPICANA') || p.includes('TC')) return '/TC.jpg';
    if (p.includes('LUMINA')) return '/LUMI.png';
    return '/loveall.jpg';
  };

  const getAmenityPhotoUrl = (projectName?: string, r?: Room | null) => {
    if (r) {
      const hardcoded = getHardcodedImages(r);
      if (hardcoded && hardcoded.length > 0) return hardcoded[0];
    }
    const p = String(projectName || r?.Project || '').toUpperCase().trim();
    if (p.includes('LOVEIT') || p.includes('LOVE IT') || !p) return '/Love it building.png';
    if (p.includes('HARMONIA')) return '/HAR.jpg';
    if (p.includes('OLYMPUS') || p.includes('OPL')) return '/OPL.jpg';
    if (p.includes('TOWER') || p.includes('CGT')) return '/CGT.jpg';
    if (p.includes('PATTAYA') || p.includes('CGP')) return '/CGP.jpg';
    if (p.includes('CLOUD') || p.includes('TROPICANA') || p.includes('TC')) return '/TC.jpg';
    if (p.includes('LUMINA')) return '/LUMI.png';
    return '/Love it building.png';
  };

  const displayImages: { title: string; src: string }[] = [];
  const activeProjStr = String(manualProject || activeRoom?.Project || '').toUpperCase().trim();

  if (includeFloorPlan) {
    if (activeProjStr.includes('HARMONIA')) {
      let harmoniaImg = '/Hamo3.jpg';
      const f = String(activeRoom?.Floor || manualFloor).trim();
      if (f === '1') harmoniaImg = '/Hamo1.jpg';
      else if (f === '2') harmoniaImg = '/Hamo2.jpg';
      displayImages.push({
        title: templateLang === 'TH' ? 'ผังชั้น (Floor Plan)' : 'Floor Plan',
        src: harmoniaImg
      });
    } else {
      if (floorPlanImage) {
        displayImages.push({
          title: templateLang === 'TH' ? 'ผังชั้น (Floor Plan)' : 'Floor Plan',
          src: floorPlanImage
        });
      }
      if (roomPlanImage) {
        displayImages.push({
          title: templateLang === 'TH' ? 'แปลนห้อง (Room Plan)' : 'Room Plan',
          src: roomPlanImage
        });
      }
    }
  }

  if (includeMasterPlan) {
    const masterSrc = getMasterPlanUrl(activeProjStr);
    if (masterSrc) {
      displayImages.push({
        title: templateLang === 'TH' ? 'แปลนโครงการ (Master Plan)' : 'Master Plan',
        src: masterSrc
      });
    }
  }

  if (includePhotos) {
    const photoSrc = getAmenityPhotoUrl(activeProjStr, activeRoom);
    if (photoSrc) {
      displayImages.push({
        title: templateLang === 'TH' ? 'รูปสิ่งอำนวยความสะดวก (Facility)' : 'Facility & Amenity',
        src: photoSrc
      });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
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
      {/* Editor Panel (Hidden when printing) */}
      <div className="print-hidden w-[400px] bg-white rounded-xl shadow-2xl flex flex-col h-full max-h-[90vh] mr-4 shrink-0 overflow-y-auto">
        <div className="p-4 border-b flex items-center justify-between sticky top-0 bg-white z-10">
          <h2 className="text-lg font-bold">Generate Quotation</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full"><X size={18} /></button>
        </div>
        <div className="p-4 space-y-4">
          <div className="border-b pb-4">
            <label className="block text-xs font-bold mb-1">Quota <span className="text-red-500">*</span></label>
            <select className="w-full border p-2 rounded bg-slate-50" value={quota} onChange={e => setQuota(e.target.value as any)}>
              {currentProjectName !== 'Project LUMINA' && <option value="Foreigner">Foreigner</option>}
              <option value="Thai">Thai</option>
              <option value="Thai Company">Thai Company</option>
            </select>
          </div>
          {!room && (
            <div className="grid grid-cols-2 gap-2 pb-4 border-b">
              <div className="col-span-2">
                <label className="block text-xs font-bold mb-1">Project Name <span className="text-red-500">*</span></label>
                <select className="w-full border p-2 rounded bg-white" value={manualProject} onChange={e => { 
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
                <select className="w-full border p-2 rounded bg-white" value={manualBuilding} onChange={e => {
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
                <select className="w-full border p-2 rounded bg-white" value={manualFloor} onChange={e => {
                  setManualFloor(e.target.value);
                  setManualRoom('');
                }}>
                  <option value="">All</option>
                  {availableFloorsInBuilding.map(f => (
                    <option key={f} value={f}>FL {f}</option>
                  ))}
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-xs font-bold mb-1">Room <span className="text-red-500">*</span></label>
                <select className="w-full border p-2 rounded bg-white" value={manualRoom} onChange={e => setManualRoom(e.target.value)}>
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
              <div>
                <label className="block text-xs font-bold mb-1">Selling Price</label>
                <input type="text" className="w-full border p-2 rounded bg-slate-50 text-slate-500" value={formatCurrency(specialPrice)} disabled />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Discount</label>
                <input type="text" className="w-full border p-2 rounded bg-slate-50 text-slate-500" value={formatCurrency(discount)} disabled />
              </div>
            </div>
          )}
          <div>
            <label className="block text-xs font-bold mb-1">Customer Name <span className="text-red-500">*</span></label>
            <input type="text" className="w-full border p-2 rounded" value={customerName} onChange={e => setCustomerName(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-bold mb-1">Tel No. <span className="text-red-500">*</span></label>
            <input type="tel" className="w-full border p-2 rounded" value={telNo} onChange={e => setTelNo(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-bold mb-1">Email <span className="text-red-500">*</span></label>
            <input type="email" className="w-full border p-2 rounded" value={email} onChange={e => setEmail(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-bold mb-1">Sales Person <span className="text-red-500">*</span></label>
            <input type="text" className="w-full border p-2 rounded" value={salesPerson} onChange={e => setSalesPerson(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t">
            <div>
              <label className="block text-xs font-bold mb-1">Deposit (฿) Min 100k</label>
              <input type="number" className="w-full border p-2 rounded text-xs font-semibold" value={deposit} onChange={e => setDeposit(Number(e.target.value))} min={100000} />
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
              <div className="flex bg-white rounded-lg border p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setTemplateLang('TH')}
                  className={`px-2 py-0.5 rounded ${templateLang === 'TH' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >TH</button>
                <button
                  type="button"
                  onClick={() => setTemplateLang('EN')}
                  className={`px-2 py-0.5 rounded ${templateLang === 'EN' ? 'bg-slate-900 text-white' : 'text-slate-600'}`}
                >EN</button>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={includeFloorPlan} onChange={e => setIncludeFloorPlan(e.target.checked)} className="rounded text-slate-900" />
                <span>แนบผังห้อง (Floor Plan)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={includeMasterPlan} onChange={e => setIncludeMasterPlan(e.target.checked)} className="rounded text-slate-900" />
                <span>แนบแปลนโครงการ (Master Plan)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={includePhotos} onChange={e => setIncludePhotos(e.target.checked)} className="rounded text-slate-900" />
                <span>แนบรูปห้อง / สิ่งอำนวยความสะดวก</span>
              </label>
              {!saleUser?.isAgency && (
              <label className="flex items-center gap-2 cursor-pointer font-medium">
                <input type="checkbox" checked={includePromotions} onChange={e => setIncludePromotions(e.target.checked)} className="rounded text-slate-900" />
                <span>แสดงโปรโมชันและของแถม</span>
              </label>
            )}
            </div>

            {!saleUser?.isAgency && includePromotions && (
              <div>
                <label className="block text-[10px] font-bold text-slate-500 mb-1">รายละเอียดโปรโมชัน</label>
                <input
                  type="text"
                  className="w-full border p-1.5 rounded text-xs bg-white"
                  value={promoDetails}
                  onChange={e => setPromoDetails(e.target.value)}
                  placeholder="เช่น แถมฟรีเฟอร์นิเจอร์ + ฟรีโอน"
                />
              </div>
            )}
          </div>

          {/* Quick Share Buttons */}
          <div className="mt-4 pt-3 border-t">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider mb-2 flex items-center gap-1">
              <Share2 size={12} /> Direct Share & Export
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const txt = encodeURIComponent(`Quotation No. ${quotationNo}\nUnit: ${activeRoom?.Room || manualRoom}\nProject: ${manualProject}\nCustomer: ${customerName}\nSpecial Price: ${formatCurrency(specialPrice)}`);
                  window.open(`https://line.me/R/msg/text/?${txt}`, '_blank');
                }}
                className="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold flex flex-col items-center justify-center gap-1 hover:bg-emerald-100 transition-colors"
              >
                <MessageCircle size={14} /> LINE
              </button>
              <button
                type="button"
                onClick={() => {
                  const txt = encodeURIComponent(`Quotation No. ${quotationNo}\nUnit: ${activeRoom?.Room || manualRoom}\nProject: ${manualProject}\nCustomer: ${customerName}\nSpecial Price: ${formatCurrency(specialPrice)}`);
                  window.open(`https://wa.me/?text=${txt}`, '_blank');
                }}
                className="p-2 rounded-lg bg-green-50 text-green-700 border border-green-200 text-[10px] font-bold flex flex-col items-center justify-center gap-1 hover:bg-green-100 transition-colors"
              >
                <Share2 size={14} /> WhatsApp
              </button>
              <button
                type="button"
                onClick={() => {
                  const subject = encodeURIComponent(`Quotation No. ${quotationNo} - ${manualProject}`);
                  const body = encodeURIComponent(`Dear ${customerName},\n\nPlease find details for Quotation No. ${quotationNo}.\nUnit: ${activeRoom?.Room || manualRoom}\nPrice: ${formatCurrency(specialPrice)}\n\nThank you.`);
                  window.location.href = `mailto:${email}?subject=${subject}&body=${body}`;
                }}
                className="p-2 rounded-lg bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold flex flex-col items-center justify-center gap-1 hover:bg-sky-100 transition-colors"
              >
                <Mail size={14} /> Email
              </button>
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
          </div>

        </div>
        <div className="p-4 border-t mt-auto sticky bottom-0 bg-white">
          <div className="flex gap-2">
            <button 
              onClick={handleSave}
              disabled={isSaving || !isFormValid}
              className={`flex-1 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                (isSaving || !isFormValid) ? 'bg-gray-400 cursor-not-allowed' : (isSaved ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-[#c9a84c] hover:bg-[#b0923e]')
              }`}
            >
              {saleUser?.isAgency ? (
                 <><Send size={18} /> {isSaving ? 'Submitting...' : (isSaved ? 'Submitted' : 'Submit for Approval')}</>
              ) : (
                 <><Save size={18} /> {isSaving ? 'Saving...' : (isSaved ? 'Saved' : 'Save')}</>
              )}
            </button>
            {!saleUser?.isAgency && (
                <button 
                onClick={handlePrintOnly}
                className={`flex-1 text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-colors ${
                    !isFormValid ? 'bg-gray-400 cursor-not-allowed' : 'bg-slate-800 hover:bg-slate-900'
                }`}
                disabled={!isFormValid}
                >
                <Printer size={18} /> Print PDF
                </button>
            )}
          </div>
          {!isFormValid && (
            <div className="mt-2 text-xs text-red-500 text-center">
              Please fill all required fields, including Room, Customer, Tel, Email, and Sales Person.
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
      <div className="flex-1 max-h-[90vh] overflow-y-auto bg-slate-200 p-4 rounded-xl print-container">
        {/* Actual A4 Page */}
        <div className="bg-white mx-auto shadow-sm print-page flex flex-col relative" style={{ width: '210mm', height: '297mm', padding: '8mm 12mm', transform: 'scale(0.9)', transformOrigin: 'top center', marginBottom: '-25mm', overflow: 'hidden' }}>
          
          {/* Header */}
          <div className="flex justify-between items-start mb-6">
            <div className="w-[200px]">
              {(() => {
                const p = String(manualProject || '').toUpperCase().trim();
                let logoSrc = null;
                if (p === 'PROJECT LOVEIT' || p === 'LOVEIT' || p === 'LOVE IT') logoSrc = '/LOVE.jpg';
                else if (p === 'PROJECT LUMINA' || p === 'LUMINA') logoSrc = '/LUMI.png';
                else if (p.includes('HARMONIA')) logoSrc = '/hamologo.jpg';
                else if (p.includes('PRATUMNAK')) logoSrc = '/CGP.jpg';
                else if (p.includes('CITY GARDEN PATTAYA') || p.includes('PATTAYA')) logoSrc = '/CGT.jpg';
                else if (p.includes('CITY GARDEN TOWER') || p.includes('TOWER')) logoSrc = '/CGT.jpg';
                else if (p.includes('OLYMPUS') || p.includes('OPL')) logoSrc = '/OPL.jpg';
                else if (p.includes('THE CLOUD') || p.includes('TC')) logoSrc = '/TC.jpg';
                else logoSrc = '/favicon.jpg'; // fallback to global logo

                if (logoSrc) {
                  return <img src={logoSrc} alt={manualProject} className="h-[50px] object-contain mb-1" />;
                }
                return <div className="text-xl font-display font-black text-[#c9a84c] mb-1">{manualProject || 'Quotation'}</div>;
              })()}
            </div>
            <div className="text-right">
              <h1 className="text-2xl font-black mb-1">{templateLang === 'TH' ? 'ใบเสนอราคา / QUOTATION' : 'QUOTATION'}</h1>
              <div id="quotation-no-display" className="text-[13px] font-bold mb-0.5">No. {quotationNo}</div>
              <div className="text-[11px] text-slate-500">{templateLang === 'TH' ? '(ราคาเสนอขายจริง / Actual Selling Price)' : '(Actual Selling Price)'}</div>
            </div>
          </div>

          <div className="flex flex-col gap-1 text-[13px] mb-3 w-full">
            <div className="flex justify-between items-start">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[140px]">{templateLang === 'TH' ? 'CUSTOMER / ชื่อลูกค้า :' : 'CUSTOMER NAME :'}</span>
                  <span>{customerName || '-'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[140px]">{templateLang === 'TH' ? 'TEL NO / เบอร์โทร :' : 'TEL NO :'}</span>
                  <span>{telNo || '-'}</span>
                </div>
                {email && (
                  <div className="flex items-center gap-2">
                    <span className="font-bold w-[140px]">{templateLang === 'TH' ? 'EMAIL / อีเมล :' : 'EMAIL :'}</span>
                    <span>{email}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="font-bold w-[140px]">{templateLang === 'TH' ? 'SALES PERSON / ผู้ขาย :' : 'SALES PERSON :'}</span>
                  <span>{salesPerson || '-'}</span>
                </div>
              </div>
              <div className="flex flex-col gap-1.5 items-end">
                <div className="flex items-center gap-2">
                  <span className="font-bold">{templateLang === 'TH' ? 'DATE / วันที่ :' : 'DATE :'}</span>
                  <span>{dateStr}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-bold">{templateLang === 'TH' ? 'QUOTA / โควต้า :' : 'QUOTA :'}</span>
                  <span>{quota}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex gap-4 mb-1">
            <div className="flex-1 text-[13px]">
              <div className="grid grid-cols-[150px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{templateLang === 'TH' ? 'Project / โครงการ:' : 'Project:'}</div>
                <div>{activeRoom?.Project || manualProject}</div>
              </div>
              <div className="grid grid-cols-[150px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{templateLang === 'TH' ? 'Unit / ยูนิต:' : 'Unit Number:'}</div>
                <div>
                  {activeRoom 
                    ? <>Building <b>{activeRoom.Building || '-'}</b>&nbsp;&nbsp;&nbsp;FL <b>{activeRoom.Floor || '-'}</b>&nbsp;&nbsp;&nbsp;Room <b>{String(activeRoom.Room || '').slice(-3)}</b></>
                    : manualRoom}
                </div>
              </div>
              <div className="grid grid-cols-[150px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{templateLang === 'TH' ? 'SQM / ขนาด ตร.ม.:' : 'SQM:'}</div>
                <div>{(parseFloat(activeRoom?.Size || '0') || 0).toFixed(2)}</div>
              </div>
              <div className="grid grid-cols-[150px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase">{templateLang === 'TH' ? 'Selling Price / ราคาขาย:' : 'Selling Price:'}</div>
                <div className="font-bold">{formatCurrency(specialPrice)}</div>
              </div>
              <div className="grid grid-cols-[150px_1fr] gap-1.5 mb-1">
                <div className="font-bold uppercase text-slate-500">{templateLang === 'TH' ? 'Special Price / ส่วนลด:' : 'Special Price:'}</div>
                <div className="font-bold text-slate-500">{formatCurrency(discount)}</div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-[1.2fr_1fr] gap-6 mt-1">
            {/* Payment Plan */}
            <div className="text-[11px]">
              <div className="font-bold mb-1.5 uppercase text-[12px]">{templateLang === 'TH' ? 'Payment Plan / แผนการชำระเงิน:' : 'Payment Plan:'}</div>
              <div className="grid grid-cols-[85px_50px_90px_30px_1fr] gap-x-2 gap-y-1 mb-2 items-center">
                <div className="uppercase">{templateLang === 'TH' ? 'Deposit / จอง:' : 'Deposit:'}</div>
                <div className="text-right">{(deposit / specialPrice * 100).toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(depositBaht)}</div>
                <div>Baht</div>
                <div>{templateLang === 'TH' ? 'วันจอง' : 'today'}</div>

                <div className="uppercase">{templateLang === 'TH' ? 'Contract / สัญญา:' : 'Contract:'}</div>
                <div className="text-right">{contractPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(contractBaht)}</div>
                <div>Baht</div>
                <div>{templateLang === 'TH' ? '14 วัน' : 'after 14 days'}</div>

                <div className="uppercase">{templateLang === 'TH' ? 'Install / ผ่อน:' : 'Install:'}</div>
                <div className="text-right">{installmentPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black">{formatCurrency(installmentBahtTotal)}</div>
                <div>Baht</div>
                <div>{templateLang === 'TH' ? '30 วัน' : 'after 30 days'}</div>

                <div className="col-start-3 text-center border-b border-black mt-0.5">{installmentsCount}</div>
                <div className="col-start-4 col-span-2 mt-0.5" style={{ whiteSpace: 'nowrap' }}>{templateLang === 'TH' ? 'จำนวนงวดผ่อน' : 'No. of Installments'}</div>

                {installmentsCount > 1 && (
                  <>
                    <div className="col-start-2 text-right">#1-{installmentsCount - 1}</div>
                    <div className="text-right border-b border-black">{formatCurrency(installmentPerMonth)}</div>
                    <div className="col-start-4 col-span-2">{templateLang === 'TH' ? 'งวดละ' : 'Amount each Inst.'}</div>
                  </>
                )}
                
                {installmentsCount > 0 && (
                  <>
                    <div className="col-start-2 text-right">#{installmentsCount}</div>
                    <div className="text-right border-b border-black">{formatCurrency(lastInstallment)}</div>
                    <div className="col-start-4 col-span-2">{templateLang === 'TH' ? 'งวดละ' : 'Amount each Inst.'}</div>
                  </>
                )}

                <div className="uppercase mt-0.5">{templateLang === 'TH' ? 'On Key / โอน:' : 'On Key:'}</div>
                <div className="text-right mt-0.5">{onKeyPct.toFixed(2)} %</div>
                <div className="text-right border-b border-black mt-0.5">{formatCurrency(onKeyBaht)}</div>
                <div className="mt-0.5"></div>
                <div className="mt-0.5"></div>

                <div className="uppercase font-bold mt-1">{templateLang === 'TH' ? 'Total / รวม:' : 'Total:'}</div>
                <div className="font-bold text-right col-start-3 mt-1">{formatCurrency(specialPrice)}</div>
              </div>
            </div>

            {/* Other Fees */}
            <div className="text-[11px]">
              <div className="font-bold mb-1.5 uppercase text-[12px]">{templateLang === 'TH' ? 'Other Fees / ค่าใช้จ่ายอื่นๆ:' : 'Other Fees:'}</div>
              <div className="grid grid-cols-[125px_90px_1fr] gap-x-2 gap-y-1 mb-2">
                <div>{templateLang === 'TH' ? 'ค่าธรรมเนียมโอน 1%' : 'Transfer fee 1%'}</div>
                <div className="text-right border-b border-black">{formatCurrency(transferFee)}</div>
                <div className="text-[9px]">{templateLang === 'TH' ? '(1% ราคาขาย - จ่ายวันโอน)' : '(1% from selling price - One Time)'}</div>

                <div>{templateLang === 'TH' ? 'ค่าติดตั้งมิเตอร์ไฟฟ้า' : 'Electric Meter fee'}</div>
                <div className="text-right border-b border-black">{formatCurrency(electricMeter)}</div>
                <div className="text-[9px]">(10,000 THB - One Time)</div>

                <div>{templateLang === 'TH' ? 'เงินกองทุนส่วนกลาง' : 'Sinking Fund'}</div>
                <div className="text-right border-b border-black">{formatCurrency(sinkingFund)}</div>
                <div className="text-[9px]">(600THB x SQM - one time)</div>

                <div>{templateLang === 'TH' ? 'ค่าส่วนกลาง 50 บ./ตร.ม.' : 'Common fee 50 B/sqm.'}</div>
                <div className="text-right border-b border-black">{formatCurrency(commonFee)}</div>
                <div className="text-[9px]">(50 THB x SQM x 12 - Yearly)</div>

                <div className="uppercase mt-1 font-bold">{templateLang === 'TH' ? 'Total Fees / รวม:' : 'Total Fees'}</div>
                <div className="text-right mt-1 font-bold">{formatCurrency(totalOtherFees)}</div>
                <div></div>

                <div className="uppercase font-bold col-span-3 bg-gray-200 px-2 mt-2 py-1.5 flex items-center justify-between">
                  <div>{templateLang === 'TH' ? 'Grand Total / ยอดรวมสุทธิ' : 'Grand Total'}</div>
                  <div className="text-right text-[13px]">{formatCurrency(grandTotal)}</div>
                </div>
              </div>
            </div>
          </div>

          {/* Promotions & Gifts Box */}
          {includePromotions && promoDetails && (
            <div className="mt-2 mb-1.5 p-2 border border-amber-300 bg-amber-50/90 rounded text-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-900 uppercase tracking-tight">
                <span>🎁</span>
                <span>{templateLang === 'TH' ? 'โปรโมชันพิเศษและของแถม (Promotions & Privileges) :' : 'SPECIAL PROMOTIONS & PRIVILEGES :'}</span>
              </div>
              <div className="text-[10.5px] font-semibold text-slate-700 mt-0.5 whitespace-pre-wrap pl-4">
                {promoDetails}
              </div>
            </div>
          )}

          {/* Attachment Images Section (Floor Plan, Room Plan, Master Plan, Facility Photo) */}
          {displayImages.length > 0 && (
            <div className={`mt-1.5 mb-1.5 w-full ${displayImages.length > 2 ? 'h-[125px]' : 'h-[155px]'}`}>
              <div className={`grid gap-2.5 w-full h-full ${
                displayImages.length === 1 ? 'grid-cols-1 max-w-[320px] mx-auto' :
                displayImages.length === 2 ? 'grid-cols-2' :
                displayImages.length === 3 ? 'grid-cols-3' :
                'grid-cols-4'
              }`}>
                {displayImages.map((img, idx) => (
                  <div 
                    key={idx} 
                    style={{ border: '1.5px solid #1e293b' }} 
                    className="p-1.5 flex flex-col items-center justify-center bg-white box-border h-full overflow-hidden rounded shadow-xs"
                  >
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
            </div>
          )}

          {/* Remarks */}
          <div className="mt-1 text-sm">
            <div className="flex gap-4">
              <div className="font-italic uppercase font-bold w-[140px]">{templateLang === 'TH' ? 'Remarks / หมายเหตุ:' : 'Remarks:'}</div>
              <div>
                <div className="font-bold uppercase text-[10px]">
                  {templateLang === 'TH'
                    ? `ใบเสนอราคานี้มีผลบังคับใช้ 2 วันเท่านั้น (VALID FOR 2 DAYS ONLY) : ${validUntilStr}`
                    : `THIS QUOTATION IS VALID FOR 2 DAYS ONLY : ${validUntilStr}`}
                </div>
                <div className="italic text-[10px] mt-0.5">
                  {templateLang === 'TH' ? 'ทั้งสองฝ่ายตกลงยอมรับเงื่อนไขและรายละเอียดข้างต้นนี้' : 'Hereby, both parties agree with these conditions.'}
                </div>
                <div className="italic text-[10px]">
                  {templateLang === 'TH' ? '*ขอสงวนสิทธิ์ในการจำหน่ายยูนิตนี้โดยไม่ต้องแจ้งให้ทราบล่วงหน้าหากยังไม่วางเงินจอง' : '*We have the right to sale this unit without prior notice if not put deposit.'}
                </div>
              </div>
            </div>
          </div>

          {/* Signatures */}
          <div className="mt-4 text-sm pb-0">
            <div className="pt-2 break-inside-avoid">
              <div className="font-bold mb-2 text-[13px]">{templateLang === 'TH' ? 'Offer By / เสนอโดย:' : 'Offer By:'}</div>
              <div className="grid grid-cols-2 gap-y-3 gap-x-12 px-8 pb-0">
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{templateLang === 'TH' ? 'Assistant Manager / ผช.ผู้จัดการ' : 'Assistant Manager'}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] truncate mb-1">
                    ( {customerName || '...................................................'} )
                  </div>
                  <div className="text-[12px] text-center font-bold">{templateLang === 'TH' ? 'Customer / ลูกค้า' : 'Customer name'}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{templateLang === 'TH' ? 'Manager / ผู้จัดการ' : 'Manager'}</div>
                </div>
                <div className="w-full flex flex-col items-center">
                  <div className="w-full text-center text-[11px] mb-1">(...................................................)</div>
                  <div className="text-[12px] text-center font-bold">{templateLang === 'TH' ? 'Sale Representative / เจ้าหน้าที่ฝ่ายขาย' : 'Sale Representative'}</div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
