import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, ScrollText } from 'lucide-react';
import { cn } from '../lib/utils';
import { apiFetch, getToken } from '../lib/apiClient';
import { btnGhost, btnPrimary, inputCls, useToast, Toast } from './projects/ui';

/**
 * Audit Log — ดูย้อนหลังว่าใครเข้าสู่ระบบ ออกใบเสนอราคา ดาวน์โหลด และทำงานผู้ดูแลอะไรบ้าง (สิทธิ์ admin.audit)
 * อ่านอย่างเดียว: ไม่มีปุ่มแก้/ลบ ข้อมูลเก็บถาวรในตาราง AuditLog
 */
interface AuditRow {
  id: string; createdAt: string; action: string; actionLabel: string; outcome: string;
  userId: string; userName: string; isAdmin: boolean; isAgency: boolean; ip: string; userAgent: string;
  project: string; targetType: string; targetId: string; summary: string; meta: unknown;
}
interface AuditPage { total: number; page: number; limit: number; data: AuditRow[]; actions: Record<string, string> }

const GROUPS: { id: string; label: string }[] = [
  { id: '', label: 'ทุกเหตุการณ์' },
  { id: 'auth', label: 'เข้าสู่ระบบ / บัญชี' },
  { id: 'quotation', label: 'ใบเสนอราคา' },
  { id: 'download', label: 'ดาวน์โหลด / พิมพ์' },
  { id: 'room', label: 'ห้อง / สถานะ' },
  { id: 'user', label: 'ผู้ใช้' },
  { id: 'permission', label: 'สิทธิ์' },
  { id: 'integration', label: 'API key' },
  { id: 'audit', label: 'Audit log' },
];

const PAGE_SIZE = 50;
const today = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // วันตามเวลาไทย
const daysAgo = (n: number) => new Date(Date.now() + 7 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);

const outcomeCls: Record<string, string> = {
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  failure: 'bg-red-50 text-red-700 border-red-200',
  denied: 'bg-amber-50 text-amber-800 border-amber-200',
};
const outcomeLabel: Record<string, string> = { success: 'สำเร็จ', failure: 'ไม่สำเร็จ', denied: 'ถูกปฏิเสธ' };

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export const AuditLogViewer: React.FC = () => {
  const { toast, err } = useToast();
  const [group, setGroup] = useState('');
  const [outcome, setOutcome] = useState('');
  const [user, setUser] = useState('');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(daysAgo(7));
  const [to, setTo] = useState(today());
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (group) p.set('action', group);
    if (outcome) p.set('outcome', outcome);
    if (user.trim()) p.set('user', user.trim());
    if (q.trim()) p.set('q', q.trim());
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    return p;
  }, [group, outcome, user, q, from, to]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams(params);
      p.set('page', String(page));
      p.set('limit', String(PAGE_SIZE));
      setData(await apiFetch<AuditPage>(`/api/admin/audit?${p}`));
    } catch (e) { err(e); } finally { setLoading(false); }
  }, [params, page, err]);
  useEffect(() => { void load(); }, [load]);
  // เปลี่ยนตัวกรองแล้วกลับไปหน้าแรก
  useEffect(() => { setPage(1); }, [params]);

  const downloadCsv = async () => {
    try {
      const res = await fetch(`/api/admin/audit/export?${params}`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error(`ดาวน์โหลดไม่สำเร็จ (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = `audit-log-${today()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) { err(e); }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const label = 'text-[11px] font-bold text-slate-500 uppercase tracking-wide';

  return (
    <div className="h-full w-full overflow-auto p-4 md:p-6">
      <div className="max-w-7xl mx-auto flex flex-col gap-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <ScrollText size={20} className="text-[#c9a84c]" />
            <h1 className="font-display font-bold text-lg text-slate-900">Audit Log</h1>
            {data && <span className="text-xs text-slate-500">{data.total.toLocaleString()} รายการ</span>}
          </div>
          <div className="flex gap-2">
            <button type="button" className={btnGhost} onClick={() => void load()} disabled={loading}><RefreshCw size={14} className={cn(loading && 'animate-spin')} /> รีเฟรช</button>
            <button type="button" className={btnPrimary} onClick={() => void downloadCsv()}><Download size={14} /> ดาวน์โหลด CSV</button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-6 gap-3 bg-white border border-slate-200 rounded-xl p-3">
          <label className="flex flex-col gap-1" htmlFor="audit-from"><span className={label}>ตั้งแต่</span>
            <input id="audit-from" type="date" className={inputCls} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="flex flex-col gap-1" htmlFor="audit-to"><span className={label}>ถึง</span>
            <input id="audit-to" type="date" className={inputCls} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="flex flex-col gap-1" htmlFor="audit-group"><span className={label}>เหตุการณ์</span>
            <select id="audit-group" className={inputCls} value={group} onChange={(e) => setGroup(e.target.value)}>
              {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1" htmlFor="audit-outcome"><span className={label}>ผลลัพธ์</span>
            <select id="audit-outcome" className={inputCls} value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">ทั้งหมด</option><option value="success">สำเร็จ</option><option value="failure">ไม่สำเร็จ</option><option value="denied">ถูกปฏิเสธ</option>
            </select></label>
          <label className="flex flex-col gap-1" htmlFor="audit-user"><span className={label}>ผู้ใช้</span>
            <input id="audit-user" className={inputCls} placeholder="รหัสหรือชื่อ" value={user} onChange={(e) => setUser(e.target.value)} /></label>
          <label className="flex flex-col gap-1" htmlFor="audit-q"><span className={label}>ค้นหา</span>
            <input id="audit-q" className={inputCls} placeholder="เลขใบ / ห้อง / โครงการ / IP" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        <div className="flex gap-2 flex-wrap text-xs">
          {[['วันนี้', 0], ['7 วัน', 7], ['30 วัน', 30]].map(([l, n]) => (
            <button key={l as string} type="button" className={btnGhost} onClick={() => { setFrom(daysAgo(n as number)); setTo(today()); }}>{l}</button>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-500 text-left">
              <tr>
                <th className="px-3 py-2 font-bold whitespace-nowrap">เวลา</th>
                <th className="px-3 py-2 font-bold">เหตุการณ์</th>
                <th className="px-3 py-2 font-bold">ผู้ใช้</th>
                <th className="px-3 py-2 font-bold">รายละเอียด</th>
                <th className="px-3 py-2 font-bold">โครงการ</th>
                <th className="px-3 py-2 font-bold">IP</th>
              </tr>
            </thead>
            <tbody>
              {data?.data.map((r) => (
                <React.Fragment key={r.id}>
                  <tr className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setOpen(open === r.id ? null : r.id)}>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-slate-600">{fmtTime(r.createdAt)}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-800">{r.actionLabel}</span>
                        <span className={cn('px-1.5 py-0.5 rounded border text-[10px] font-bold', outcomeCls[r.outcome] ?? 'bg-slate-50 text-slate-600 border-slate-200')}>{outcomeLabel[r.outcome] ?? r.outcome}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {r.userId ? <><span className="font-bold text-slate-800">{r.userName || r.userId}</span> <span className="text-slate-400">{r.userId}{r.isAdmin ? ' · admin' : r.isAgency ? ' · agency' : ''}</span></> : <span className="text-slate-400">ไม่ระบุตัวตน</span>}
                    </td>
                    <td className="px-3 py-2 text-slate-700 min-w-[16rem]">{r.summary}</td>
                    <td className="px-3 py-2 text-slate-600">{r.project}</td>
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums text-slate-500">{r.ip}</td>
                  </tr>
                  {open === r.id && (
                    <tr className="bg-slate-50 border-t border-slate-100">
                      <td colSpan={6} className="px-3 py-2">
                        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-[11px]">
                          <dt className="text-slate-500">รหัสเหตุการณ์</dt><dd className="font-mono">{r.action}</dd>
                          <dt className="text-slate-500">เป้าหมาย</dt><dd className="font-mono break-all">{[r.targetType, r.targetId].filter(Boolean).join(' : ') || '-'}</dd>
                          <dt className="text-slate-500">อุปกรณ์</dt><dd className="break-all">{r.userAgent || '-'}</dd>
                          <dt className="text-slate-500">ข้อมูลเพิ่มเติม</dt><dd><pre className="whitespace-pre-wrap break-all font-mono">{r.meta ? JSON.stringify(r.meta, null, 2) : '-'}</pre></dd>
                        </dl>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {data && data.data.length === 0 && (
                <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-400">ไม่พบรายการตามเงื่อนไขที่เลือก</td></tr>
              )}
              {!data && <tr><td colSpan={6} className="px-3 py-10 text-center text-slate-400">กำลังโหลด…</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>หน้า {page} / {totalPages}</span>
          <div className="flex gap-2">
            <button type="button" className={btnGhost} disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>ก่อนหน้า</button>
            <button type="button" className={btnGhost} disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)}>ถัดไป</button>
          </div>
        </div>
      </div>
      <Toast toast={toast} />
    </div>
  );
};
