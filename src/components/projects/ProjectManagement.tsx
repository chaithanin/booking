import React, { useCallback, useEffect, useState } from 'react';
import { Building2, ChevronLeft, LayoutGrid, Map as MapIcon, Plus, RefreshCw, Settings, Search, LayoutDashboard, Layers, BedDouble, Upload, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/utils';
import { checkProjectData, getProject, listProjects, type ProjectCheckResult, type ProjectDetail, type ProjectSummary } from '../../services/projects';
import { useT } from '../../i18n';
import { CountRow, StatusPill, btnGhost, btnPrimary, errorMessage, inputCls, useToast, Toast } from './ui';
import { ProjectWizard } from './ProjectWizard';
import { ProjectStructure } from './ProjectStructure';
import { ProjectDashboard } from './ProjectDashboard';
import { RoomTypesPanel } from './RoomTypesPanel';
import { UnitsImportPanel } from './UnitsImportPanel';
import { SitePlanPanel } from './SitePlanPanel';
import { DataCheckPanel } from './DataCheckPanel';
import { ProjectSettingsPanel } from './ProjectSettingsPanel';
import { FloorPlanEditor } from './FloorPlanEditor';

/**
 * Project Management — หน้าแรก: การ์ดโครงการ (โลโก้ ชื่อ รหัส ประเภท ตึก/ชั้น/ห้อง สถานะห้อง) + Add New Project
 * Manage Project: Dashboard · Buildings & Floors · Site Plan · Room Types · Import Units · Settings
 */
export interface ProjectManagementProps {
  canManage: boolean;
  onOpenMatrix: (project: ProjectSummary) => void;
  onOpenFloorPlan: (project: ProjectSummary) => void;
  onRoomsChanged?: () => void;
  initialProjectId?: string | null;
}

type Tab = 'dashboard' | 'structure' | 'siteplan' | 'roomtypes' | 'import' | 'check' | 'settings';

export const ProjectManagement: React.FC<ProjectManagementProps> = ({ canManage, onOpenMatrix, onOpenFloorPlan, onRoomsChanged, initialProjectId }) => {
  const { toast, ok, err } = useToast();
  const { lang } = useT();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [showWizard, setShowWizard] = useState(false);
  const [manageId, setManageId] = useState<string | null>(initialProjectId ?? null);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [planId, setPlanId] = useState<string | null>(null);
  // ผลตรวจข้อมูล — ดึงเองตั้งแต่เปิดโครงการ เพื่อให้เห็นธงเตือนโดยไม่ต้องรู้ว่ามีหน้านี้อยู่
  const [check, setCheck] = useState<ProjectCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');

  const load = useCallback(async () => {
    try { setProjects(await listProjects()); setError(''); } catch (e) { setError(errorMessage(e)); }
  }, []);
  const loadDetail = useCallback(async (id: string) => {
    try { setDetail(await getProject(id)); } catch (e) { err(e); setManageId(null); }
  }, [err]);
  const loadCheck = useCallback(async (id: string) => {
    setChecking(true);
    try { setCheck(await checkProjectData(id)); setCheckError(''); }
    catch (e) { setCheck(null); setCheckError(errorMessage(e)); }
    finally { setChecking(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (manageId) loadDetail(manageId); else setDetail(null); }, [manageId, loadDetail]);
  useEffect(() => {
    if (manageId) loadCheck(manageId);
    else { setCheck(null); setCheckError(''); }
  }, [manageId, loadCheck, lang]); // ผลตรวจเป็นข้อความจากเซิร์ฟเวอร์ — เปลี่ยนภาษาแล้วตรวจใหม่

  const refreshAll = () => { load(); if (manageId) { loadDetail(manageId); loadCheck(manageId); } onRoomsChanged?.(); };
  const filtered = (projects ?? []).filter((p) => !q.trim() || `${p.name} ${p.code} ${p.type} ${p.location}`.toLowerCase().includes(q.trim().toLowerCase()));

  if (planId) {
    return (
      <>
        <Toast toast={toast} />
        <FloorPlanEditor planId={planId} onClose={() => { setPlanId(null); if (manageId) loadDetail(manageId); }} onChanged={() => { onRoomsChanged?.(); }} />
      </>
    );
  }

  if (manageId) {
    const summary = projects?.find((p) => p.id === manageId);
    const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={14} /> },
      { id: 'structure', label: 'Buildings & Floors', icon: <Layers size={14} /> },
      { id: 'siteplan', label: 'Site Plan', icon: <ImageIcon size={14} /> },
      { id: 'roomtypes', label: 'Room Types', icon: <BedDouble size={14} /> },
      { id: 'import', label: 'Import Units', icon: <Upload size={14} /> },
      { id: 'check', label: 'ตรวจข้อมูล', icon: <ShieldCheck size={14} /> },
      { id: 'settings', label: 'Settings', icon: <Settings size={14} /> },
    ];
    return (
      <div className="h-full flex flex-col bg-slate-50">
        <Toast toast={toast} />
        <div className="bg-white border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => { setManageId(null); load(); }} className={btnGhost}><ChevronLeft size={14} /> Projects</button>
            <Logo url={detail?.logoThumbUrl || summary?.logoThumbUrl} name={detail?.name || summary?.name || ''} size="w-11 h-11" />
            <div className="min-w-0">
              <h2 className="font-display font-black text-lg text-slate-900 leading-tight truncate">{detail?.name ?? summary?.name ?? 'Project'}</h2>
              <div className="text-[11px] text-slate-500 flex items-center gap-2 flex-wrap"><span>Project Code: <b>{detail?.code ?? summary?.code}</b></span><span>· {detail?.type ?? summary?.type}</span>{detail && <StatusPill active={detail.status === 'active'} small />}</div>
            </div>
            <div className="ml-auto flex items-center gap-2">
              {summary && <button onClick={() => onOpenMatrix(summary)} className={btnGhost}><LayoutGrid size={13} /> Room Matrix</button>}
              {summary && <button onClick={() => onOpenFloorPlan(summary)} className={btnGhost}><MapIcon size={13} /> Floor Plan</button>}
              <button onClick={refreshAll} className={btnGhost} title="Refresh"><RefreshCw size={13} /></button>
            </div>
          </div>
          <nav className="flex gap-1 mt-3 overflow-x-auto">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={cn('inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black whitespace-nowrap', tab === t.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100')}>
                {t.icon} {t.label}
                {/* ธงเตือนบนแท็บ — เห็นว่ามีข้อมูลขัดกันโดยไม่ต้องเปิดเข้าไปดูก่อน */}
                {t.id === 'check' && !!check?.problems && (
                  <span className={cn('ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums', tab === t.id ? 'bg-white text-slate-900' : 'bg-amber-500 text-white')}>{check.problems}</span>
                )}
              </button>
            ))}
          </nav>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {!detail ? <div className="text-sm text-slate-500">Loading project…</div> : (
            <>
              {tab === 'dashboard' && <ProjectDashboard projectId={detail.id} />}
              {tab === 'structure' && <ProjectStructure project={detail} canManage={canManage} onChanged={refreshAll} onOpenPlan={(id, msg) => { if (msg) ok(msg); setPlanId(id); }} />}
              {tab === 'siteplan' && <SitePlanPanel project={detail} canManage={canManage} onChanged={refreshAll} />}
              {tab === 'roomtypes' && <RoomTypesPanel project={detail} canManage={canManage} onChanged={refreshAll} />}
              {tab === 'import' && <UnitsImportPanel project={detail} canManage={canManage} onImported={refreshAll} />}
              {tab === 'check' && <DataCheckPanel result={check} loading={checking} error={checkError} onRefresh={() => loadCheck(detail.id)} />}
              {tab === 'settings' && <ProjectSettingsPanel project={detail} canManage={canManage} onChanged={refreshAll} onDeleted={() => { ok('Project deleted'); setManageId(null); load(); onRoomsChanged?.(); }} onCloned={(id, msg) => { ok(msg); load(); onRoomsChanged?.(); setManageId(id); setTab('structure'); }} />}
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-slate-50">
      <Toast toast={toast} />
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
        <div>
          <h2 className="font-display font-black text-lg text-slate-900 leading-tight">Project Management</h2>
          <p className="text-[11px] text-slate-500">{projects ? `${projects.length} project${projects.length === 1 ? '' : 's'} · ${projects.reduce((s, p) => s + p.units.total, 0).toLocaleString()} units` : 'Loading…'}</p>
        </div>
        <div className="relative ml-auto">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={cn(inputCls, 'pl-8 w-56')} placeholder="Search project…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button onClick={load} className={btnGhost} title="Refresh"><RefreshCw size={13} /></button>
        {canManage && <button onClick={() => setShowWizard(true)} className={btnPrimary}><Plus size={14} /> Add New Project</button>}
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {error && <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm p-3 mb-3">{error}</div>}
        {projects && !filtered.length && <div className="rounded-2xl border-2 border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">{q ? 'No project matches your search.' : 'No projects yet. Click "Add New Project" to create one.'}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
          {filtered.map((p) => <ProjectCard key={p.id} p={p} onManage={() => { setManageId(p.id); setTab('dashboard'); }} onMatrix={() => onOpenMatrix(p)} onPlan={() => onOpenFloorPlan(p)} />)}
        </div>
      </div>
      {showWizard && <ProjectWizard onClose={() => setShowWizard(false)} onCreated={(p) => { ok(`Project "${p.name}" created`); setShowWizard(false); load(); setManageId(p.id); setTab('structure'); }} onError={err} />}
    </div>
  );
};

const Logo: React.FC<{ url?: string; name: string; size?: string }> = ({ url, name, size = 'w-14 h-14' }) => (
  url
    ? <img src={url} alt="" className={cn(size, 'rounded-xl object-contain bg-white border border-slate-200 shrink-0')} />
    : <div className={cn(size, 'rounded-xl bg-slate-900 text-[#c9a84c] flex items-center justify-center font-display font-black text-lg shrink-0')} title={name}>{name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase() || <Building2 size={20} />}</div>
);

const ProjectCard: React.FC<{ p: ProjectSummary; onManage: () => void; onMatrix: () => void; onPlan: () => void }> = ({ p, onManage, onMatrix, onPlan }) => (
  <div className={cn('rounded-2xl border bg-white p-4 flex flex-col gap-3 shadow-sm hover:shadow-md transition', p.status === 'active' ? 'border-slate-200' : 'border-slate-200 opacity-75')} data-testid="project-card">
    <div className="flex items-start gap-3">
      <Logo url={p.logoThumbUrl} name={p.name} />
      <div className="min-w-0 flex-1">
        <div className="font-display font-black text-slate-900 leading-tight truncate" title={p.name}>{p.name}</div>
        <div className="text-[11px] text-slate-500 mt-0.5">Project Code: <b className="text-slate-700">{p.code}</b></div>
        <div className="flex items-center gap-2 mt-1 flex-wrap"><span className="text-[10px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{p.type}</span><StatusPill active={p.status === 'active'} small />{p.location && <span className="text-[10px] text-slate-400 truncate">{p.location}</span>}</div>
      </div>
    </div>
    <div className="grid grid-cols-3 gap-2 text-center">
      {[['Buildings', p.buildingsCount], ['Floors', p.floorsCount], ['Units', p.units.total]].map(([l, v]) => (
        <div key={String(l)} className="rounded-xl bg-slate-900 text-white py-2"><div className="text-lg font-black font-display leading-none">{v as number}</div><div className="text-[9px] uppercase tracking-widest text-slate-300 mt-1">{l as string}</div></div>
      ))}
    </div>
    <CountRow units={p.units} />
    <div className="flex gap-2 mt-auto">
      <button onClick={onManage} className={cn(btnPrimary, 'flex-1 justify-center')}><Settings size={13} /> Manage</button>
      <button onClick={onMatrix} className={cn(btnGhost, 'flex-1 justify-center')} title="Open room matrix"><LayoutGrid size={13} /> Room Matrix</button>
      <button onClick={onPlan} className={cn(btnGhost, 'flex-1 justify-center', !p.floorPlansCount && 'opacity-60')} title={p.floorPlansCount ? `${p.floorPlansCount} floor plan(s)` : 'No floor plans uploaded yet'}><MapIcon size={13} /> Floor Plan</button>
    </div>
  </div>
);
