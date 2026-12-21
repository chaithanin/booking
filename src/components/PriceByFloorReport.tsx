import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Loader2, Printer, X } from 'lucide-react';
import type { Room } from '../types';
import { buildPriceReport, type PriceReport } from '../lib/priceReport/model';
import { buildGenericPriceReport } from '../lib/priceReport/generic';
import { REPORT_PROJECTS, type ReportProjectId } from '../lib/priceReport/projects';
import { reportFileName, type ReportMeta } from '../lib/priceReport/meta';
import { floorPageHtml, printDocumentHtml } from '../lib/priceReport/pageHtml';
import { loadReportFonts, renderFloorPlan } from '../lib/priceReport/render';
import { logPricelistDownload, projectsLabel } from '../services/activity';
import { useT } from '../i18n';

type BuildingFilter = string; // 'ALL' หรือชื่อตึก

interface Props {
  /** ห้องของโครงการนี้ที่ผู้ใช้คนนี้มองเห็น */
  rooms: Room[];
  /** โครงการของรายงาน (ไม่ระบุ = LOVEIT) */
  project?: ReportProjectId;
  onClose: () => void;
  userName?: string;
}

const A3_WIDTH_PX = (420 / 25.4) * 96;

const saveBlob = (blob: Blob, name: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};

/** ผังพร้อมป้ายราคาของทุกชั้นในรายงาน เป็น data URL */
async function renderPlans(report: PriceReport, width: number, onProgress?: (n: number) => void) {
  const out: (string | null)[] = [];
  for (const f of report.floors) {
    const c = await renderFloorPlan(f, width);
    out.push(c ? c.toDataURL('image/jpeg', 0.85) : null);
    onProgress?.(out.length);
  }
  return out;
}

/**
 * รายงานราคารายชั้นของ LOVEIT / Lumina / Marina / Olympus / Harmonia — สร้างใหม่จากข้อมูลห้องทุกครั้งที่เปิด
 * ดูบนจอ แล้วพิมพ์ หรือดาวน์โหลดเป็น Word / PDF
 */
export const PriceByFloorReport: React.FC<Props> = ({ rooms, onClose, userName, project: projectId = 'loveit' }) => {
  const proj = REPORT_PROJECTS[projectId];
  const { t } = useT();
  const [building, setBuilding] = useState<BuildingFilter>('ALL');
  const [generatedAt, setGeneratedAt] = useState(() => new Date());
  const [plans, setPlans] = useState<(string | null)[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(0.5);
  const wrapRef = useRef<HTMLDivElement>(null);

  // จับข้อมูล ณ ตอนเปิด/กดรีเฟรช — ราคาไม่เปลี่ยนกลางคันระหว่างดูหรือดาวน์โหลด
  const snapshot = useMemo(() => rooms.slice(), [generatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const build = (buildings?: string[]) =>
    projectId === 'loveit' ? buildPriceReport(snapshot, buildings as Parameters<typeof buildPriceReport>[1]) : buildGenericPriceReport(snapshot, projectId, { buildings });
  const allBuildings = useMemo(() => build(), [snapshot, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const available = useMemo(() => Array.from(new Set(allBuildings.floors.map((f) => f.building))).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), [allBuildings]);
  const report = useMemo(() => build(building === 'ALL' ? undefined : [building]), [snapshot, building, projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  const meta: ReportMeta = useMemo(
    () => ({ generatedAt, project: proj, buildings: Array.from(new Set(report.floors.map((f) => f.building))).filter(Boolean), user: userName }),
    [generatedAt, report, userName, proj],
  );

  useEffect(() => {
    let cancelled = false;
    setPlans(null);
    setError(null);
    loadReportFonts()
      .then(() => renderPlans(report, 1400))
      .then((p) => !cancelled && setPlans(p))
      .catch((e) => !cancelled && setError(String(e?.message ?? e)));
    return () => {
      cancelled = true;
    };
  }, [report]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, (el.clientWidth - 16) / A3_WIDTH_PX)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pages = useMemo(
    () => (plans ? report.floors.map((f, i) => floorPageHtml(f, meta, plans[i], i + 1, report.floors.length)) : []),
    [plans, report, meta],
  );

  const project = projectsLabel(snapshot.map((r) => r.Project));
  const run = async (label: string, job: () => Promise<void>) => {
    if (busy) return;
    setBusy(label);
    setError(null);
    try {
      await job();
    } catch (e: unknown) {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const onWord = () =>
    run(t('Preparing Word file…'), async () => {
      const { buildPriceReportDocx } = await import('../lib/priceReport/exportDocx');
      saveBlob(await buildPriceReportDocx(report, meta), reportFileName(meta, 'docx'));
      logPricelistDownload(project, 'pdf');
    });

  const onPdf = () =>
    run(t('Preparing PDF…'), async () => {
      const { buildPriceReportPdf } = await import('../lib/priceReport/exportPdf');
      saveBlob(await buildPriceReportPdf(report, meta), reportFileName(meta, 'pdf'));
      logPricelistDownload(project, 'pdf');
    });

  const onPrint = () => {
    // เปิดหน้าต่างก่อน await เพื่อไม่ให้เบราว์เซอร์บล็อก popup
    const w = window.open('', '_blank');
    if (!w) {
      setError(t('Allow pop-ups for this site to print.'));
      return;
    }
    w.document.write(`<p style="font-family:sans-serif;padding:24px">${t('Preparing pages for printing…')}</p>`);
    void run(t('Preparing pages for printing…'), async () => {
      const hi = await renderPlans(report, 2400);
      const html = printDocumentHtml(
        report.floors.map((f, i) => floorPageHtml(f, meta, hi[i], i + 1, report.floors.length)),
        reportFileName(meta, 'pdf').replace(/\.pdf$/, ''),
      );
      w.document.open();
      w.document.write(html);
      w.document.close();
      const imgs = Array.from(w.document.images);
      await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
      await w.document.fonts?.ready;
      w.focus();
      w.print();
      logPricelistDownload(project, 'print');
    });
  };

  const btn = 'flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 transition-colors';

  return (
    <div className="fixed inset-0 z-[200] bg-slate-900/70 flex flex-col" role="dialog" aria-modal="true" aria-label={t(proj.kind === 'house' ? 'Price List' : 'Price by Floor')}>
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-2">
        <div className="mr-auto min-w-0">
          <div className="font-black text-slate-900 text-sm">{t(proj.kind === 'house' ? 'Price List' : 'Price by Floor')} · {proj.name}</div>
          <div className="text-[11px] text-slate-500">
            {t('Live data')} {generatedAt.toLocaleString('en-GB', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' })} · {report.available} {t('available')} · {report.sold} SOLD
          </div>
        </div>
        {available.length > 1 && (
        <div className="flex rounded-lg border border-slate-200 overflow-hidden flex-wrap" role="group" aria-label={t('Building')}>
          {(['ALL', ...available] as BuildingFilter[]).map((b) => (
            <button
              key={b}
              onClick={() => setBuilding(b)}
              className={`px-3 py-2 text-xs font-bold ${building === b ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
            >
              {b === 'ALL' ? t('All') : b}
            </button>
          ))}
        </div>
        )}
        <button className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} onClick={() => setGeneratedAt(new Date())} disabled={!!busy}>
          {t('Refresh')}
        </button>
        <button className={`${btn} bg-slate-100 text-slate-700 hover:bg-slate-200`} onClick={onPrint} disabled={!!busy || !plans}>
          <Printer size={14} /> {t('Print')}
        </button>
        <button className={`${btn} bg-[#2B579A] text-white hover:bg-[#1e4377]`} onClick={onWord} disabled={!!busy || !report.floors.length}>
          <FileText size={14} /> Word
        </button>
        <button className={`${btn} bg-[#c9a84c] text-white hover:bg-[#b39237]`} onClick={onPdf} disabled={!!busy || !report.floors.length}>
          <Download size={14} /> PDF
        </button>
        <button className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" onClick={onClose} aria-label={t('Close')}>
          <X size={18} />
        </button>
      </div>
      {(busy || error) && (
        <div className={`px-4 py-2 text-xs font-bold flex items-center gap-2 ${error ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`} role="status">
          {busy && <Loader2 size={14} className="animate-spin" />} {error ?? busy}
        </div>
      )}
      <div ref={wrapRef} className="flex-1 overflow-auto p-2 bg-slate-500/40">
        {!report.floors.length ? (
          <div className="text-white text-sm p-8 text-center">{t('No units to show.')}</div>
        ) : !plans ? (
          <div className="text-white text-sm p-8 flex items-center justify-center gap-2">
            <Loader2 size={16} className="animate-spin" /> {t('Building the report…')}
          </div>
        ) : (
          pages.map((html, i) => (
            <div key={`${report.floors[i].building}|${report.floors[i].floor}|${i}`} style={{ width: A3_WIDTH_PX * scale, height: (A3_WIDTH_PX * 297 * scale) / 420, margin: '0 auto 12px' }} className="shadow-lg">
              <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: A3_WIDTH_PX }} dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default PriceByFloorReport;
