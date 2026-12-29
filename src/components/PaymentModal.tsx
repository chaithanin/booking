import React, { useRef, useState } from 'react';
import { X, Copy, Check, Landmark, Upload, MessageCircle, Mail, Share2, ShieldCheck, QrCode } from 'lucide-react';
import { useT } from '../i18n';
import { formatCurrency } from '../lib/utils';
import { accountDigits, formatTransferText, paymentAccountsFor, paymentQrFor, paymentSlipEmailFor, type BankAccount } from '../lib/paymentAccounts';
import { channelUrl, sharePdfFile, type ShareChannel } from '../lib/quotationShare';

interface PaymentModalProps {
  project: string;
  unit?: string;
  quotationNo?: string;
  customerName?: string;
  /** ยอดที่ต้องชำระ (เช่น เงินจอง) — ไม่ส่งมาก็ไม่แสดงยอด */
  amount?: number;
  onClose: () => void;
}

const AccountCard: React.FC<{ a: BankAccount }> = ({ a }) => {
  const { bi, lang } = useT();
  const [copied, setCopied] = useState<'no' | 'all' | null>(null);
  const copy = (what: 'no' | 'all') => {
    const text = what === 'no' ? accountDigits(a) : formatTransferText(a, lang === 'th' ? 'th' : 'en');
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    }).catch(() => undefined);
  };
  const row = (label: string, value?: string) => value ? (
    <div className="grid grid-cols-[96px_1fr] gap-2 text-[12px]"><span className="text-slate-400 font-semibold">{label}</span><span className="text-slate-700 break-words">{value}</span></div>
  ) : null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3" data-testid={`pay-account-${a.id}`}>
      <div className="flex items-center gap-2 mb-1">
        <Landmark size={14} className="text-[#c9a84c]" />
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">{a.short}</span>
      </div>
      <div className="text-[13px] font-bold text-slate-900">{bi(a.accountNameTH, a.accountNameEN)}</div>
      <div className="text-[12px] text-slate-600 mb-2">{bi(a.bankTH, a.bankEN)}</div>
      <div className="flex items-center justify-between gap-2 rounded-lg bg-[#c9a84c]/10 border border-[#c9a84c]/30 px-3 py-2 mb-2">
        <div>
          <div className="text-[9px] font-black uppercase tracking-widest text-[#8a6d1d]">{bi('เลขที่บัญชี', 'Account no.')}</div>
          <div className="text-lg font-black tracking-wide text-slate-900 tabular-nums" data-testid="pay-account-no">{a.accountNo}</div>
        </div>
        <button type="button" onClick={() => copy('no')} className="shrink-0 rounded-lg bg-white border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 flex items-center gap-1 hover:bg-slate-50">
          {copied === 'no' ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />} {copied === 'no' ? bi('คัดลอกแล้ว', 'Copied') : bi('คัดลอก', 'Copy')}
        </button>
      </div>
      <div className="space-y-1">
        {row(bi('ประเภท', 'Type'), bi(a.typeTH ?? '', a.typeEN ?? ''))}
        {row(bi('สาขา', 'Branch'), bi(a.branchTH ?? '', a.branchEN ?? ''))}
        {row('Swift', a.swift)}
        {row(bi('ที่อยู่ธนาคาร', 'Bank address'), bi(a.addressTH, a.addressEN))}
        {row(bi('ที่อยู่บริษัท', 'Company address'), a.companyAddress)}
      </div>
      <button type="button" onClick={() => copy('all')} className="mt-2 w-full rounded-lg bg-slate-100 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-200 flex items-center justify-center gap-1">
        {copied === 'all' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />} {copied === 'all' ? bi('คัดลอกแล้ว', 'Copied') : bi('คัดลอกรายละเอียดทั้งหมด', 'Copy all details')}
      </button>
    </div>
  );
};

/**
 * ชำระเงิน (เงินจอง/ชำระตามใบเสนอราคา) — แสดงบัญชีธนาคารของโครงการ (และ QR ถ้ามี) และให้แนบส่งสำเนาสลิปการโอนให้ทีมงาน
 * ไม่เก็บสลิปไว้ในระบบ: เลือกไฟล์จากเครื่องแล้วส่งต่อทาง LINE / WhatsApp / Email ผ่านหน้าต่างแชร์ของเครื่อง
 */
export const PaymentModal: React.FC<PaymentModalProps> = ({ project, unit, quotationNo, customerName, amount, onClose }) => {
  const { bi } = useT();
  const accounts = paymentAccountsFor(project);
  const qr = paymentQrFor(project);
  const slipEmail = paymentSlipEmailFor(project);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [slip, setSlip] = useState<File | null>(null);
  const [sending, setSending] = useState<ShareChannel | null>(null);
  const [note, setNote] = useState('');

  const subject = `Pay slip${quotationNo ? ` - Quotation ${quotationNo}` : ''}${unit ? ` - Unit ${unit}` : ''} - ${project}`;
  const text = [
    `Pay slip (สลิปการโอนเงิน)`,
    `Project: ${project}`,
    unit ? `Unit: ${unit}` : '',
    quotationNo ? `Quotation: ${quotationNo}` : '',
    customerName ? `Customer: ${customerName}` : '',
    amount ? `Amount: ${formatCurrency(amount)}` : '',
  ].filter(Boolean).join('\n');

  const send = async (ch: ShareChannel) => {
    if (!slip || sending) return;
    setSending(ch);
    setNote('');
    try {
      // อีเมลรับสลิปของโครงการ: คัดลอกไว้ให้วางในช่อง "ถึง" เพราะหน้าต่างแชร์ของเครื่องตั้งผู้รับให้ไม่ได้
      if (ch === 'email' && slipEmail) navigator.clipboard?.writeText(slipEmail).catch(() => undefined);
      const r = await sharePdfFile(slip, { text: slipEmail && ch === 'email' ? `To: ${slipEmail}\n${text}` : text, subject });
      if (r === 'needs-tap') setNote(bi('กดปุ่มอีกครั้งเพื่อส่ง', 'Tap the button again to send.'));
      else if (r === 'unsupported') {
        navigator.clipboard?.writeText(text).catch(() => undefined);
        const url = channelUrl(ch, text, subject, ch === 'email' ? slipEmail ?? '' : '');
        if (ch === 'email') window.location.href = url; else window.open(url, '_blank');
        setNote(bi('เปิดแอปแล้ว (คัดลอกข้อความให้แล้ว) — แนบรูปสลิปในแอปนั้นเอง', 'App opened (message copied) — attach the pay slip image there.'));
      } else if (r === 'shared' && ch === 'email' && slipEmail) {
        setNote(bi(`ส่งถึง ${slipEmail} (คัดลอกอีเมลให้แล้ว วางในช่อง "ถึง")`, `Send it to ${slipEmail} (address copied — paste it in the "To" field).`));
      }
    } finally {
      setSending(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[10000] flex items-stretch sm:items-center justify-center bg-black/60 p-2 sm:p-4" data-testid="payment-modal" role="dialog" aria-modal="true">
      <div className="flex w-full max-w-lg flex-col rounded-2xl bg-slate-50 shadow-2xl max-h-full">
        <div className="flex items-center justify-between border-b bg-white px-4 py-3 rounded-t-2xl">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{bi('ชำระเงิน', 'Payment')}</h2>
            <p className="text-[11px] text-slate-500">{[project, unit && `Unit ${unit}`, quotationNo && `No. ${String(quotationNo).replace(/^No\.?\s*/i, '')}`].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-slate-100"><X size={18} /></button>
        </div>

        <div className="space-y-3 overflow-y-auto p-4">
          {amount ? (
            <div className="rounded-xl border border-[#c9a84c]/40 bg-[#c9a84c]/10 px-4 py-3 flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-widest text-[#8a6d1d]">{bi('เงินจอง', 'Reservation deposit')}</span>
              <span className="text-xl font-black text-slate-900 tabular-nums">{formatCurrency(amount)}</span>
            </div>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-white p-3 text-center" data-testid="pay-qr">
            {qr ? (
              <>
                <img src={qr} alt={`QR ${project}`} className="mx-auto h-56 w-56 object-contain" />
                <p className="mt-1 text-[11px] text-slate-500">{bi('สแกน QR เพื่อชำระเงิน', 'Scan the QR code to pay')}</p>
              </>
            ) : (
              <p className="flex items-center justify-center gap-2 text-[12px] text-slate-500"><QrCode size={16} /> {bi('โครงการนี้ยังไม่มี QR สำหรับชำระเงิน — กรุณาโอนเข้าบัญชีด้านล่าง', 'No payment QR for this project yet — please transfer to the account below.')}</p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-black uppercase tracking-widest text-slate-400">{bi('โอนเข้าบัญชี', 'Bank transfer')}</h3>
            {accounts.map((a) => <AccountCard key={a.id} a={a} />)}
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50 p-3" data-testid="pay-slip">
            <h3 className="text-[13px] font-bold text-sky-900">{bi('โอนแล้ว ต้องส่งสำเนาสลิปให้เรา', 'After you transfer, send us a copy of the pay slip')}</h3>
            <p className="mt-0.5 text-[12px] text-sky-900/80">{bi('ส่งสลิปพร้อมเลขที่ใบเสนอราคา/ห้อง เพื่อให้ทีมงานยืนยันการจอง', 'Send the slip with the quotation number and unit so our team can confirm the reservation.')}</p>
            {slipEmail && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2" data-testid="pay-slip-email">
                <div className="min-w-0">
                  <div className="text-[9px] font-black uppercase tracking-widest text-sky-700">{bi('ส่งสลิปทางอีเมลถึง', 'Email the pay slip to')}</div>
                  <div className="truncate text-[13px] font-bold text-slate-900">{slipEmail}</div>
                </div>
                <button type="button" onClick={() => navigator.clipboard?.writeText(slipEmail).then(() => { setNote(bi('คัดลอกอีเมลแล้ว', 'Email address copied.')); }).catch(() => undefined)} className="shrink-0 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1"><Copy size={13} /> {bi('คัดลอก', 'Copy')}</button>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" data-testid="pay-slip-input" onChange={(e) => { setSlip(e.target.files?.[0] ?? null); setNote(''); }} />
            <button type="button" onClick={() => fileRef.current?.click()} className="mt-2 w-full rounded-lg border border-sky-300 bg-white py-2.5 text-[12px] font-bold text-sky-800 flex items-center justify-center gap-2 hover:bg-sky-100">
              <Upload size={14} /> {slip ? slip.name : bi('เลือกรูปสลิป / ไฟล์ PDF', 'Choose pay slip image / PDF')}
            </button>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {([
                ['email', 'Email', <Mail size={14} key="i" />, 'bg-white text-sky-700 border-sky-300'],
                ['line', 'LINE', <MessageCircle size={14} key="i" />, 'bg-emerald-50 text-emerald-700 border-emerald-200'],
                ['whatsapp', 'WhatsApp', <Share2 size={14} key="i" />, 'bg-green-50 text-green-700 border-green-200'],
              ] as const).map(([ch, label, icon, cls]) => (
                <button key={ch} type="button" data-testid={`pay-send-${ch}`} disabled={!slip || !!sending} onClick={() => send(ch)}
                  className={`rounded-lg border py-2 text-[11px] font-bold flex flex-col items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed ${cls}`}>
                  {icon}{label}
                </button>
              ))}
            </div>
            {!slip && <p className="mt-1.5 text-[11px] text-sky-900/70">{bi('เลือกไฟล์สลิปก่อน แล้วเลือกช่องทางส่ง', 'Choose the slip file first, then pick how to send it.')}</p>}
            {note && <p className="mt-1.5 text-[11px] font-semibold text-sky-800" role="status" data-testid="pay-note">{note}</p>}
          </div>

          <p className="flex items-start gap-1.5 text-[10px] leading-snug text-slate-400"><ShieldCheck size={12} className="mt-0.5 shrink-0" />{bi('สลิปมีข้อมูลทางการเงินและข้อมูลส่วนบุคคล ส่งให้ทีมงานของเราเท่านั้น และไม่โพสต์ในที่สาธารณะ ระบบนี้ไม่จัดเก็บสลิป', 'A pay slip contains financial and personal data: send it only to our team and never post it publicly. This system does not store the slip.')}</p>
        </div>
      </div>
    </div>
  );
};
