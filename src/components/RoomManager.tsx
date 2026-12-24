import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx'; // ใช้เขียนไฟล์ออกเท่านั้น — การอ่านใช้ lib/spreadsheet
import { readRowsFromFile } from '../lib/spreadsheet';
import {
  Download, Upload, Edit2, Trash2, X, Check, Search, RefreshCw, FileSpreadsheet, AlertTriangle,
  ChevronUp, ChevronDown, ChevronsUpDown, ChevronLeft, ChevronRight, History, Clock, Save, Merge, ImageOff, Scissors,
} from 'lucide-react';
import { Room } from '../types';
import { logDownload } from '../services/activity';
import { apiFetch, ApiError, SESSION_EXPIRED_MESSAGE } from '../lib/apiClient';
import { RoomTypeImagePicker } from './RoomTypeImagePicker';
import { getRoomPreview } from '../lib/roomImages';
import { cn, formatDisplayPrice } from '../lib/utils';
import { describeImport, type ImportSummary } from '../lib/importResult';
import { ImportResultBox } from './ImportResultBox';

/* ------------------------------------------------------------------ */
/* Types & constants                                                   */
/* ------------------------------------------------------------------ */

/** ห้องจาก /api/admin/rooms/list (มี id, version, UpdatedBy) */
export type AdminRoom = Room & { id: string; version: number; UpdatedBy?: string };

type Facets = {
  projects: { name: string; count: number }[];
  buildings: string[];
  floors: string[];
  types: string[];
  quotas: string[];
  statuses: { name: string; count: number }[];
};

type AuditRow = { id: string; field: string; oldValue: string; newValue: string; userId: string; userName: string; ip: string; createdAt: string };

export interface RoomManagerProps {
  currentUser: { id: string; name: string; isAdmin: boolean } | null;
  can: { edit: boolean; price: boolean; status: boolean; remove: boolean; importExport: boolean };
  /** เรียกเมื่อข้อมูลห้องเปลี่ยน เพื่อให้หน้าอื่น (matrix / floor plan) โหลดใหม่ */
  onRoomsChanged?: () => void;
}

const STATUSES = ['Available', 'Reserved', 'Pending', 'Waiting Payment', 'Booked'] as const;
const QUOTAS = ['', 'TC', 'TQ', 'FQ'] as const;
const PAGE_SIZES = [25, 50, 100, 200] as const;

const STATUS_BADGE: Record<string, string> = {
  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Reserved: 'bg-orange-50 text-orange-700 border-orange-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  'Waiting Payment': 'bg-orange-50 text-orange-700 border-orange-200',
  Booked: 'bg-rose-50 text-rose-700 border-rose-200',
};
const QUOTA_LABEL: Record<string, string> = { TC: 'Thai Company', TQ: 'Thai Quota', FQ: 'Foreign Quota' };

/** คอลัมน์ template — ชื่อเดียวกับ Google Sheet เดิม นำเข้ากลับได้ทันที */
const TEMPLATE_COLUMNS = [
  'Project', 'Building', 'Floor', 'Room', 'Status', 'Size', 'View',
  'Price TC', 'Price FQ', 'Price TQ', 'Type', 'Quota', 'Note',
  'Customer', 'Mobile', 'Sale', 'Agency', 'Payment', 'Booking ID', 'Direction', 'Image',
] as const;

type Column = { key: string; label: string; sort?: string; className?: string };
const COLUMNS: Column[] = [
  { key: 'room', label: 'Room', sort: 'room' },
  { key: 'project', label: 'Project', sort: 'project' },
  { key: 'building', label: 'Building', sort: 'building' },
  { key: 'floor', label: 'Floor', sort: 'floor' },
  { key: 'type', label: 'Room Type', sort: 'type' },
  { key: 'bed', label: 'Bed' },
  { key: 'size', label: 'Size', sort: 'size' },
  { key: 'priceTC', label: 'Price TC', sort: 'priceTC' },
  { key: 'priceFQ', label: 'Price FQ', sort: 'priceFQ' },
  { key: 'priceTQ', label: 'Price TQ', sort: 'priceTQ' },
  { key: 'quota', label: 'Quota', sort: 'quota' },
  { key: 'status', label: 'Status', sort: 'status' },
  { key: 'customer', label: 'Customer', sort: 'customer' },
  { key: 'updatedBy', label: 'Updated By', sort: 'updatedBy' },
  { key: 'lastUpdate', label: 'Last Updated', sort: 'lastUpdate' },
  { key: 'action', label: '' },
];

const bedroomsOf = (type: string | undefined) => {
  const t = String(type || '').toLowerCase();
  if (!t) return '';
  if (t.includes('studio')) return 'Studio';
  const m = t.match(/(\d+)\s*(bed|br|bd)/);
  return m ? m[1] : '';
};

const fmtDate = (iso: string | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const FIELD_LABEL: Record<string, string> = {
  project: 'Project', building: 'Building', floor: 'Floor', room: 'Room', type: 'Room Type', size: 'Size', view: 'View',
  priceTC: 'Price TC', priceFQ: 'Price FQ', priceTQ: 'Price TQ', quota: 'Quota', status: 'Status', note: 'Note',
  customer: 'Customer', mobile: 'Mobile', sale: 'Sale', agency: 'Agency', payment: 'Payment', bookingId: 'Booking ID',
  direction: 'Direction', imageUrl: 'Room Image',
};

const toRow = (r: Room): Record<string, string | number> => ({
  Project: r.Project || '', Building: r.Building || '', Floor: r.Floor || '', Room: r.Room || '', Status: r.Status || '',
  Size: r.Size || '', View: r.View || '',
  'Price TC': r.PriceTC ?? r.Price ?? 0, 'Price FQ': r.PriceFQ ?? r.Price ?? 0, 'Price TQ': r.PriceTQ ?? r.Price ?? 0,
  Type: r.Type || '', Quota: r.Quota || '', Note: r.Note || '', Customer: r.Customer || '', Mobile: r.Mobile || '',
  Sale: r.Sale || '', Agency: r.Agency || '', Payment: r.Payment || '', 'Booking ID': r.BookingID || '', Direction: r.Direction || '', Image: r.ImageUrl || '',
});

const downloadWorkbook = (rows: Record<string, unknown>[], fileName: string, format: 'xlsx' | 'csv') => {
  const ws = XLSX.utils.json_to_sheet(rows, { header: [...TEMPLATE_COLUMNS] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rooms');
  XLSX.writeFile(wb, `${fileName}.${format}`, { bookType: format });
  logDownload('export', { format, label: `${fileName}.${format} (${rows.length} rows)` });
};

const useDebounced = <T,>(value: T, ms: number) => {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
};

const INPUT_CLS = 'h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:border-[#c9a84c] focus:ring-2 focus:ring-[#c9a84c]/20';

const FieldInput: React.FC<{
  name: string; label: string; type?: 'text' | 'number' | 'select'; options?: readonly string[]; disabled?: boolean; span?: number;
  value: string; error?: string; onChange: (name: string, value: string) => void;
}> = ({ name, label, type: t = 'text', options, disabled, span, value, error, onChange }) => (
  <label className={cn('flex flex-col gap-1', span === 2 && 'sm:col-span-2', span === 3 && 'sm:col-span-3')}>
    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">{label}</span>
    {t === 'select' ? (
      <select name={name} value={value} disabled={disabled} onChange={(e) => onChange(name, e.target.value)} className={cn(INPUT_CLS, 'w-full', disabled && 'bg-slate-50 text-slate-400')}>
        {options!.map((o) => <option key={o} value={o}>{o || '—'}</option>)}
      </select>
    ) : (
      <input name={name} type="text" inputMode={t === 'number' ? 'decimal' : undefined} value={value} disabled={disabled}
        onChange={(e) => onChange(name, e.target.value)}
        className={cn(INPUT_CLS, 'w-full', disabled && 'bg-slate-50 text-slate-400', error && 'border-rose-400 ring-2 ring-rose-100')} />
    )}
    {error && <span className="text-[10px] font-bold text-rose-600">{error}</span>}
  </label>
);

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export const RoomManager: React.FC<RoomManagerProps> = ({ currentUser, can, onRoomsChanged }) => {
  // query state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState<number>(50);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 350);
  const [project, setProject] = useState('');
  const [building, setBuilding] = useState('');
  const [floor, setFloor] = useState('');
  const [type, setType] = useState('');
  const [quota, setQuota] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('room');
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');

  // data state
  const [rows, setRows] = useState<AdminRoom[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [facets, setFacets] = useState<Facets | null>(null);

  // ui state
  const [toast, setToast] = useState<{ kind: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<AdminRoom | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState<AdminRoom | null>(null);
  const [history, setHistory] = useState<AuditRow[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [inline, setInline] = useState<{ id: string; field: string; value: string } | null>(null);
  const [importPreview, setImportPreview] = useState<{ fileName: string; rows: Record<string, unknown>[] } | null>(null);
  const [importMode, setImportMode] = useState<'update' | 'upsert' | 'replace'>('update');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummary | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);

  const showToast = useCallback((kind: 'ok' | 'error' | 'warn', text: string) => {
    setToast({ kind, text });
    window.setTimeout(() => setToast((t) => (t && t.text === text ? null : t)), kind === 'ok' ? 3500 : 7000);
  }, []);

  /* ---------------- data loading ---------------- */
  const loadFacets = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (project) qs.set('project', project);
      if (building) qs.set('building', building);
      const res = await apiFetch<{ data: Facets }>(`/api/admin/rooms/facets?${qs}`);
      setFacets(res.data);
    } catch { /* facets are optional */ }
  }, [project, building]);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(limit), sort, order });
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      if (project) qs.set('project', project);
      if (building) qs.set('building', building);
      if (floor) qs.set('floor', floor);
      if (type) qs.set('type', type);
      if (quota) qs.set('quota', quota);
      if (status) qs.set('status', status);
      const res = await apiFetch<{ data: AdminRoom[]; total: number; pages: number }>(`/api/admin/rooms/list?${qs}`);
      if (id !== requestId.current) return; // stale response
      setRows(res.data || []);
      setTotal(res.total || 0);
      if (page > (res.pages || 1)) setPage(res.pages || 1);
    } catch (e) {
      if (id !== requestId.current) return;
      setError(e instanceof ApiError && e.status === 401 ? SESSION_EXPIRED_MESSAGE : e instanceof Error ? e.message : 'Unable to load rooms. Please try again.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [page, limit, sort, order, debouncedSearch, project, building, floor, type, quota, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadFacets(); }, [loadFacets]);
  useEffect(() => { setPage(1); }, [debouncedSearch, project, building, floor, type, quota, status, limit]);

  const patchRoom = useCallback((updated: AdminRoom) => {
    setRows((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
    if (drawer?.id === updated.id) setDrawer((d) => (d ? { ...d, ...updated } : d));
    onRoomsChanged?.();
  }, [drawer?.id, onRoomsChanged]);

  /* ---------------- saving ---------------- */
  const sendPatch = async (room: AdminRoom, changes: Record<string, string | number>): Promise<AdminRoom | null> => {
    try {
      const res = await apiFetch<{ data: AdminRoom; changed: string[] }>(`/api/admin/rooms/${encodeURIComponent(room.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ version: room.version, ...changes }),
      });
      patchRoom(res.data);
      showToast('ok', `Room ${res.data.Room} updated successfully.`);
      return res.data;
    } catch (e) {
      const err = e as Error & { status?: number; data?: { room?: AdminRoom; error?: string } };
      const msg = err.message || 'Unable to update room information. Please try again.';
      if (/updated by another user/i.test(msg) || err.status === 409) {
        const latest = err.data?.room ?? (await apiFetch<{ data: AdminRoom }>(`/api/admin/rooms/${encodeURIComponent(room.id)}`).then((r) => r.data).catch(() => null));
        if (latest) { patchRoom(latest); setConflict(latest); }
        showToast('warn', 'This room has been updated by another user. Please review the latest information before saving.');
      } else {
        showToast('error', msg.startsWith('Validation') ? msg : `Unable to update room information. ${msg}`);
      }
      return null;
    }
  };

  /* ---------------- drawer ---------------- */
  const openDrawer = (r: AdminRoom) => {
    setSelectedId(r.id);
    setDrawer(r);
    setConflict(null);
    setHistory(null);
    setHistoryOpen(false);
    setFormErrors({});
    setForm({
      Project: r.Project || '', Building: r.Building || '', Room: r.Room || '', Floor: r.Floor || '', Type: r.Type || '',
      Size: r.Size || '', View: r.View || '',
      PriceTC: String(r.PriceTC ?? ''), PriceFQ: String(r.PriceFQ ?? ''), PriceTQ: String(r.PriceTQ ?? ''),
      Quota: r.Quota || '', Status: r.Status || 'Available', Note: r.Note || '',
      Customer: r.Customer || '', Mobile: r.Mobile || '', Sale: r.Sale || '', Agency: r.Agency || '', Payment: r.Payment || '', BookingID: r.BookingID || '',
      Direction: r.Direction || '', ImageUrl: r.ImageUrl || '',
    });
  };
  const closeDrawer = () => { if (!saving) { setDrawer(null); setConflict(null); } };

  const validate = (f: Record<string, string>) => {
    const errs: Record<string, string> = {};
    if (!f.Room.trim()) errs.Room = 'Room number cannot be empty';
    if (!f.Project.trim()) errs.Project = 'Project cannot be empty';
    for (const k of ['PriceTC', 'PriceFQ', 'PriceTQ']) {
      if (f[k].trim() !== '' && !/^\d+(\.\d+)?$/.test(f[k].trim().replace(/,/g, ''))) errs[k] = 'Price must be numeric';
    }
    if (f.Size.trim() !== '' && !/^\d+(\.\d+)?$/.test(f.Size.trim())) errs.Size = 'Size must be numeric';
    // เซิร์ฟเวอร์จำกัด ImageUrl ที่ 2000 ตัวอักษร — เตือนที่นี่ ไม่ให้กดบันทึกแล้วเจอ error กว้าง ๆ
    if ((f.ImageUrl ?? '').length > 2000) errs.ImageUrl = 'URL is longer than 2000 characters';
    if (!(STATUSES as readonly string[]).includes(f.Status)) errs.Status = 'Invalid status';
    if (!(QUOTAS as readonly string[]).includes(f.Quota)) errs.Quota = 'Invalid quota';
    return errs;
  };

  const drawerChanges = (): Record<string, string | number> => {
    if (!drawer) return {};
    const cur: Record<string, string> = {
      Project: drawer.Project || '', Building: drawer.Building || '', Room: drawer.Room || '', Floor: drawer.Floor || '', Type: drawer.Type || '',
      Size: drawer.Size || '', View: drawer.View || '', PriceTC: String(drawer.PriceTC ?? ''), PriceFQ: String(drawer.PriceFQ ?? ''), PriceTQ: String(drawer.PriceTQ ?? ''),
      Quota: drawer.Quota || '', Status: drawer.Status || 'Available', Note: drawer.Note || '', Customer: drawer.Customer || '', Mobile: drawer.Mobile || '',
      Sale: drawer.Sale || '', Agency: drawer.Agency || '', Payment: drawer.Payment || '', BookingID: drawer.BookingID || '',
      Direction: drawer.Direction || '', ImageUrl: drawer.ImageUrl || '',
    };
    const out: Record<string, string | number> = {};
    for (const k of Object.keys(form)) {
      if (form[k] !== cur[k]) out[k] = ['PriceTC', 'PriceFQ', 'PriceTQ', 'Size'].includes(k) ? Number(form[k].replace(/,/g, '')) : form[k];
    }
    return out;
  };

  const saveDrawer = async () => {
    if (!drawer) return;
    const errs = validate(form);
    setFormErrors(errs);
    if (Object.keys(errs).length) { showToast('error', 'Please fix the highlighted fields.'); return; }
    const changes = drawerChanges();
    if (Object.keys(changes).length === 0) { showToast('ok', 'No changes to save.'); setDrawer(null); return; }
    setSaving(true);
    const saved = await sendPatch(drawer, changes);
    setSaving(false);
    if (saved) setDrawer(null);
  };

  const loadHistory = async (r: AdminRoom) => {
    setHistoryOpen(true);
    setHistory(null);
    try {
      const res = await apiFetch<{ data: AuditRow[] }>(`/api/admin/rooms/${encodeURIComponent(r.id)}/history`);
      setHistory(res.data || []);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Unable to load history');
      setHistory([]);
    }
  };

  const deleteRoom = async (r: AdminRoom) => {
    if (!window.confirm(`Delete room ${r.Room} (${r.Project})? This cannot be undone.`)) return;
    try {
      await apiFetch(`/api/admin/rooms/${encodeURIComponent(r.id)}`, { method: 'DELETE' });
      setRows((prev) => prev.filter((x) => x.id !== r.id));
      setTotal((t) => Math.max(0, t - 1));
      if (drawer?.id === r.id) setDrawer(null);
      showToast('ok', `Room ${r.Room} deleted.`);
      onRoomsChanged?.();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Unable to delete room.');
    }
  };

  /* ---------------- inline editing ---------------- */
  const canInline = (field: string) =>
    field === 'status' ? can.status : field === 'quota' ? can.status : ['priceTC', 'priceFQ', 'priceTQ'].includes(field) ? can.price : can.edit;

  const commitInline = async (r: AdminRoom, field: string, value: string) => {
    setInline(null);
    const map: Record<string, string> = { status: 'Status', quota: 'Quota', priceTC: 'PriceTC', priceFQ: 'PriceFQ', priceTQ: 'PriceTQ', type: 'Type', building: 'Building' };
    const key = map[field];
    const current = field === 'status' ? r.Status : field === 'quota' ? r.Quota || '' : field === 'type' ? r.Type || '' : field === 'building' ? r.Building || '' : String((r as any)[key] ?? '');
    if (value === current) return;
    if (['priceTC', 'priceFQ', 'priceTQ'].includes(field) && !/^\d+(\.\d+)?$/.test(value.replace(/,/g, '').trim())) { showToast('error', 'Price must be numeric'); return; }
    await sendPatch(r, { [key]: ['priceTC', 'priceFQ', 'priceTQ'].includes(field) ? Number(value.replace(/,/g, '')) : value });
  };

  /* ---------------- import / export ---------------- */
  const exportRooms = async (format: 'xlsx' | 'csv') => {
    try {
      const qs = new URLSearchParams({ page: '1', limit: '500', sort, order });
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      if (project) qs.set('project', project);
      if (building) qs.set('building', building);
      if (floor) qs.set('floor', floor);
      if (type) qs.set('type', type);
      if (quota) qs.set('quota', quota);
      if (status) qs.set('status', status);
      const all: AdminRoom[] = [];
      for (let p = 1; p <= 40; p++) {
        qs.set('page', String(p));
        const res = await apiFetch<{ data: AdminRoom[]; pages: number }>(`/api/admin/rooms/list?${qs}`);
        all.push(...res.data);
        if (p >= (res.pages || 1)) break;
      }
      const stamp = new Date().toISOString().slice(0, 10);
      const scope = project ? project.replace(/[^A-Za-z0-9]+/g, '-') : 'all-projects';
      downloadWorkbook(all.map(toRow), `rooms-${scope}-${stamp}`, format);
      showToast('ok', `Exported ${all.length.toLocaleString()} rooms.`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Export failed');
    }
  };

  const [exportingMissing, setExportingMissing] = useState(false);
  /** รายงานห้องที่ยังไม่มีรูปห้องจริง (ตามโครงการที่กรองอยู่) → ดาวน์โหลด Excel */
  const exportMissingImages = async () => {
    setExportingMissing(true);
    try {
      const qs = new URLSearchParams({ scope: 'photo' });
      if (project) qs.set('project', project);
      const res = await apiFetch<{ count: number; total: number; summary: Record<string, { total: number; noPhoto: number; noImage: number }>; data: Record<string, unknown>[] }>(`/api/admin/rooms/missing-images?${qs}`);
      if (!res.data.length) { showToast('ok', 'Every room already has a photo.'); return; }
      const stamp = new Date().toISOString().slice(0, 10);
      const scope = project ? project.replace(/[^A-Za-z0-9]+/g, '-') : 'all-projects';
      const summaryRows = Object.entries(res.summary).map(([Project, v]) => ({ Project, 'Total rooms': v.total, 'No photo': v.noPhoto, 'No image at all': v.noImage }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(res.data), 'No photo');
      const placeholder = res.data.filter((r) => Number(r.Plans) === 0); // ไม่มีแม้แต่แปลน → หน้าเว็บแสดง /soon.jpg
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(placeholder.length ? placeholder : [{ Project: '', Building: '', Floor: '', Room: '' }]), 'soon.jpg');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');
      XLSX.writeFile(wb, `rooms-without-photos-${scope}-${stamp}.xlsx`, { bookType: 'xlsx' });
      logDownload('export', { format: 'xlsx', project: project || undefined, label: `rooms-without-photos-${scope}` });
      showToast('ok', `${res.count.toLocaleString()} of ${res.total.toLocaleString()} rooms have no photo (${placeholder.length.toLocaleString()} show soon.jpg).`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Report failed');
    } finally {
      setExportingMissing(false);
    }
  };

  const [renumbering, setRenumbering] = useState(false);
  /** ย่อรหัสห้องของโครงการที่เลือก (APOLLO323 → A323) — ดูรายการก่อน แล้วค่อยยืนยัน */
  const shortenUnitCodes = async () => {
    if (!project) return;
    setRenumbering(true);
    try {
      type Plan = { rename: number; unchanged: number; conflicts: number; prefixes: Record<string, string>; renames: { from: string; to: string }[]; conflictList?: { from: string; to: string; reason: string }[] };
      const plan = await apiFetch<Plan>('/api/admin/rooms/renumber', { method: 'POST', body: JSON.stringify({ project }) });
      if (plan.conflicts > 0) {
        const sample = (plan.conflictList ?? []).slice(0, 5).map((c) => `${c.from} → ${c.to} (${c.reason})`).join('\n');
        showToast('error', `Cannot shorten: ${plan.conflicts} unit codes would collide.\n${sample}`);
        return;
      }
      if (plan.rename === 0) { showToast('ok', 'Unit codes are already as short as they can be.'); return; }
      const map = Object.entries(plan.prefixes).map(([b, p]) => `${b} → ${p}`).join(', ');
      const sample = plan.renames.slice(0, 6).map((r) => `${r.from} → ${r.to}`).join('\n');
      if (!window.confirm(`Shorten ${plan.rename} unit codes in ${project}?\n\nBuilding prefixes: ${map}\n\n${sample}${plan.rename > 6 ? `\n…and ${plan.rename - 6} more` : ''}\n\nOld codes are kept in each room's history.`)) return;
      const res = await apiFetch<{ renamed: number }>('/api/admin/rooms/renumber', { method: 'POST', body: JSON.stringify({ project, dryRun: false, confirm: project }) });
      showToast('ok', `Shortened ${res.renamed} unit codes in ${project}.`);
      await Promise.all([load(), loadFacets()]);
      onRoomsChanged?.();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Renumber failed');
    } finally {
      setRenumbering(false);
    }
  };

  const [merging, setMerging] = useState(false);
  /** รวมโครงการที่ชื่อต่างกันแค่ตัวพิมพ์ใหญ่/เล็ก (เช่น MARINA… กับ Marina…) ให้เป็นโครงการเดียว */
  const mergeProjects = async () => {
    if (!confirm('Merge projects whose names differ only by capitalisation (e.g. "MARINA GOLDEN BAY VICTORIA" and "Marina Golden Bay Victoria")?\nDuplicate rooms keep the most recently updated row and fill in missing prices/types from the other.')) return;
    setMerging(true);
    try {
      const res = await apiFetch<{ renamed: number; merged: number; projects: { project: string; rooms: number }[] }>('/api/admin/rooms/normalize-projects', { method: 'POST' });
      showToast('ok', `Projects merged: ${res.renamed} rooms renamed, ${res.merged} duplicate rooms merged — now ${res.projects.length} project(s)`);
      load();
      loadFacets();
      onRoomsChanged?.();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Merge failed');
    } finally {
      setMerging(false);
    }
  };

  /** ลบห้องทั้งหมดของโครงการที่เลือกในตัวกรอง (ต้องพิมพ์ชื่อโครงการยืนยัน) — ใช้ก่อนอัปโหลดข้อมูลโครงการใหม่ทั้งชุด */
  const deleteProject = async () => {
    if (!project) return;
    const count = facets?.projects.find((p) => p.name === project)?.count ?? 0;
    const typed = prompt(`This deletes ALL ${count} rooms of "${project}" (and their booking history). Type the project name to confirm:`);
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== project.trim().toUpperCase()) { showToast('warn', 'Project name did not match — nothing deleted'); return; }
    try {
      const res = await apiFetch<{ deleted: number; projects: string[] }>(`/api/admin/rooms/project/${encodeURIComponent(project)}`, { method: 'DELETE', body: JSON.stringify({ confirm: typed }) });
      showToast('ok', `Deleted ${res.deleted} rooms of ${res.projects.join(' / ')}`);
      setProject('');
      load();
      loadFacets();
      onRoomsChanged?.();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Delete failed');
    }
  };

  const exportTemplate = () => {
    downloadWorkbook([{
      Project: 'MARINA GOLDEN BAY VICTORIA', Building: 'MGB', Floor: '9', Room: '927', Status: 'Available', Size: '35', View: 'Sea View',
      'Price TC': 3000000, 'Price FQ': 3300000, 'Price TQ': 3100000, Type: '1 Bedroom', Quota: 'TC', Note: '', Customer: '', Mobile: '', Sale: '', Agency: '', Payment: '', 'Booking ID': '',
    }], 'rooms-template', 'xlsx');
  };

  const readFile = async (file: File) => {
    try {
      // อ่านด้วย lib/spreadsheet (exceljs) ไม่ใช่ XLSX.read — ดูเหตุผลในไฟล์นั้น
      let list = await readRowsFromFile(file);
      list = list.filter((r) => String(r.Room ?? r.room ?? r.Unit ?? '').trim() !== '');
      if (list.length === 0) { showToast('error', 'No room rows found in file (a "Room" column is required).'); return; }
      setImportPreview({ fileName: file.name, rows: list });
    } catch (e) {
      showToast('error', `Unable to read file: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const runImport = async () => {
    if (!importPreview) return;
    if (importMode === 'replace' && !window.confirm('Replace mode deletes rooms of the projects in this file that are not listed in the file. Continue?')) return;
    setImporting(true);
    try {
      const res = await apiFetch<{ created: number; updated: number; deleted: number; skipped: number; total: number; prefixed?: number; prefixes?: Record<string, Record<string, string>> }>('/api/admin/rooms/import', {
        method: 'POST', body: JSON.stringify({ rooms: importPreview.rows, mode: importMode }),
      });
      // ผลค้างไว้บนจอจนกว่าจะกดปิด — toast หายเร็วเกินกว่าจะทันเห็นว่าไม่มีห้องไหนถูกแก้เลย
      const summary = describeImport(res);
      setImportResult(summary);
      if (summary.severity === 'ok') showToast('ok', `Imported ${res.total} rows — ${summary.headline}`);
      setImportPreview(null);
      if (fileInput.current) fileInput.current.value = '';
      await Promise.all([load(), loadFacets()]);
      onRoomsChanged?.();
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  /* ---------------- derived ---------------- */
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  const toggleSort = (key?: string) => {
    if (!key) return;
    if (sort === key) setOrder((o) => (o === 'asc' ? 'desc' : 'asc'));
    else { setSort(key); setOrder('asc'); }
  };
  const activeFilters = [project, building, floor, type, quota, status, debouncedSearch].filter(Boolean).length;
  const inputCls = INPUT_CLS;
  const setField = useCallback((name: string, value: string) => setForm((f) => ({ ...f, [name]: value })), []);
  /**
   * รูปที่ระบบจะเลือกให้ถ้าไม่ได้เลือกเอง — คิดจากค่าในฟอร์ม "โดยตัด ImageUrl ออก"
   * เพราะ getRoomPreview จะคืนรูปที่เลือกไว้ก่อนเสมอ ถ้าไม่ตัดออกจะได้รูปเดิมกลับมา ไม่ใช่ค่าอัตโนมัติ
   */
  const autoRoomImage = useMemo(() => {
    if (!drawer) return undefined;
    const base = { ...drawer, ...form, ImageUrl: '' } as unknown as Room;
    return getRoomPreview(base) || undefined;
  }, [drawer, form]);
  const btnCls = 'h-9 px-3 rounded-lg border text-[11px] font-black uppercase tracking-wide inline-flex items-center gap-1.5 transition-all disabled:opacity-50';

  /* ------------------------------------------------------------------ */
  return (
    <div className="h-full w-full flex flex-col bg-slate-50 text-slate-900 overflow-hidden relative">
      {/* Toast */}
      {toast && (
        <div role="status" className={cn('absolute top-3 left-1/2 -translate-x-1/2 z-[10000] px-4 py-2 rounded-xl border shadow-lg text-xs font-bold',
          toast.kind === 'ok' ? 'bg-emerald-600 text-white border-emerald-700' : toast.kind === 'warn' ? 'bg-amber-500 text-black border-amber-600' : 'bg-rose-600 text-white border-rose-700')}>
          {toast.text}
        </div>
      )}

      {/* ผลการนำเข้า — ค้างไว้จนกว่าจะกดปิด ต่างจาก toast ที่หายเอง */}
      {importResult && (
        <div className="px-3 sm:px-6 pt-3">
          <ImportResultBox result={importResult} onDismiss={() => setImportResult(null)} />
        </div>
      )}

      {/* Header / toolbar */}
      <div className="bg-white border-b border-slate-200 px-3 sm:px-6 py-2 sm:py-3 flex flex-wrap items-center gap-2 sm:gap-3">
        <div className="flex flex-col mr-2">
          <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#c9a84c]">Inventory</span>
          <h2 className="font-display font-black text-base leading-tight">Room Management</h2>
        </div>
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search room, project, building..." className={cn(inputCls, 'pl-8 w-full')} aria-label="Search" />
          {search && <button onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900" aria-label="Clear search"><X size={12} /></button>}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap ml-auto">
          {can.importExport && (
            <>
              <button onClick={() => exportRooms('xlsx')} className={cn(btnCls, 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800')} title="Export filtered rooms to Excel"><Download size={13} /> Export</button>
              <button onClick={() => exportRooms('csv')} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900')} title="Export filtered rooms to CSV">CSV</button>
              <button onClick={exportTemplate} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900')} title="Download an import template"><FileSpreadsheet size={13} /> Template</button>
              <button onClick={exportMissingImages} disabled={exportingMissing} className={cn(btnCls, 'bg-white text-amber-700 border-amber-300 hover:border-amber-600', exportingMissing && 'opacity-60')} title={`Download the list of rooms that still have no real photo${project ? ` in ${project}` : ''}`}><ImageOff size={13} /> {exportingMissing ? 'Checking…' : 'No photo'}</button>
              <label className={cn(btnCls, 'bg-[#c9a84c] text-black border-[#c9a84c] hover:brightness-95 cursor-pointer')} title="Import from Excel / CSV / JSON">
                <Upload size={13} /> Import
                <input ref={fileInput} type="file" accept=".xlsx,.xls,.csv,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); }} />
              </label>
              <button onClick={mergeProjects} disabled={merging} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900', merging && 'opacity-60')} title="Merge projects whose names differ only by capitalisation / NO ACTIVE suffix"><Merge size={13} /> {merging ? 'Merging…' : 'Merge duplicate projects'}</button>
            </>
          )}
          {can.remove && project && (
            <>
            <button onClick={shortenUnitCodes} disabled={renumbering} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900', renumbering && 'opacity-60')} title={`Shorten unit codes in ${project} (APOLLO323 → A323) — shows the list before changing anything`}><Scissors size={13} /> {renumbering ? 'Checking…' : 'Shorten unit codes'}</button>
            <button onClick={deleteProject} className={cn(btnCls, 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50')} title={`Delete every room of ${project} (before re-importing the whole project)`}><Trash2 size={13} /> Delete all in {project}</button>
            </>
          )}
          <button onClick={() => { load(); loadFacets(); }} className={cn(btnCls, 'bg-white text-slate-500 border-slate-200 hover:text-slate-900')} title="Reload"><RefreshCw size={13} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white/70 border-b border-slate-200 px-3 sm:px-6 py-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
        <select value={project} onChange={(e) => { setProject(e.target.value); setBuilding(''); setFloor(''); setType(''); }} className={cn(inputCls, 'min-w-[170px]')} aria-label="Project">
          <option value="">All Projects</option>
          {facets?.projects.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.count})</option>)}
        </select>
        <select value={building} onChange={(e) => { setBuilding(e.target.value); setFloor(''); }} className={cn(inputCls, 'min-w-[120px]')} aria-label="Building">
          <option value="">All Buildings</option>
          {facets?.buildings.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
        <select value={floor} onChange={(e) => setFloor(e.target.value)} className={cn(inputCls, 'min-w-[100px]')} aria-label="Floor">
          <option value="">All Floors</option>
          {facets?.floors.map((f) => <option key={f} value={f}>Floor {f}</option>)}
        </select>
        <select value={type} onChange={(e) => setType(e.target.value)} className={cn(inputCls, 'min-w-[130px]')} aria-label="Room Type">
          <option value="">All Room Types</option>
          {facets?.types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={quota} onChange={(e) => setQuota(e.target.value)} className={cn(inputCls, 'min-w-[110px]')} aria-label="Quota">
          <option value="">All Quotas</option>
          {(facets?.quotas.length ? facets.quotas : ['TC', 'TQ', 'FQ']).map((q) => <option key={q} value={q}>{q}{QUOTA_LABEL[q] ? ` · ${QUOTA_LABEL[q]}` : ''}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={cn(inputCls, 'min-w-[120px]')} aria-label="Status">
          <option value="">All Status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}{facets ? ` (${facets.statuses.find((x) => x.name === s)?.count ?? 0})` : ''}</option>)}
        </select>
        {activeFilters > 0 && (
          <button onClick={() => { setProject(''); setBuilding(''); setFloor(''); setType(''); setQuota(''); setStatus(''); setSearch(''); }} className="text-[11px] font-bold text-slate-500 hover:text-slate-900 underline underline-offset-2">Clear filters</button>
        )}
        <div className="ml-auto text-[11px] font-bold text-slate-500" data-testid="showing">
          {total === 0 ? 'No rooms' : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()} rooms`}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto px-2 sm:px-6 py-2 sm:py-3">
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto min-h-[200px]">
          <table className="min-w-full text-[11px] border-separate border-spacing-0">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 text-slate-500 uppercase text-[9px] font-black tracking-wider">
                {COLUMNS.map((c) => (
                  <th key={c.key} onClick={() => toggleSort(c.sort)}
                    className={cn('px-2.5 py-2.5 text-left whitespace-nowrap border-b border-slate-200 bg-slate-50 select-none', c.sort && 'cursor-pointer hover:text-slate-900')}
                    aria-sort={sort === c.sort ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
                    <span className="inline-flex items-center gap-1">
                      {c.label}
                      {c.sort && (sort === c.sort ? (order === 'asc' ? <ChevronUp size={11} className="text-[#c9a84c]" /> : <ChevronDown size={11} className="text-[#c9a84c]" />) : <ChevronsUpDown size={11} className="opacity-40" />)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {error ? (
                <tr><td colSpan={COLUMNS.length} className="px-4 py-10 text-center">
                  <div className="inline-flex flex-col items-center gap-2 text-rose-600 font-bold text-sm"><AlertTriangle size={20} />{error}
                    <button onClick={load} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 mt-1')}>Retry</button></div>
                </td></tr>
              ) : loading && rows.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <tr key={`sk-${i}`} className="animate-pulse">{COLUMNS.map((c) => <td key={c.key} className="px-2.5 py-2.5 border-b border-slate-100"><div className="h-3 bg-slate-100 rounded w-[70%]" /></td>)}</tr>
                ))
              ) : rows.length === 0 ? (
                <tr><td colSpan={COLUMNS.length} className="px-4 py-12 text-center text-slate-400 font-bold text-sm">
                  No rooms match the current filters.{activeFilters > 0 && <> <button onClick={() => { setProject(''); setBuilding(''); setFloor(''); setType(''); setQuota(''); setStatus(''); setSearch(''); }} className="underline text-slate-600">Clear filters</button></>}
                </td></tr>
              ) : rows.map((r) => {
                const isSel = selectedId === r.id;
                const cell = 'px-2.5 py-2 border-b border-slate-100 whitespace-nowrap align-middle';
                const inlineFor = (field: string) => inline && inline.id === r.id && inline.field === field;
                const startInline = (e: React.MouseEvent, field: string, value: string) => {
                  e.stopPropagation();
                  if (!canInline(field)) return;
                  setInline({ id: r.id, field, value });
                };
                const priceCell = (field: 'priceTC' | 'priceFQ' | 'priceTQ', value: number | undefined, color: string) =>
                  inlineFor(field) ? (
                    <input autoFocus className={cn(inputCls, 'h-7 w-[110px] px-1.5 text-right')} value={inline!.value} onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setInline({ ...inline!, value: e.target.value })}
                      onBlur={() => commitInline(r, field, inline!.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') commitInline(r, field, inline!.value); if (e.key === 'Escape') setInline(null); }} />
                  ) : (
                    <span onDoubleClick={(e) => startInline(e, field, String(value ?? ''))} title={canInline(field) ? 'Double-click to edit' : undefined}
                      className={cn('font-bold', color, canInline(field) && 'cursor-text hover:underline decoration-dotted')}>{formatDisplayPrice(value)}</span>
                  );
                return (
                  <tr key={r.id} data-room-id={r.id} onClick={() => openDrawer(r)}
                    className={cn('cursor-pointer transition-colors', isSel ? 'bg-[#c9a84c]/10' : 'hover:bg-slate-50', loading && 'opacity-60')}>
                    <td className={cn(cell, 'font-black text-slate-900')}>{r.Room}</td>
                    <td className={cn(cell, 'text-slate-600 max-w-[200px] truncate')} title={r.Project}>{r.Project}</td>
                    <td className={cell}>
                      {inlineFor('building') ? (
                        <input autoFocus className={cn(inputCls, 'h-7 w-[90px] px-1.5')} value={inline!.value} onClick={(e) => e.stopPropagation()} onChange={(e) => setInline({ ...inline!, value: e.target.value })}
                          onBlur={() => commitInline(r, 'building', inline!.value)} onKeyDown={(e) => { if (e.key === 'Enter') commitInline(r, 'building', inline!.value); if (e.key === 'Escape') setInline(null); }} />
                      ) : <span onDoubleClick={(e) => startInline(e, 'building', r.Building || '')} className={cn('text-slate-600', canInline('building') && 'cursor-text')}>{r.Building}</span>}
                    </td>
                    <td className={cn(cell, 'text-slate-600')}>{r.Floor}</td>
                    <td className={cell}>
                      {inlineFor('type') ? (
                        <input autoFocus list="room-type-options" className={cn(inputCls, 'h-7 w-[130px] px-1.5')} value={inline!.value} onClick={(e) => e.stopPropagation()} onChange={(e) => setInline({ ...inline!, value: e.target.value })}
                          onBlur={() => commitInline(r, 'type', inline!.value)} onKeyDown={(e) => { if (e.key === 'Enter') commitInline(r, 'type', inline!.value); if (e.key === 'Escape') setInline(null); }} />
                      ) : <span onDoubleClick={(e) => startInline(e, 'type', r.Type || '')} className={cn('text-slate-600', canInline('type') && 'cursor-text')}>{r.Type}</span>}
                    </td>
                    <td className={cn(cell, 'text-slate-500')}>{bedroomsOf(r.Type)}</td>
                    <td className={cn(cell, 'text-slate-600')}>{r.Size ? `${r.Size} sqm` : ''}</td>
                    <td className={cn(cell, 'text-right')}>{priceCell('priceTC', r.PriceTC, 'text-blue-700')}</td>
                    <td className={cn(cell, 'text-right')}>{priceCell('priceFQ', r.PriceFQ, 'text-amber-700')}</td>
                    <td className={cn(cell, 'text-right')}>{priceCell('priceTQ', r.PriceTQ, 'text-purple-700')}</td>
                    <td className={cell} onClick={(e) => e.stopPropagation()}>
                      {canInline('quota') ? (
                        <select value={r.Quota || ''} onChange={(e) => commitInline(r, 'quota', e.target.value)} className={cn(inputCls, 'h-7 px-1.5 text-[10px] w-[64px]')} aria-label={`Quota ${r.Room}`}>
                          {QUOTAS.map((q) => <option key={q} value={q}>{q || '—'}</option>)}
                        </select>
                      ) : <span className="text-slate-600">{r.Quota || '—'}</span>}
                    </td>
                    <td className={cell} onClick={(e) => e.stopPropagation()}>
                      {canInline('status') ? (
                        <select value={r.Status} onChange={(e) => commitInline(r, 'status', e.target.value)} aria-label={`Status ${r.Room}`}
                          className={cn('h-7 px-1.5 rounded-md border text-[10px] font-black uppercase focus:outline-none', STATUS_BADGE[r.Status] || 'bg-slate-50 text-slate-600 border-slate-200')}>
                          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      ) : (
                        <span className={cn('px-2 py-0.5 rounded-md border font-black text-[9px] uppercase', STATUS_BADGE[r.Status] || 'bg-slate-50 text-slate-600 border-slate-200')}>{r.Status}</span>
                      )}
                    </td>
                    <td className={cn(cell, 'text-slate-600 max-w-[160px] truncate')} title={r.Customer}>{r.Customer}</td>
                    <td className={cn(cell, 'text-slate-500')}>{r.UpdatedBy}</td>
                    <td className={cn(cell, 'text-slate-500')}>{fmtDate(r.LastUpdate)}</td>
                    <td className={cn(cell, 'text-right')} onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => openDrawer(r)} className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 hover:bg-slate-100" title="Edit" aria-label={`Edit ${r.Room}`}><Edit2 size={13} /></button>
                      {can.remove && <button onClick={() => deleteRoom(r)} className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Delete" aria-label={`Delete ${r.Room}`}><Trash2 size={13} /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <datalist id="room-type-options">{facets?.types.map((t) => <option key={t} value={t} />)}</datalist>
        </div>
      </div>

      {/* Pagination */}
      <div className="bg-white border-t border-slate-200 px-3 sm:px-6 py-1.5 sm:py-2 flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] font-bold text-slate-600">
        <label className="flex items-center gap-2">Rows per page
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))} className={cn(inputCls, 'h-8')} aria-label="Rows per page">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <span className="ml-auto hidden sm:inline">{total === 0 ? 'No rooms' : `Showing ${from.toLocaleString()}–${to.toLocaleString()} of ${total.toLocaleString()} rooms`}</span>
        <div className="flex items-center gap-1">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} className={cn(btnCls, 'h-8 px-2 bg-white border-slate-300')} aria-label="Previous page"><ChevronLeft size={13} /></button>
          <span className="px-2">Page <input type="number" min={1} max={pages} value={page} onChange={(e) => setPage(Math.min(pages, Math.max(1, Number(e.target.value) || 1)))} className={cn(inputCls, 'h-8 w-14 text-center')} aria-label="Page" /> of {pages}</span>
          <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} className={cn(btnCls, 'h-8 px-2 bg-white border-slate-300')} aria-label="Next page"><ChevronRight size={13} /></button>
        </div>
      </div>

      {/* Edit drawer */}
      {drawer && (
        <div className="fixed inset-0 z-[9998] flex" onClick={closeDrawer}>
          <div className="flex-1 bg-black/40 backdrop-blur-[2px]" />
          <aside role="dialog" aria-label={`Edit Room ${drawer.Room}`} onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl h-full bg-white shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#c9a84c]">Edit Room</span>
                <h3 className="font-display font-black text-lg leading-tight truncate">{drawer.Room} <span className="text-slate-400 text-sm font-bold">· {drawer.Project}</span></h3>
                <p className="text-[10px] text-slate-400 font-bold mt-0.5 flex items-center gap-1"><Clock size={10} /> Last updated {fmtDate(drawer.LastUpdate)}{drawer.UpdatedBy ? ` by ${drawer.UpdatedBy}` : ''} · v{drawer.version}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => (historyOpen ? setHistoryOpen(false) : loadHistory(drawer))} className={cn(btnCls, 'bg-white text-slate-700 border-slate-300 hover:border-slate-900', historyOpen && 'bg-slate-900 text-white border-slate-900')} title="View change history"><History size={13} /> History</button>
                <button onClick={closeDrawer} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={16} /></button>
              </div>
            </div>

            {conflict && (
              <div className="mx-5 mt-3 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-800 flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                <div>This room has been updated by another user{conflict.UpdatedBy ? ` (${conflict.UpdatedBy})` : ''}. Please review the latest information before saving.
                  <button onClick={() => openDrawer(conflict)} className="ml-2 underline">Load latest values</button></div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {historyOpen && (
                <section className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Change history</h4>
                  {history === null ? <p className="text-xs text-slate-400 font-bold">Loading…</p> : history.length === 0 ? <p className="text-xs text-slate-400 font-bold">No changes recorded yet.</p> : (
                    <ul className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {history.map((h) => (
                        <li key={h.id} className="text-[11px] bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                          <span className="font-black text-slate-900">{FIELD_LABEL[h.field] || h.field}</span>
                          <span className="text-slate-500"> {h.oldValue || '—'} → </span><span className="font-bold text-slate-900">{h.newValue || '—'}</span>
                          <div className="text-[10px] text-slate-400 font-bold">Updated by: {h.userName || h.userId || '—'} · {fmtDate(h.createdAt)}{h.ip ? ` · ${h.ip}` : ''}</div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              <section>
                <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">General Information</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <FieldInput name="Project" label="Project" disabled={!can.edit} value={form.Project ?? ''} error={formErrors.Project} onChange={setField} />
                  <FieldInput name="Building" label="Building" disabled={!can.edit} value={form.Building ?? ''} error={formErrors.Building} onChange={setField} />
                  <FieldInput name="Room" label="Room Number" disabled={!can.edit} value={form.Room ?? ''} error={formErrors.Room} onChange={setField} />
                  <FieldInput name="Floor" label="Floor" disabled={!can.edit} value={form.Floor ?? ''} error={formErrors.Floor} onChange={setField} />
                  <FieldInput name="Type" label="Room Type" disabled={!can.edit} value={form.Type ?? ''} error={formErrors.Type} onChange={setField} />
                  <FieldInput name="Size" label="Size (sqm)" type="number" disabled={!can.edit} value={form.Size ?? ''} error={formErrors.Size} onChange={setField} />
                  <FieldInput name="View" label="View" disabled={!can.edit} span={2} value={form.View ?? ''} error={formErrors.View} onChange={setField} />
                  <FieldInput name="Direction" label="Direction" disabled={!can.edit} value={form.Direction ?? ''} error={formErrors.Direction} onChange={setField} />
                  <RoomTypeImagePicker
                    value={form.ImageUrl ?? ''}
                    autoImage={autoRoomImage}
                    project={form.Project ?? drawer.Project}
                    disabled={!can.edit}
                    error={formErrors.ImageUrl}
                    onChange={(v) => setField('ImageUrl', v)}
                  />
                </div>
              </section>

              <section>
                <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Pricing</h4>
                <div className="grid grid-cols-3 gap-3">
                  <FieldInput name="PriceTC" label="Price TC (Thai Company)" type="number" disabled={!can.price} value={form.PriceTC ?? ''} error={formErrors.PriceTC} onChange={setField} />
                  <FieldInput name="PriceTQ" label="Price TQ (Thai Quota)" type="number" disabled={!can.price} value={form.PriceTQ ?? ''} error={formErrors.PriceTQ} onChange={setField} />
                  <FieldInput name="PriceFQ" label="Price FQ (Foreign Quota)" type="number" disabled={!can.price} value={form.PriceFQ ?? ''} error={formErrors.PriceFQ} onChange={setField} />
                </div>
                {!can.price && <p className="text-[10px] text-slate-400 font-bold mt-1">You do not have permission to edit prices.</p>}
              </section>

              <section>
                <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Ownership &amp; Status</h4>
                <div className="grid grid-cols-2 gap-3">
                  <FieldInput name="Quota" label="Quota (TC · TQ · FQ)" type="select" options={QUOTAS} disabled={!can.status} value={form.Quota ?? ''} error={formErrors.Quota} onChange={setField} />
                  <FieldInput name="Status" label="Room Status" type="select" options={STATUSES} disabled={!can.status} value={form.Status ?? ''} error={formErrors.Status} onChange={setField} />
                </div>
                <p className="text-[10px] text-slate-400 font-bold mt-1">Status changes here bypass the booking lock / quota checks — use for corrections only.</p>
              </section>

              <section>
                <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Booking Information</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <FieldInput name="Customer" label="Customer" disabled={!can.edit} value={form.Customer ?? ''} error={formErrors.Customer} onChange={setField} />
                  <FieldInput name="Mobile" label="Mobile" disabled={!can.edit} value={form.Mobile ?? ''} error={formErrors.Mobile} onChange={setField} />
                  <FieldInput name="Sale" label="Sale" disabled={!can.edit} value={form.Sale ?? ''} error={formErrors.Sale} onChange={setField} />
                  <FieldInput name="Agency" label="Agency" disabled={!can.edit} value={form.Agency ?? ''} error={formErrors.Agency} onChange={setField} />
                  <FieldInput name="Payment" label="Payment" disabled={!can.edit} value={form.Payment ?? ''} error={formErrors.Payment} onChange={setField} />
                  <FieldInput name="BookingID" label="Booking ID" disabled={!can.edit} value={form.BookingID ?? ''} error={formErrors.BookingID} onChange={setField} />
                </div>
              </section>

              <section>
                <h4 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 mb-2">Other Information</h4>
                <label className="flex flex-col gap-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Remark / Note</span>
                  <textarea name="Note" value={form.Note ?? ''} disabled={!can.edit} onChange={(e) => setForm((f) => ({ ...f, Note: e.target.value }))} rows={3} className={cn(inputCls, 'h-auto py-2 w-full', !can.edit && 'bg-slate-50 text-slate-400')} />
                </label>
              </section>
            </div>

            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-between gap-3 bg-white">
              <div className="flex items-center gap-2">
                {can.remove && <button onClick={() => deleteRoom(drawer)} className={cn(btnCls, 'bg-white text-rose-600 border-rose-200 hover:bg-rose-50')}><Trash2 size={13} /> Delete</button>}
              </div>
              <div className="flex gap-2">
                <button onClick={closeDrawer} disabled={saving} className={cn(btnCls, 'bg-white text-slate-600 border-slate-300')}>Cancel</button>
                <button onClick={saveDrawer} disabled={saving || !(can.edit || can.price || can.status)} className={cn(btnCls, 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800')}>
                  <Save size={13} /> {saving ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Import preview */}
      {importPreview && (
        <div className="fixed inset-0 z-[9999] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => !importing && setImportPreview(null)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Import rooms">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-[9px] font-black uppercase tracking-[0.2em] text-[#c9a84c]">Import</span>
                <h3 className="font-display font-black text-lg leading-tight">{importPreview.fileName} <span className="text-slate-400 text-sm font-bold">· {importPreview.rows.length.toLocaleString()} rows</span></h3>
              </div>
              <button onClick={() => setImportPreview(null)} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500" aria-label="Close"><X size={16} /></button>
            </div>
            <div className="px-5 py-3 flex flex-wrap items-center gap-4 border-b border-slate-100 text-xs font-bold">
              <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="import-mode" checked={importMode === 'update'} onChange={() => setImportMode('update')} /> Update only (existing rooms; only columns in the file)</label>
              <label className="flex items-center gap-2 cursor-pointer"><input type="radio" name="import-mode" checked={importMode === 'upsert'} onChange={() => setImportMode('upsert')} /> Update / add new rooms</label>
              <label className="flex items-center gap-2 cursor-pointer text-rose-700"><input type="radio" name="import-mode" checked={importMode === 'replace'} onChange={() => setImportMode('replace')} /> Replace (also delete rooms missing from the file)</label>
              <span className="ml-auto text-[10px] text-slate-400 flex items-center gap-1"><AlertTriangle size={11} /> Columns: {Object.keys(importPreview.rows[0]).slice(0, 8).join(', ')}{Object.keys(importPreview.rows[0]).length > 8 ? '…' : ''}</span>
            </div>
            <div className="flex-1 overflow-auto px-5 py-3">
              <table className="w-full text-[11px]">
                <thead className="text-[9px] uppercase text-slate-500 font-black"><tr>{Object.keys(importPreview.rows[0]).slice(0, 12).map((k) => <th key={k} className="px-2 py-1 text-left whitespace-nowrap border-b border-slate-200">{k}</th>)}</tr></thead>
                <tbody>{importPreview.rows.slice(0, 15).map((row, i) => (
                  <tr key={i} className="border-b border-slate-100">{Object.keys(importPreview.rows[0]).slice(0, 12).map((k) => <td key={k} className="px-2 py-1 whitespace-nowrap max-w-[160px] truncate text-slate-700">{String(row[k] ?? '')}</td>)}</tr>
                ))}</tbody>
              </table>
              {importPreview.rows.length > 15 && <p className="text-[10px] text-slate-400 font-bold mt-2">Showing the first 15 rows</p>}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setImportPreview(null)} disabled={importing} className={cn(btnCls, 'bg-white text-slate-600 border-slate-300')}>Cancel</button>
              <button onClick={runImport} disabled={importing} className={cn(btnCls, 'bg-[#c9a84c] text-black border-[#c9a84c]')}><Upload size={13} /> {importing ? 'Importing…' : `Import ${importPreview.rows.length.toLocaleString()} rows`}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
