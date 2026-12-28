import React from 'react';
import { BellRing, Check, FolderOpen, Send, X } from 'lucide-react';
import type { Room } from '../types';
import { requestSalesSupport } from '../services/salesSupport';
import { SALES_SUPPORT_LIMITS, SALES_SUPPORT_TOPICS, SALES_SUPPORT_TOPIC_LABEL, parseSalesSupportBody, type SalesSupportTopic } from '../lib/salesSupport';
import { projectMaterialsUrl } from '../lib/projectMaterials';
import { selectedQuotaCode } from '../lib/utils';
import { useT } from '../i18n';

/**
 * ปุ่มท้ายหน้ารายละเอียดห้อง (เฉพาะบัญชีเอเจนซี่):
 *  - Marketing Materials — ลิงก์โฟลเดอร์สื่อของโครงการนี้ (แสดงเมื่อมีลิงก์)
 *  - Request sales support — ลูกค้าอยากซื้อห้องนี้ / ขอส่วนลดเพิ่ม / อื่น ๆ → เซลส์ที่ดูแลและผู้จัดการได้รับงานทันที
 *    และถูกเตือนทุก 5 นาทีจนมีคนรับเรื่อง
 */
export const SalesSupportRequest: React.FC<{ room: Room }> = ({ room }) => {
  const { bi, lang } = useT();
  const [open, setOpen] = React.useState(false);
  const [topic, setTopic] = React.useState<SalesSupportTopic>('discount');
  const [customerName, setCustomerName] = React.useState('');
  const [discount, setDiscount] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [sent, setSent] = React.useState(false);

  // เปลี่ยนห้อง = ฟอร์มใหม่ (โมดัลค้างอยู่ตอนปิด จึงต้องล้างเอง)
  const unitKey = `${room.Project}|${room.Building}|${room.Room}`;
  React.useEffect(() => { setOpen(false); setSent(false); setError(''); setCustomerName(''); setDiscount(''); setMessage(''); setTopic('discount'); }, [unitKey]);

  const materials = projectMaterialsUrl(room.Project);
  const label = (tp: SalesSupportTopic) => (lang === 'th' ? SALES_SUPPORT_TOPIC_LABEL[tp].th : SALES_SUPPORT_TOPIC_LABEL[tp].en);

  const submit = async () => {
    const body = { project: String(room.Project ?? ''), room: String(room.Room ?? ''), topic, quota: selectedQuotaCode(room), requestedDiscount: topic === 'discount' ? discount : '', customerName, message };
    const parsed = parseSalesSupportBody(body);
    if ('error' in parsed) { setError(parsed.error); return; }
    setBusy(true); setError('');
    try { await requestSalesSupport(parsed.value); setSent(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not send the request'); }
    finally { setBusy(false); }
  };

  return (
    <div data-testid="sales-support" className="space-y-2">
      {materials && (
        <a data-testid="materials-link" href={materials} target="_blank" rel="noopener noreferrer"
          className="w-full py-2.5 bg-slate-900 text-[#c9a84c] border border-[#c9a84c]/40 rounded-xl font-display font-bold text-xs hover:bg-slate-800 transition-colors flex items-center justify-center gap-2">
          <FolderOpen size={15} /> {bi('สื่อการตลาดของโครงการ', 'Marketing Materials')}
        </a>
      )}
      {materials && (
        <p className="text-[10px] text-slate-400 text-center -mt-1">
          {bi('รูปโครงการ · Virtual Tour · แปลนชั้น · แปลนห้อง · แผนที่ · เว็บไซต์ และอื่น ๆ', 'Photos · Virtual tours · Floor plans · Unit plans · Map · Website & more')}
        </p>
      )}

      {sent ? (
        <div data-testid="sales-support-sent" role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 flex items-start gap-2">
          <Check size={16} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-black">{bi('ส่งคำขอแล้ว', 'Request sent')}</p>
            <p className="font-medium">{bi('เซลส์ที่ดูแลคุณและผู้จัดการได้รับแจ้งแล้ว และจะติดต่อกลับโดยเร็ว', 'Your seller and their manager have been notified and will get back to you shortly.')}</p>
          </div>
        </div>
      ) : !open ? (
        <button type="button" data-testid="sales-support-open" onClick={() => setOpen(true)}
          className="w-full py-3 bg-slate-900 text-[#c9a84c] rounded-xl font-display font-bold text-sm hover:bg-slate-800 transition-all shadow-md flex items-center justify-center gap-2 border border-[#c9a84c]/40">
          <BellRing size={17} /> {bi('ขอ Sales Support (ส่วนลด / ลูกค้าพร้อมซื้อ)', 'Request sales support')}
        </button>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
          <div className="flex items-center justify-between bg-slate-900 px-3 py-2">
            <span className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-[#c9a84c]"><BellRing size={12} />{bi('ขอ Sales Support', 'Request sales support')} · {room.Room}</span>
            <button type="button" onClick={() => setOpen(false)} aria-label={bi('ปิด', 'Close')} className="text-slate-300 hover:text-white"><X size={14} /></button>
          </div>
          <div className="p-3 space-y-3">
            <p className="text-[11px] text-slate-500">{bi('แจ้งเซลส์ที่ดูแลคุณและผู้จัดการทันที — เซลส์จะถูกเตือนทุก 5 นาทีจนมีคนรับเรื่อง', 'Your seller and their manager are told right away, and the seller is reminded every 5 minutes until someone takes it.')}</p>
            <div role="radiogroup" aria-label={bi('ต้องการอะไร', 'What do you need?')} className="flex flex-wrap gap-1.5">
              {SALES_SUPPORT_TOPICS.map((tp) => (
                <button key={tp} type="button" role="radio" aria-checked={topic === tp} onClick={() => setTopic(tp)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors ${topic === tp ? 'bg-[#c9a84c] text-slate-900 border-[#c9a84c]' : 'bg-white text-slate-600 border-slate-300 hover:border-[#c9a84c]'}`}>
                  {label(tp)}
                </button>
              ))}
            </div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400">{bi('ชื่อลูกค้า (ถ้ามี)', 'Customer name (optional)')}
              <input id="ss-customer" value={customerName} maxLength={SALES_SUPPORT_LIMITS.customerName} onChange={(e) => setCustomerName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-800" />
            </label>
            {topic === 'discount' && (
              <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400">{bi('ส่วนลดที่ต้องการ บาท (ถ้ามี)', 'Discount you need, THB (optional)')}
                <input id="ss-discount" inputMode="numeric" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d]/g, ''))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-800" />
              </label>
            )}
            <label className="block text-[10px] font-black uppercase tracking-widest text-slate-400">{topic === 'other' ? bi('รายละเอียด *', 'Details *') : bi('รายละเอียดเพิ่มเติม (ถ้ามี)', 'Details (optional)')}
              <textarea id="ss-message" rows={3} value={message} maxLength={SALES_SUPPORT_LIMITS.message} onChange={(e) => setMessage(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium normal-case tracking-normal text-slate-800" />
            </label>
            {error && <p role="alert" className="text-xs font-bold text-rose-600">{error}</p>}
            <button type="button" data-testid="sales-support-send" onClick={submit} disabled={busy}
              className="w-full py-2.5 bg-[#c9a84c] text-slate-900 rounded-xl font-display font-bold text-sm hover:bg-[#b0923e] disabled:opacity-60 transition-all flex items-center justify-center gap-2">
              <Send size={15} /> {busy ? bi('กำลังส่ง…', 'Sending…') : bi('ส่งคำขอ', 'Send request')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
