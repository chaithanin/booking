import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx'; // ใช้เขียนไฟล์ออกเท่านั้น — การอ่านใช้ lib/spreadsheet
import { readRowsFromFile } from '../../lib/spreadsheet';
import { AlertTriangle, CheckCircle2, Copy, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { importRooms, previewImport, type ImportPreview, type ProjectDetail } from '../../services/projects';
import { btnDark, btnGhost, btnPrimary, useToast, Toast } from './ui';
import { describeImport, type ImportSummary } from '../../lib/importResult';
import { ImportResultBox } from '../ImportResultBox';

/**
 * Import Units — อ่าน Excel/CSV, ตรวจก่อน (valid / already in system / duplicate / invalid) แล้วนำเข้าเฉพาะแถวที่ผ่าน
 * คอลัมน์: Project, Building, Floor, Unit ID (หรือ Room), Room Type, SQM, Price, Quota, Status, Direction, View
 */
const TEMPLATE = ['Project', 'Building', 'Floor', 'Unit ID', 'Room Type', 'SQM', 'Price', 'Price TC', 'Price FQ', 'Price TQ', 'Quota', 'Status', 'Direction', 'View', 'Note'];

const normalizeKeys = (row: Record<string, unknown>) => {
  // ชื่อคอลัมน์ในสเปก Import Units → ชื่อที่ตัวนำเข้าเดิมรู้จัก
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const key = k.trim().toLowerCase();
    const mapped = key === 'unit id' || key === 'unit' || key === 'unitid' ? 'Room' : key === 'room type' || key === 'roomtype' ? 'Type' : key === 'sqm' || key === 'area' ? 'Size' : k;
    out[mapped] = v;
  }
  return out;
};

export const UnitsImportPanel: React.FC<{ project: ProjectDetail; canManage: boolean; onImported: () => void }> = ({ project, canManage, onImported }) => {
  const { toast, ok, err } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'upsert' | 'update'>('upsert');
  const [filter, setFilter] = useState<'all' | 'valid' | 'existing' | 'duplicate' | 'invalid'>('all');
  // ผลนำเข้าค้างไว้บนจอ — toast หายเร็วเกินกว่าจะทันเห็นว่าไม่มีอะไรถูกแก้เลย
  const [result, setResult] = useState<ImportSummary | null>(null);

  const readFile = async (file: File) => {
    setBusy(true);
    try {
      // อ่านด้วย lib/spreadsheet (exceljs) ไม่ใช่ XLSX.read — ดูเหตุผลในไฟล์นั้น
      const list = (await readRowsFromFile(file)).map(normalizeKeys);
      setRows(list);
      setFileName(file.name);
      setPreview(await previewImport(list, project.name));
    } catch (e) { err(e); } finally { setBusy(false); }
  };
  const runImport = async () => {
    if (!preview) return;
    const okLines = new Set(preview.rows.filter((r) => r.result === 'valid' || r.result === 'existing').map((r) => r.line));
    const toImport = rows.filter((_, i) => okLines.has(i + 1)).map((r) => ({ ...r, ...(String(r.Project ?? r.project ?? '').trim() ? {} : { Project: project.name }) }));
    setBusy(true);
    try {
      const r = await importRooms(toImport, mode);
      const summary = describeImport(r);
      setResult(summary);
      if (summary.severity === 'ok') ok(summary.headline);
      setRows([]); setPreview(null); setFileName('');
      onImported();
    } catch (e) { err(e); } finally { setBusy(false); }
  };
  const template = () => {
    const ws = XLSX.utils.json_to_sheet([{ Project: project.name, Building: project.buildings[0]?.name ?? 'A', Floor: '12', 'Unit ID': '1203', 'Room Type': '2 Bedroom', SQM: 45.5, Price: 5250000, 'Price TC': 5250000, 'Price FQ': 5450000, 'Price TQ': 5250000, Quota: 'FQ', Status: 'Available', Direction: 'North', View: 'Sea View', Note: '' }], { header: TEMPLATE });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Units');
    XLSX.writeFile(wb, `${project.code}-units-template.xlsx`);
  };
  const s = preview?.summary;
  const importable = s ? s.valid + s.existing : 0;
  const visible = preview ? preview.rows.filter((r) => filter === 'all' || r.result === filter) : [];
  const badge = (r: string) => ({ valid: 'bg-emerald-50 text-emerald-700', existing: 'bg-sky-50 text-sky-700', duplicate: 'bg-amber-50 text-amber-700', invalid: 'bg-rose-50 text-rose-700' }[r] ?? '');
  return (
    <div className="space-y-3">
      <Toast toast={toast} />
      {result && <ImportResultBox result={result} onDismiss={() => setResult(null)} />}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ''; }} />
        {canManage && <button onClick={() => fileInput.current?.click()} disabled={busy} className={btnPrimary}><Upload size={14} /> {busy ? 'Reading…' : 'Import Units (Excel / CSV)'}</button>}
        <button onClick={template} className={btnGhost}><Download size={14} /> Template</button>
        <span className="text-[11px] text-slate-500">Columns: Project · Building · Floor · Unit ID · Room Type · SQM · Price · Quota · Status · Direction · View. Missing Project defaults to <b>{project.name}</b>.</span>
      </div>
      {preview && s && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center gap-3">
            <FileSpreadsheet size={18} className="text-emerald-600" />
            <div className="font-display font-black text-slate-900">{fileName} <span className="text-slate-400 text-sm font-bold">· {s.total.toLocaleString()} units detected</span></div>
            <div className="flex flex-wrap gap-2 ml-auto text-[11px] font-black">
              <button onClick={() => setFilter(filter === 'valid' ? 'all' : 'valid')} className={cn('px-2 py-1 rounded-lg inline-flex items-center gap-1', badge('valid'), filter === 'valid' && 'ring-2 ring-emerald-400')}><CheckCircle2 size={12} /> {s.valid} Valid (new)</button>
              <button onClick={() => setFilter(filter === 'existing' ? 'all' : 'existing')} className={cn('px-2 py-1 rounded-lg inline-flex items-center gap-1', badge('existing'), filter === 'existing' && 'ring-2 ring-sky-400')}>↻ {s.existing} Existing (update)</button>
              <button onClick={() => setFilter(filter === 'duplicate' ? 'all' : 'duplicate')} className={cn('px-2 py-1 rounded-lg inline-flex items-center gap-1', badge('duplicate'), filter === 'duplicate' && 'ring-2 ring-amber-400')}><Copy size={12} /> {s.duplicate} Duplicate</button>
              <button onClick={() => setFilter(filter === 'invalid' ? 'all' : 'invalid')} className={cn('px-2 py-1 rounded-lg inline-flex items-center gap-1', badge('invalid'), filter === 'invalid' && 'ring-2 ring-rose-400')}><XCircle size={12} /> {s.invalid} Invalid</button>
            </div>
          </div>
          <div className="overflow-auto max-h-[50vh]">
            <table className="w-full text-[11px]">
              <thead className="sticky top-0 bg-slate-50 text-[9px] uppercase text-slate-500 font-black">
                <tr>{['#', 'Result', 'Project', 'Building', 'Floor', 'Unit ID', 'Type', 'SQM', 'Price', 'Quota', 'Status', 'Note'].map((h) => <th key={h} className="px-2 py-1.5 text-left whitespace-nowrap border-b border-slate-200">{h}</th>)}</tr>
              </thead>
              <tbody>
                {visible.slice(0, 500).map((r) => (
                  <tr key={r.line} className={cn('border-b border-slate-100', r.result === 'invalid' && 'bg-rose-50/40', r.result === 'duplicate' && 'bg-amber-50/40')}>
                    <td className="px-2 py-1 text-slate-400">{r.line}</td>
                    <td className="px-2 py-1"><span className={cn('px-1.5 py-0.5 rounded font-black uppercase text-[9px]', badge(r.result))}>{r.result}</span></td>
                    <td className="px-2 py-1 whitespace-nowrap">{r.project}</td><td className="px-2 py-1">{r.building}</td><td className="px-2 py-1">{r.floor}</td>
                    <td className="px-2 py-1 font-bold">{r.room || <span className="text-rose-500">—</span>}</td><td className="px-2 py-1">{r.type}</td><td className="px-2 py-1">{r.size}</td>
                    <td className="px-2 py-1 text-right">{r.price ? r.price.toLocaleString() : ''}</td><td className="px-2 py-1">{r.quota}</td><td className="px-2 py-1">{r.status}</td>
                    <td className="px-2 py-1 text-slate-500 max-w-[260px] truncate" title={r.note}>{r.note}</td>
                  </tr>
                ))}
                {!visible.length && <tr><td colSpan={12} className="px-2 py-4 text-center text-slate-400">No rows</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs font-bold"><input type="radio" checked={mode === 'upsert'} onChange={() => setMode('upsert')} /> Add new + update existing</label>
            <label className="flex items-center gap-2 text-xs font-bold"><input type="radio" checked={mode === 'update'} onChange={() => setMode('update')} /> Update existing only</label>
            {s.invalid > 0 && <span className="text-[11px] text-rose-600 inline-flex items-center gap-1"><AlertTriangle size={12} /> Invalid rows are skipped</span>}
            <div className="ml-auto flex gap-2">
              <button onClick={() => { setRows([]); setPreview(null); setFileName(''); }} className={btnGhost}>Cancel</button>
              <button onClick={runImport} disabled={busy || !importable || !canManage} className={btnDark}><Upload size={13} /> {busy ? 'Importing…' : `Import ${importable.toLocaleString()} Units`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
