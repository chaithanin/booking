import React, { useEffect, useState } from 'react';
import { QuotationRequest, Room, SaleUser } from '../types';
import { getPendingQuotations, updateQuotationStatus } from '../services/quotationApproval';
import { CheckCircle2, XCircle, Clock, Search, AlertTriangle } from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { MAX_DISCOUNT, clampDiscount, sameCustomerName } from '../lib/quotation';
import { useT } from '../i18n';
import { getQuotations } from '../services/api'; // to check duplicate customer

interface QuotationApprovalsProps {
  saleUser: SaleUser;
  rooms: Room[];
}

export const QuotationApprovals: React.FC<QuotationApprovalsProps> = ({ saleUser, rooms }) => {
  const { bi } = useT();
  const [requests, setRequests] = useState<QuotationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState<QuotationRequest | null>(null);

  const loadRequests = async () => {
    setLoading(true);
    try {
      const data = await getPendingQuotations();
      setRequests(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  return (
    <div className="w-full max-w-7xl mx-auto p-4 md:p-8 h-full flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-black font-display text-slate-800">Quotation Approvals</h2>
          <p className="text-slate-500">Manage pending quotations from Agencies</p>
        </div>
        <button onClick={loadRequests} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-sm font-bold transition-colors">
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-slate-200 flex-1 overflow-hidden flex flex-col">
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-500 uppercase tracking-wider">
                <th className="p-4 whitespace-nowrap">ID</th>
                <th className="p-4 whitespace-nowrap">Date</th>
                <th className="p-4 whitespace-nowrap">Project / Room</th>
                <th className="p-4 whitespace-nowrap">Agency</th>
                <th className="p-4 whitespace-nowrap">Customer</th>
                <th className="p-4 whitespace-nowrap">Status</th>
                <th className="p-4 whitespace-nowrap text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-400">Loading...</td></tr>
              ) : requests.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-slate-400 font-bold">No pending approvals</td></tr>
              ) : (
                requests.map(req => (
                  <tr key={req.id} className="hover:bg-slate-50 transition-colors">
                    <td className="p-4 font-mono text-xs">{req.id}</td>
                    <td className="p-4 text-sm">{new Date(req.createdAt).toLocaleString()}</td>
                    <td className="p-4 text-sm font-bold">{req.project} <span className="text-slate-400 font-normal">/ {req.room}</span></td>
                    <td className="p-4 text-sm">{req.agency}</td>
                    <td className="p-4 text-sm">{req.customerName}</td>
                    <td className="p-4 text-sm">
                      <span className="px-2 py-1 bg-amber-100 text-amber-700 text-[10px] font-black uppercase rounded">Pending</span>
                    </td>
                    <td className="p-4 text-right">
                      <button 
                        onClick={() => setSelectedRequest(req)}
                        className="px-3 py-1.5 bg-slate-800 text-white text-xs font-bold rounded hover:bg-slate-700 transition-colors"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedRequest && (
        <ApprovalDetailModal
          request={selectedRequest}
          rooms={rooms}
          saleUser={saleUser}
          onClose={() => setSelectedRequest(null)}
          onSuccess={() => {
            setSelectedRequest(null);
            loadRequests();
          }}
        />
      )}
    </div>
  );
};

// ==========================================
// Approval Detail Modal
// ==========================================

const ApprovalDetailModal: React.FC<{
  request: QuotationRequest;
  rooms: Room[];
  saleUser: SaleUser;
  onClose: () => void;
  onSuccess: () => void;
}> = ({ request, rooms, saleUser, onClose, onSuccess }) => {
  const { bi } = useT();
  
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  // ส่วนลดที่ขอ (BK-06) — ผู้อนุมัติปรับตัวเลขได้ ถ้าไม่ตรงกับที่ขอจะบันทึกเป็น adjusted
  const requested = request.requestedDiscount || 0;
  const [approvedValue, setApprovedValue] = useState(requested);
  const isAdjusted = requested > 0 && approvedValue !== requested;
  
  // Validations
  const room = rooms.find(r => r.Project === request.project && r.Room === request.room);
  
  const isAvailable = room?.Status === 'Available';
  const priceMatch = room?.Price === request.currentPrice;
  // Duplicate check would require fetching from all past quotes or reservations.
  const [isDuplicate, setIsDuplicate] = useState<boolean | null>(null);

  useEffect(() => {
    // Check duplicate logic (simulate fetching)
    getQuotations().then(data => {
        // ใบเสนอราคาไม่เก็บเบอร์/อีเมลลูกค้าแล้ว (ช่องเบอร์/อีเมลเป็นของเอเจนซี่) จึงดูซ้ำจาก ลูกค้าชื่อเดียวกัน + ห้องเดียวกัน
        const dup = data.some(q => !!q.ContactName && sameCustomerName(q.ContactName, request.customerName) && q.Unit === request.room && q.Project === request.project);
        setIsDuplicate(dup);
    }).catch(() => setIsDuplicate(false));
  }, [request]);

  const handleApprove = async () => {
    try {
      setIsProcessing(true);
      if (isAdjusted) {
        if (approvedValue <= 0) { alert('Approved discount must be greater than 0 (or reject the request).'); return; }
        await updateQuotationStatus(request.id, 'adjusted', saleUser.name, undefined, approvedValue);
      } else {
        await updateQuotationStatus(request.id, 'approved', saleUser.name);
      }
      
      // Ideally we should save it to the actual Quotation Database now that it's approved.
      // But PDF generation is done client-side, we can just mark it approved and the Agency can print.
      
      onSuccess();
    } catch(e) {
      console.error(e);
      alert("Failed to approve");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason) {
      alert("Please select or enter a reject reason.");
      return;
    }
    try {
      setIsProcessing(true);
      await updateQuotationStatus(request.id, 'rejected', saleUser.name, rejectReason);
      onSuccess();
    } catch(e) {
      console.error(e);
      alert("Failed to reject");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-4 md:p-6 border-b flex items-center justify-between bg-slate-50">
          <div>
            <h2 className="text-xl font-black text-slate-800">Review Quotation Request</h2>
            <p className="text-sm font-mono text-slate-500 mt-1">{request.id}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
            <XCircle size={24} className="text-slate-400" />
          </button>
        </div>

        <div className="p-4 md:p-6 overflow-y-auto flex-1 space-y-6">
            
            {/* Validations Panel */}
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                <h3 className="font-bold text-slate-800 mb-2 flex items-center gap-2">
                    <Search size={16} className="text-[#c9a84c]"/> System Checks
                </h3>
                
                <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Room Status ({room?.Status || 'Unknown'})</span>
                    {isAvailable ? 
                        <span className="flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle2 size={16}/> Available</span> : 
                        <span className="flex items-center gap-1 text-red-500 font-bold"><XCircle size={16}/> Not Available</span>
                    }
                </div>

                <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Price Match</span>
                    {priceMatch ? 
                        <span className="flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle2 size={16}/> Matches Current</span> : 
                        <span className="flex items-center gap-1 text-red-500 font-bold"><XCircle size={16}/> Price Changed</span>
                    }
                </div>

                <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-600">Customer Duplication</span>
                    {isDuplicate === null ? (
                        <span className="flex items-center gap-1 text-slate-500 font-bold"><Clock size={16}/> Checking...</span>
                    ) : isDuplicate ? (
                        <span className="flex items-center gap-1 text-amber-600 font-bold"><AlertTriangle size={16}/> Possible Duplicate</span>
                    ) : (
                        <span className="flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle2 size={16}/> No Duplicates</span>
                    )}
                </div>
            </div>

            {/* Request Details */}
            <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Project</label>
                    <div className="font-bold">{request.project}</div>
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Room</label>
                    <div className="font-bold">{request.room}</div>
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Customer</label>
                    <div className="font-bold">{request.customerName}</div>
                    {(request.agencyPhone || request.agencyEmail) && (
                      <div className="text-sm text-slate-500">{[request.agencyPhone, request.agencyEmail].filter(Boolean).join(' · ')}</div>
                    )}
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Agency</label>
                    <div className="font-bold">{request.agency}</div>
                    <div className="text-sm text-slate-500">Sales: {request.salesPerson}</div>
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Price</label>
                    <div className="font-bold text-[#c9a84c] text-lg">฿{request.price.toLocaleString()}</div>
                </div>
                {requested > 0 && (
                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">Requested Discount</label>
                    <div className="font-bold text-lg">{formatCurrency(requested)}</div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mt-2 mb-1">
                      {bi('ส่วนลดที่อนุมัติ (แก้ได้ = ปรับตัวเลข)', 'Approved discount (edit to adjust)')}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={MAX_DISCOUNT}
                      step={1000}
                      aria-label="Approved discount"
                      className="w-full border p-2 rounded"
                      value={approvedValue || ''}
                      onChange={e => setApprovedValue(clampDiscount(Number(e.target.value)))}
                    />
                  </div>
                )}
            </div>

            {/* Reject Form */}
            {showRejectForm && (
                <div className="bg-red-50 p-4 rounded-xl border border-red-100 animate-in slide-in-from-top-4">
                    <label className="block text-sm font-bold text-red-800 mb-2">Select Reject Reason</label>
                    <select 
                        value={rejectReason}
                        onChange={e => setRejectReason(e.target.value)}
                        className="w-full p-2 rounded-lg border border-red-200 mb-2 focus:ring-red-500 outline-none"
                    >
                        <option value="">-- Select Reason --</option>
                        <option value="ห้องไม่ว่าง (Room not available)">{bi("ห้องไม่ว่าง (Room not available)", "Room not available")}</option>
                        <option value="ลูกค้าซ้ำ (Duplicate customer)">{bi("ลูกค้าซ้ำ (Duplicate customer)", "Duplicate customer")}</option>
                        <option value="ข้อมูลลูกค้าไม่ครบ (Incomplete customer info)">{bi("ข้อมูลลูกค้าไม่ครบ (Incomplete customer info)", "Incomplete customer info")}</option>
                        <option value="Agency ไม่มีสิทธิ์ขาย (Agency not authorized)">{bi("Agency ไม่มีสิทธิ์ขาย (Agency not authorized)", "Agency not authorized")}</option>
                        <option value="ราคาไม่ตรงกับระบบ (Price mismatch)">{bi("ราคาไม่ตรงกับระบบ (Price mismatch)", "Price mismatch")}</option>
                        <option value="Quota ต่างชาติเต็ม (Foreign Quota full)">{bi("Quota ต่างชาติเต็ม (Foreign Quota full)", "Foreign Quota full")}</option>
                        <option value="ข้อมูลไม่ถูกต้อง (Incorrect data)">{bi("ข้อมูลไม่ถูกต้อง (Incorrect data)", "Incorrect data")}</option>
                        <option value="อื่นๆ (Other)">{bi("อื่นๆ (Other)", "Other")}</option>
                    </select>
                    {rejectReason === 'อื่นๆ (Other)' && (
                         <input 
                            type="text" 
                            placeholder="Specify reason..." 
                            className="w-full p-2 rounded-lg border border-red-200 focus:ring-red-500 outline-none"
                            onChange={e => setRejectReason(e.target.value)}
                        />
                    )}
                </div>
            )}
        </div>

        <div className="p-4 md:p-6 border-t bg-slate-50 flex gap-3">
            {!showRejectForm ? (
                <>
                    <button 
                        onClick={() => setShowRejectForm(true)}
                        className="flex-1 py-3 bg-red-100 text-red-700 font-bold rounded-lg hover:bg-red-200 transition-colors"
                    >
                        Reject
                    </button>
                    <button 
                        onClick={handleApprove}
                        disabled={isProcessing}
                        className="flex-1 py-3 bg-emerald-600 text-white font-bold rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
                    >
                        {isProcessing ? 'Processing...' : (isAdjusted ? 'Approve (Adjusted)' : 'Approve')}
                    </button>
                </>
            ) : (
                <>
                    <button 
                        onClick={() => setShowRejectForm(false)}
                        className="flex-1 py-3 bg-slate-200 text-slate-700 font-bold rounded-lg hover:bg-slate-300 transition-colors"
                    >
                        Cancel
                    </button>
                    <button 
                        onClick={handleReject}
                        disabled={isProcessing || !rejectReason}
                        className="flex-1 py-3 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
                    >
                        {isProcessing ? 'Processing...' : 'Confirm Reject'}
                    </button>
                </>
            )}
        </div>
      </div>
    </div>
  );
};
