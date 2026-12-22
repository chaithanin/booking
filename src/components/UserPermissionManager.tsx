import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import { ShieldAlert, X, Save, Copy, Users, Check, Search, User as UserIcon, Download, Upload, Trash2, Info, RotateCcw, Building2, LayoutGrid, Sparkles, ChevronDown, Eye, EyeOff, Plus, UserCog, MonitorSmartphone, Ban, CircleCheck } from 'lucide-react';
import {
  ALL_FUNCTIONS, FUNCTION_GROUPS, PERMISSION_TEMPLATES, UserPermissionConfig, PermissionTemplate, ProjectCatalogEntry,
  buildProjectCatalog, getUserPermissionsFromFirebase, saveUserPermissionsToFirebase, bulkSaveUserPermissions,
  listCustomTemplates, saveCustomTemplate, deleteCustomTemplate, summarizePermissions, READ_ONLY_FUNCTION, isReadOnlyConfig, SINGLE_DEVICE_FUNCTION, isSingleDeviceConfig,
} from '../services/userPermission';
import { getSalesUsers, saveSalesUsers } from '../constants/sales';
import { fetchRooms } from '../services/api';
import { SaleUser } from '../types';

interface UserPermissionManagerProps {
  onClose?: () => void;
  userId?: string;
  /** ผู้ใช้ปัจจุบันมีสิทธิ์ admin.users หรือไม่ — คุมแท็บ Account และปุ่มเพิ่ม/ลบผู้ใช้ */
  canManageUsers?: boolean;
  /** ผู้ใช้ปัจจุบันเป็น Admin — คุมปุ่มระงับ/เปิดบัญชีเอเจนซี่ (เซิร์ฟเวอร์ตรวจซ้ำ) */
  canSuspend?: boolean;
}

type Tab = 'Account' | 'Projects' | 'Functions' | 'Buildings' | 'Advanced';
const ALL_TABS: { id: Tab; label: string; hint: string; needsUserAdmin?: boolean }[] = [
  { id: 'Account', label: 'Account', hint: 'ชื่อ รหัสผ่าน บทบาท', needsUserAdmin: true },
  { id: 'Projects', label: 'Projects', hint: 'โครงการที่เห็นได้' },
  { id: 'Functions', label: 'Functions', hint: 'สิ่งที่ทำได้' },
  { id: 'Buildings', label: 'Buildings', hint: 'ตึกรายโครงการ' },
  { id: 'Advanced', label: 'Advanced', hint: 'คัดลอก / กำหนดหลายคน / สำรอง' },
];

const emptyConfig = (userId: string): UserPermissionConfig => ({ user_id: userId, projects: {}, functions: {} });

const Toggle: React.FC<{ checked: boolean; onChange: () => void; label?: string }> = ({ checked, onChange, label }) => (
  <label className="relative inline-flex items-center cursor-pointer" title={label}>
    <input type="checkbox" className="sr-only peer" checked={checked} onChange={onChange} aria-label={label} />
    <div className="w-11 h-6 bg-slate-300 rounded-full peer peer-checked:bg-amber-400 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
  </label>
);

export const UserPermissionManager: React.FC<UserPermissionManagerProps> = ({ onClose, userId, canManageUsers = false, canSuspend = false }) => {
  const TABS = useMemo(() => ALL_TABS.filter((t) => !t.needsUserAdmin || canManageUsers), [canManageUsers]);
  const [activeTab, setActiveTab] = useState<Tab>(canManageUsers ? 'Account' : 'Projects');
  const [users, setUsers] = useState<SaleUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>(userId || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [config, setConfig] = useState<UserPermissionConfig>(emptyConfig(''));
  const [savedConfig, setSavedConfig] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [catalog, setCatalog] = useState<ProjectCatalogEntry[]>([]);
  const [customTemplates, setCustomTemplates] = useState<PermissionTemplate[]>([]);
  const [fnSearch, setFnSearch] = useState('');
  const [bulkTargets, setBulkTargets] = useState<Set<string>>(new Set());
  const [copyFrom, setCopyFrom] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplWithProjects, setTplWithProjects] = useState(false);

  // --- จัดการบัญชีผู้ใช้ (รวมมาจากหน้า User Management เดิม) ---
  const [acct, setAcct] = useState<Partial<SaleUser>>({});
  const [acctSaving, setAcctSaving] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [creating, setCreating] = useState(false);

  const showToast = (kind: 'ok' | 'error', text: string) => { setToast({ kind, text }); setTimeout(() => setToast(null), 2600); };

  useEffect(() => {
    getSalesUsers().then((data) => { setUsers(data); if (!selectedUserId && data.length > 0) setSelectedUserId(data[0].id); });
    fetchRooms().then((rooms) => setCatalog(buildProjectCatalog(rooms))).catch(() => setCatalog([]));
    listCustomTemplates().then(setCustomTemplates).catch(() => setCustomTemplates([]));
  }, []);

  // ฟอร์มบัญชีตามผู้ใช้ที่เลือก — ไม่ดึงรหัสผ่านมาแสดง (เซิร์ฟเวอร์ไม่ส่งมา) เว้นว่าง = ไม่เปลี่ยนรหัส
  useEffect(() => {
    if (creating) return;
    const u = users.find((x) => x.id === selectedUserId);
    setAcct(u ? { id: u.id, name: u.name, isAdmin: u.isAdmin, isAgency: u.isAgency, agencyCode: u.agencyCode, password: '' } : {});
    setShowPw(false);
  }, [selectedUserId, users, creating]);

  useEffect(() => {
    if (!selectedUserId) return;
    const base = emptyConfig(selectedUserId);
    setConfig(base);
    setSelectedTemplate('');
    getUserPermissionsFromFirebase(selectedUserId)
      .then((data) => {
        const next = data ? { user_id: selectedUserId, projects: data.projects || {}, functions: data.functions || {} } : base;
        setConfig(next);
        setSavedConfig(JSON.stringify({ p: next.projects, f: next.functions }));
      })
      .catch(console.error);
  }, [selectedUserId]);

  const dirty = savedConfig !== JSON.stringify({ p: config.projects, f: config.functions });
  const selectedUser = users.find((u) => u.id === selectedUserId);
  const allTemplates: PermissionTemplate[] = useMemo(() => [...Object.values(PERMISSION_TEMPLATES), ...customTemplates], [customTemplates]);
  const summary = useMemo(() => summarizePermissions(config, catalog), [config, catalog]);

  const handleSave = async () => {
    if (!selectedUserId) return;
    setIsSaving(true);
    try {
      await saveUserPermissionsToFirebase(selectedUserId, config);
      setSavedConfig(JSON.stringify({ p: config.projects, f: config.functions }));
      showToast('ok', `Saved permissions for ${selectedUser?.name || selectedUserId}`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'Save failed');
    }
    setIsSaving(false);
  };

  const applyTemplate = (t: PermissionTemplate) => {
    // ธงล็อกอินได้ทีละเครื่องเป็นข้อจำกัดรายบัญชี ไม่ใช่ส่วนของ template — ใช้ template แล้วต้องไม่ทำธงที่เปิดไว้หาย
    setConfig((prev) => ({ ...prev, functions: { ...t.functions, ...(isSingleDeviceConfig(prev) && t.functions[SINGLE_DEVICE_FUNCTION] === undefined ? { [SINGLE_DEVICE_FUNCTION]: true } : {}) }, ...(t.projects && Object.keys(t.projects).length ? { projects: JSON.parse(JSON.stringify(t.projects)) } : {}) }));
    setSelectedTemplate(t.name);
  };

  const toggleFunction = (fnId: string) => setConfig((prev) => ({ ...prev, functions: { ...prev.functions, [fnId]: !prev.functions[fnId] } }));
  const readOnly = isReadOnlyConfig(config);
  const singleDevice = isSingleDeviceConfig(config);
  const setGroup = (group: string, value: boolean) => setConfig((prev) => {
    const functions = { ...prev.functions };
    for (const f of ALL_FUNCTIONS) if (f.group === group) functions[f.id] = value;
    return { ...prev, functions };
  });
  const projectEnabled = (id: string) => config.projects[id]?.enabled !== false;
  const toggleProject = (id: string) => setConfig((prev) => ({ ...prev, projects: { ...prev.projects, [id]: { buildings: {}, ...prev.projects[id], enabled: !(prev.projects[id]?.enabled !== false) } } }));
  const buildingEnabled = (id: string, b: string) => config.projects[id]?.buildings?.[b] !== false;
  const toggleBuilding = (id: string, b: string) => setConfig((prev) => {
    const cur = prev.projects[id] || { enabled: true, buildings: {} };
    return { ...prev, projects: { ...prev.projects, [id]: { ...cur, buildings: { ...(cur.buildings || {}), [b]: !(cur.buildings?.[b] !== false) } } } };
  });
  const setAllProjects = (value: boolean) => setConfig((prev) => {
    const projects = { ...prev.projects };
    for (const c of catalog) projects[c.id] = { buildings: {}, ...projects[c.id], enabled: value };
    return { ...prev, projects };
  });

  const copyFromUser = async () => {
    if (!copyFrom) return;
    const data = await getUserPermissionsFromFirebase(copyFrom);
    if (!data) { showToast('error', 'That user has no saved permissions yet'); return; }
    setConfig((prev) => ({ ...prev, projects: data.projects || {}, functions: data.functions || {} }));
    setSelectedTemplate('');
    showToast('ok', `Copied permissions from ${users.find((u) => u.id === copyFrom)?.name || copyFrom} — press Save to apply`);
  };
  const bulkApply = async () => {
    const ids = [...bulkTargets].filter((id) => id !== selectedUserId);
    if (!ids.length) return;
    if (!window.confirm(`Apply the current permission set to ${ids.length} user(s)? This replaces their existing permissions.`)) return;
    try {
      const r = await bulkSaveUserPermissions(ids, config);
      showToast('ok', r.message);
      setBulkTargets(new Set());
    } catch (e) { showToast('error', e instanceof Error ? e.message : 'Bulk assign failed'); }
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ user_id: selectedUserId, projects: config.projects, functions: config.functions }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `permissions-${selectedUserId || 'user'}.json`; a.click(); URL.revokeObjectURL(a.href);
  };
  const importJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || (!parsed.functions && !parsed.projects)) throw new Error('File must contain "functions" and/or "projects"');
      setConfig((prev) => ({ ...prev, projects: parsed.projects || prev.projects, functions: parsed.functions || prev.functions }));
      setSelectedTemplate('');
      showToast('ok', `Loaded ${file.name} — press Save to apply`);
    } catch (e) { showToast('error', e instanceof Error ? e.message : 'Invalid file'); }
  };
  const saveTemplate = async () => {
    const name = tplName.trim();
    if (!name) { showToast('error', 'Template name required'); return; }
    if (PERMISSION_TEMPLATES[name]) { showToast('error', 'That name is a built-in template — choose another'); return; }
    try {
      await saveCustomTemplate({ name, description: tplDesc.trim(), functions: config.functions, ...(tplWithProjects ? { projects: config.projects } : {}) });
      setCustomTemplates(await listCustomTemplates());
      setTplName(''); setTplDesc(''); setSelectedTemplate(name);
      showToast('ok', `Template "${name}" saved`);
    } catch (e) { showToast('error', e instanceof Error ? e.message : 'Save template failed'); }
  };
  const removeTemplate = async (t: PermissionTemplate) => {
    if (!t.id || !window.confirm(`Delete template "${t.name}"?`)) return;
    try { await deleteCustomTemplate(t.id); setCustomTemplates(await listCustomTemplates()); if (selectedTemplate === t.name) setSelectedTemplate(''); showToast('ok', 'Template deleted'); }
    catch (e) { showToast('error', e instanceof Error ? e.message : 'Delete failed'); }
  };

  const filteredUsers = users.filter((u) => u.name?.toLowerCase().includes(searchQuery.toLowerCase()) || u.id.toLowerCase().includes(searchQuery.toLowerCase()));
  const fnFilter = fnSearch.trim().toLowerCase();
  const groupedFunctions = FUNCTION_GROUPS.map((g) => ({ group: g, fns: ALL_FUNCTIONS.filter((f) => f.group === g && (!fnFilter || f.label.toLowerCase().includes(fnFilter) || f.id.includes(fnFilter) || f.desc.toLowerCase().includes(fnFilter))) })).filter((g) => g.fns.length);
  const roleBadge = (u: SaleUser) => u.isAdmin ? 'bg-purple-100 text-purple-700' : u.isAgency ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600';

  /**
   * บันทึกบัญชี — API /api/users เป็นการแทนที่รายชื่อทั้งชุด ผู้ใช้ที่ไม่ได้ส่งไปจะถูกลบ
   * จึงต้องส่ง users ทั้งหมดเสมอ แล้วแทนที่เฉพาะคนที่แก้
   */
  const saveAccount = async () => {
    const id = String(acct.id ?? '').trim().toLowerCase();
    const name = String(acct.name ?? '').trim();
    if (!id || !name) { showToast('error', 'ต้องมีทั้ง ID และชื่อที่แสดง'); return; }
    const pw = String(acct.password ?? '');
    if (pw && pw.length < 8) { showToast('error', 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร'); return; }
    if (creating && users.some((u) => u.id.toLowerCase() === id)) { showToast('error', `มีผู้ใช้ "${id}" อยู่แล้ว`); return; }

    setAcctSaving(true);
    try {
      const row = { id, name, isAdmin: !!acct.isAdmin, isAgency: !!acct.isAgency, ...(acct.agencyCode !== undefined ? { agencyCode: String(acct.agencyCode ?? '').trim() || null } : {}), ...(pw ? { password: pw } : {}) } as SaleUser;
      const next = creating ? [...users, row] : users.map((u) => (u.id === acct.id ? { ...u, ...row } : u));
      await saveSalesUsers(next);
      const fresh = await getSalesUsers();
      setUsers(fresh);
      setCreating(false);
      setSelectedUserId(id);
      showToast('ok', creating ? `เพิ่มผู้ใช้ "${name}" แล้ว` : `บันทึกบัญชี "${name}" แล้ว`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'บันทึกบัญชีไม่สำเร็จ');
    } finally {
      setAcctSaving(false);
    }
  };

  const deleteAccount = async () => {
    const u = users.find((x) => x.id === selectedUserId);
    if (!u) return;
    if (!confirm(`ลบผู้ใช้ "${u.name}" (${u.id}) ออกจากระบบ?\n\nสิทธิ์ของผู้ใช้นี้จะถูกลบไปด้วย และกู้คืนไม่ได้`)) return;
    setAcctSaving(true);
    try {
      await saveSalesUsers(users.filter((x) => x.id !== u.id));
      const fresh = await getSalesUsers();
      setUsers(fresh);
      setSelectedUserId(fresh[0]?.id ?? '');
      showToast('ok', `ลบผู้ใช้ "${u.name}" แล้ว`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'ลบผู้ใช้ไม่สำเร็จ');
    } finally {
      setAcctSaving(false);
    }
  };

  /**
   * ระงับ / เปิดบัญชีเอเจนซี่คืน (C-01) — แยกจากการบันทึกบัญชี เพราะมีผลทันที
   * ระงับแล้วบัญชีถูกเตะออกและล็อกอินไม่ได้ ข้อมูลใบเสนอราคา คำขอส่วนลด และสิทธิ์ยังอยู่ครบ
   */
  const toggleSuspension = async () => {
    const u = users.find((x) => x.id === selectedUserId);
    if (!u) return;
    const suspending = !u.suspendedAt;
    let reason = '';
    if (suspending) {
      const input = prompt(`ระงับบัญชี "${u.name}" (${u.id}) ชั่วคราว?\n\nบัญชีจะถูกออกจากระบบทันทีและล็อกอินไม่ได้จนกว่าจะเปิดคืน ข้อมูลเดิมยังอยู่ครบ\n\nเหตุผล (บังคับ):`);
      if (input === null) return;
      reason = input.trim();
      if (!reason) { showToast('error', 'ต้องใส่เหตุผลการระงับ'); return; }
    } else if (!confirm(`เปิดบัญชี "${u.name}" (${u.id}) คืน?\n\nบัญชีจะล็อกอินได้ทันที`)) return;
    setAcctSaving(true);
    try {
      await apiFetch(`/api/users/${encodeURIComponent(u.id)}/${suspending ? 'suspend' : 'reactivate'}`, { method: 'POST', body: JSON.stringify(suspending ? { reason } : {}) });
      setUsers(await getSalesUsers());
      showToast('ok', suspending ? `ระงับบัญชี "${u.name}" แล้ว` : `เปิดบัญชี "${u.name}" คืนแล้ว`);
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : 'ทำรายการไม่สำเร็จ');
    } finally {
      setAcctSaving(false);
    }
  };

  const startCreate = () => {
    setCreating(true);
    setActiveTab('Account');
    setAcct({ id: '', name: '', password: '', isAdmin: false, isAgency: false });
    setShowPw(true);
  };

  const cancelCreate = () => {
    setCreating(false);
    const u = users.find((x) => x.id === selectedUserId);
    setAcct(u ? { id: u.id, name: u.name, isAdmin: u.isAdmin, isAgency: u.isAgency, agencyCode: u.agencyCode, password: '' } : {});
  };

  return (
    <div className={`flex flex-col h-full bg-slate-50 ${onClose ? 'fixed inset-0 z-[1000] p-4 lg:p-8 bg-slate-900/60 backdrop-blur-sm' : ''}`}>
      <div className={`flex flex-col flex-1 overflow-hidden bg-white ${onClose ? 'rounded-[2rem] shadow-2xl mx-auto w-full max-w-7xl' : ''}`}>
        {/* HEADER */}
        <div className="bg-slate-950 p-5 sm:p-6 flex items-center justify-between flex-shrink-0 gap-3">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 bg-amber-400 rounded-2xl flex items-center justify-center shadow-lg shrink-0"><ShieldAlert className="text-slate-950" size={24} /></div>
            <div className="min-w-0">
              <h2 className="text-xl sm:text-2xl font-black text-white uppercase tracking-wider">Users &amp; Permissions</h2>
              <p className="text-amber-400 font-bold text-[11px] uppercase tracking-widest mt-1 truncate">
                {selectedUser ? <>Editing <span className="text-white">{selectedUser.name}</span> · {summary.functions}/{summary.totalFunctions} functions · {summary.projects.filter((p) => p.access).length}/{summary.projects.length || '–'} projects{selectedUser.isAdmin && <span className="ml-2 text-purple-300">(Admin: all functions always allowed)</span>}{summary.readOnly && <span className="ml-2 text-amber-300">(Audit: ดูอย่างเดียว แก้ไขไม่ได้)</span>}{summary.singleDevice && <span className="ml-2 text-sky-300">(ล็อกอินได้ทีละเครื่อง)</span>}</> : 'Manage user access and rights'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {dirty && <span className="hidden sm:inline text-[10px] font-black uppercase tracking-wider text-amber-300">Unsaved changes</span>}
            <button onClick={handleSave} disabled={isSaving || !selectedUserId || !dirty} className={`px-5 py-2 rounded-xl font-black shadow-lg flex items-center gap-2 transition-all ${isSaving || !selectedUserId || !dirty ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'text-slate-900 bg-amber-400 hover:bg-amber-500'}`}>
              {isSaving ? <span className="animate-pulse">Saving...</span> : <><Save size={18} /> Save</>}
            </button>
            {onClose && <button onClick={onClose} className="w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white"><X size={20} /></button>}
          </div>
        </div>

        {toast && <div className={`px-6 py-2 text-xs font-bold ${toast.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{toast.text}</div>}

        <div className="flex flex-1 overflow-hidden">
          {/* USERS */}
          <div className="w-64 bg-slate-50 border-r border-slate-200 flex-col hidden md:flex">
            <div className="p-3 border-b border-slate-200 space-y-2">
              {canManageUsers && (
                <button onClick={startCreate} className="w-full flex items-center justify-center gap-2 bg-slate-900 text-white px-3 py-2 rounded-lg font-bold text-xs hover:bg-slate-800 transition-colors">
                  <Plus size={14} /> Add User
                </button>
              )}
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" placeholder="Search users..." className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredUsers.map((user) => (
                <button key={user.id} onClick={() => { setCreating(false); setSelectedUserId(user.id); }} className={`w-full flex items-center gap-3 p-2.5 rounded-xl transition-all text-left ${selectedUserId === user.id ? 'bg-amber-100/60 border border-amber-200 shadow-sm' : 'hover:bg-slate-100 border border-transparent'}`}>
                  <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${selectedUserId === user.id ? 'bg-amber-400 text-amber-950' : 'bg-slate-200 text-slate-500'}`}><UserIcon size={16} /></div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{user.name}</div>
                    <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                      <span className="truncate max-w-[80px]">{user.id}</span>
                      <span className={`px-1.5 py-0.5 rounded ${roleBadge(user)}`}>{user.isAdmin ? 'Admin' : user.isAgency ? 'Agency' : 'Sale'}</span>
                      {user.suspendedAt && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Suspended</span>}
                    </div>
                  </div>
                </button>
              ))}
              {filteredUsers.length === 0 && <div className="text-center p-4 text-sm text-slate-400 font-bold">No users found.</div>}
            </div>
          </div>

          {/* TABS + TEMPLATES */}
          <div className="w-56 bg-slate-50 border-r border-slate-200 p-3 flex-col gap-1 overflow-y-auto hidden lg:flex">
            <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-1 ml-2">Configuration</div>
            {TABS.map((tab) => (
              <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`text-left px-4 py-2.5 rounded-xl font-bold text-sm transition-all ${activeTab === tab.id ? 'bg-slate-900 text-white shadow-md' : 'text-slate-600 hover:bg-slate-200'}`}>
                {tab.label}
                <div className={`text-[10px] font-medium ${activeTab === tab.id ? 'text-slate-300' : 'text-slate-400'}`}>{tab.hint}</div>
              </button>
            ))}
            <div className="mt-6">
              <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-1 ml-2 flex items-center gap-1"><Sparkles size={11} /> Templates</div>
              <div className="space-y-0.5">
                {allTemplates.map((t) => (
                  <div key={t.name} className="flex items-center group">
                    <button onClick={() => applyTemplate(t)} title={t.description} className={`flex-1 text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all truncate ${selectedTemplate === t.name ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'text-slate-600 hover:bg-slate-100'}`}>
                      {t.name}{t.custom && <span className="ml-1 text-[9px] font-black uppercase text-sky-600">custom</span>}
                    </button>
                    {t.custom && <button onClick={() => removeTemplate(t)} className="p-1 text-slate-300 hover:text-rose-600 opacity-0 group-hover:opacity-100" title="Delete template"><Trash2 size={12} /></button>}
                  </div>
                ))}
              </div>
              {selectedTemplate && <p className="mt-2 mx-2 text-[10px] text-slate-500 leading-snug">{allTemplates.find((t) => t.name === selectedTemplate)?.description}</p>}
              <p className="mt-2 mx-2 text-[10px] text-slate-400 leading-snug">Applying a template replaces the function list (and project scope if the template has one). Save your own in Advanced.</p>
            </div>
          </div>

          {/* CONTENT */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white relative">
            {/* มือถือ: ไม่มีคอลัมน์รายชื่อผู้ใช้ (ซ่อนที่ < md) จึงต้องมีตัวเลือกผู้ใช้ตรงนี้ ไม่งั้นเห็นแต่บัญชีที่ล็อกอินอยู่ */}
            <div className="md:hidden mb-4 space-y-2" data-testid="mobile-user-picker">
              <label htmlFor="mobile-user-select" className="block text-[11px] font-black uppercase tracking-wider text-slate-500">ผู้ใช้ ({users.length})</label>
              <div className="flex gap-2">
                <select
                  id="mobile-user-select"
                  value={creating ? '' : selectedUserId}
                  onChange={(e) => { setCreating(false); setSelectedUserId(e.target.value); }}
                  className="flex-1 min-w-0 px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-amber-400"
                >
                  {creating && <option value="">(ผู้ใช้ใหม่)</option>}
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} · {u.id} · {u.isAdmin ? 'Admin' : u.isAgency ? 'Agency' : 'Sale'}</option>
                  ))}
                </select>
                {canManageUsers && (
                  <button type="button" onClick={startCreate} className="shrink-0 flex items-center gap-1.5 bg-slate-900 text-white px-3 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-800">
                    <Plus size={14} /> Add
                  </button>
                )}
              </div>
            </div>
            {/* mobile tabs */}
            <div className="flex lg:hidden gap-2 mb-4 overflow-x-auto">
              {TABS.map((tab) => <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${activeTab === tab.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{tab.label}</button>)}
            </div>
            {!selectedUserId && !creating ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400"><Users size={48} className="mb-4 opacity-20" /><p className="font-bold">เลือกผู้ใช้จากรายการเพื่อแก้ไขบัญชีและสิทธิ์</p></div>
            ) : (
              <>
                {activeTab === 'Account' && canManageUsers && (
                  <div className="max-w-2xl space-y-5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center"><UserCog size={18} /></div>
                      <div>
                        <h3 className="font-black text-slate-900 text-lg">{creating ? 'เพิ่มผู้ใช้ใหม่' : 'ข้อมูลบัญชี'}</h3>
                        <p className="text-xs text-slate-500">{creating ? 'ตั้ง ID ชื่อ และรหัสผ่านเริ่มต้น' : 'แก้ชื่อ รหัสผ่าน และบทบาทของผู้ใช้นี้'}</p>
                      </div>
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">ID / Username</span>
                        <input type="text" value={acct.id ?? ''} disabled={!creating}
                          onChange={(e) => setAcct({ ...acct, id: e.target.value })}
                          placeholder="เช่น somchai"
                          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400 disabled:bg-slate-50 disabled:text-slate-400" />
                        {!creating && <span className="text-[10px] text-slate-400">เปลี่ยน ID ไม่ได้หลังสร้างแล้ว</span>}
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">ชื่อที่แสดง</span>
                        <input type="text" value={acct.name ?? ''}
                          onChange={(e) => setAcct({ ...acct, name: e.target.value })}
                          placeholder="ชื่อ-นามสกุล"
                          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400" />
                      </label>

                      <label className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">รหัสผ่าน</span>
                        <div className="relative">
                          <input type={showPw ? 'text' : 'password'} value={acct.password ?? ''}
                            onChange={(e) => setAcct({ ...acct, password: e.target.value })}
                            placeholder={creating ? 'อย่างน้อย 8 ตัวอักษร' : 'เว้นว่าง = ไม่เปลี่ยนรหัสผ่านเดิม'}
                            className="w-full h-10 px-3 pr-10 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400" />
                          <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700" aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}>
                            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        <span className="text-[10px] text-slate-400">ระบบไม่ส่งรหัสผ่านเดิมกลับมาแสดง — กรอกเฉพาะตอนต้องการตั้งใหม่</span>
                      </label>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">บทบาท</div>
                      <label className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-sm text-slate-900">Admin</div>
                          <div className="text-[11px] text-slate-500">ผ่านทุกฟังก์ชันเสมอ ไม่ต้องตั้งสิทธิ์รายข้อ</div>
                        </div>
                        <Toggle checked={!!acct.isAdmin} onChange={() => setAcct({ ...acct, isAdmin: !acct.isAdmin })} label="Admin" />
                      </label>
                      <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <div className="font-bold text-sm text-slate-900">Agency</div>
                          <div className="text-[11px] text-slate-500">เห็นเฉพาะโครงการที่ได้รับมอบหมาย</div>
                        </div>
                        <Toggle checked={!!acct.isAgency} onChange={() => setAcct({ ...acct, isAgency: !acct.isAgency })} label="Agency" />
                      </label>
                      {acct.isAgency && (
                        <label className="block pt-3 border-t border-slate-100">
                          <div className="font-bold text-sm text-slate-900">รหัสเอเจนซี่ (Agency Care)</div>
                          <div className="text-[11px] text-slate-500 mb-1.5">Agency.code ใน Agency Care — ผูกบัญชีนี้กับทะเบียนเอเจนซี่เพื่อเข้า Marketing Materials ผ่านการล็อกอินครั้งเดียว · เฉพาะ Admin ตั้งได้ · เว้นว่าง = ยังไม่ผูก</div>
                          <input value={acct.agencyCode ?? ''} onChange={(e) => setAcct({ ...acct, agencyCode: e.target.value })} maxLength={64}
                            placeholder="เช่น AG-0123" className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                        </label>
                      )}
                    </div>

                    {!creating && selectedUser?.isAgency && !selectedUser.isAdmin && (selectedUser.suspendedAt || canSuspend) && (
                      <div className={`rounded-2xl border p-4 flex flex-wrap items-center gap-3 ${selectedUser.suspendedAt ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
                        <div className="flex-1 min-w-[220px]">
                          <div className="font-bold text-sm text-slate-900">สถานะบัญชี: {selectedUser.suspendedAt ? <span className="text-rose-700">ถูกระงับ</span> : <span className="text-emerald-700">ใช้งานได้</span>}</div>
                          <div className="text-[11px] text-slate-500">
                            {selectedUser.suspendedAt
                              ? <>ระงับเมื่อ {new Date(selectedUser.suspendedAt).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}{selectedUser.suspendReason ? <> · เหตุผล: {selectedUser.suspendReason}</> : null}</>
                              : 'ระงับชั่วคราวได้โดยไม่ลบข้อมูล — ล็อกอินไม่ได้จนกว่าจะเปิดคืน · เฉพาะ Admin'}
                          </div>
                        </div>
                        {canSuspend && (
                          <button onClick={toggleSuspension} disabled={acctSaving}
                            className={`px-4 py-2 rounded-xl font-bold text-sm disabled:opacity-50 flex items-center gap-2 ${selectedUser.suspendedAt ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'text-rose-700 border border-rose-200 hover:bg-rose-50'}`}>
                            {selectedUser.suspendedAt ? <><CircleCheck size={15} /> เปิดบัญชีคืน</> : <><Ban size={15} /> ระงับบัญชี</>}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button onClick={saveAccount} disabled={acctSaving}
                        className="px-5 py-2.5 rounded-xl font-black text-sm bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2">
                        <Save size={16} /> {acctSaving ? 'กำลังบันทึก…' : creating ? 'สร้างผู้ใช้' : 'บันทึกบัญชี'}
                      </button>
                      {creating ? (
                        <button onClick={cancelCreate} disabled={acctSaving} className="px-4 py-2.5 rounded-xl font-bold text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50">ยกเลิก</button>
                      ) : (
                        <button onClick={deleteAccount} disabled={acctSaving}
                          className="px-4 py-2.5 rounded-xl font-bold text-sm text-rose-600 hover:bg-rose-50 disabled:opacity-50 flex items-center gap-2">
                          <Trash2 size={15} /> ลบผู้ใช้
                        </button>
                      )}
                      <span className="text-[11px] text-slate-400">ปุ่ม Save ด้านบนใช้บันทึก<strong>สิทธิ์</strong> ส่วนปุ่มนี้บันทึก<strong>บัญชี</strong> แยกกัน</span>
                    </div>
                  </div>
                )}

                {activeTab === 'Projects' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-black text-slate-900 mb-1">Project & Building Access</h3>
                        <p className="text-sm text-slate-500 font-medium">โครงการและตึกที่ผู้ใช้เห็นได้ — รายการมาจากห้องที่มีในระบบจริง โครงการที่ไม่ได้ตั้งค่า = เห็นได้</p>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => setAllProjects(true)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:border-slate-900">Allow all</button>
                        <button onClick={() => setAllProjects(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:border-slate-900">Deny all</button>
                      </div>
                    </div>
                    {catalog.length === 0 && <p className="text-sm text-slate-400">Loading projects…</p>}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {catalog.map((proj) => {
                        const enabled = projectEnabled(proj.id);
                        const offBuildings = proj.buildings.filter((b) => !buildingEnabled(proj.id, b.name)).length;
                        return (
                          <div key={proj.id} className={`border rounded-2xl p-4 transition-all ${enabled ? 'border-amber-300 bg-amber-50/30' : 'border-slate-200 bg-slate-50'}`}>
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                <Toggle checked={enabled} onChange={() => toggleProject(proj.id)} label={`Access ${proj.label}`} />
                                <div className="min-w-0">
                                  <h4 className="text-sm font-black uppercase text-slate-900 tracking-wide truncate">{proj.label}</h4>
                                  <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{proj.rooms.toLocaleString()} units · {proj.buildings.length} building{proj.buildings.length === 1 ? '' : 's'}{enabled && offBuildings ? <span className="text-rose-500"> · {offBuildings} hidden</span> : ''}</div>
                                </div>
                              </div>
                              {!enabled && <span className="px-2 py-1 bg-slate-200 text-slate-600 rounded text-[10px] font-black uppercase shrink-0">No access</span>}
                            </div>
                            {enabled && proj.buildings.length > 0 && (
                              <div className="mt-3 flex flex-wrap gap-1.5">
                                {proj.buildings.map((b) => {
                                  const on = buildingEnabled(proj.id, b.name);
                                  return (
                                    <button key={b.name} onClick={() => toggleBuilding(proj.id, b.name)} title={`${b.rooms} units`} className={`px-2.5 py-1 rounded text-[11px] font-black border transition-all ${on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}`}>
                                      {b.name}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTab === 'Buildings' && (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-xl font-black text-slate-900 mb-1 flex items-center gap-2"><Building2 size={20} className="text-[#c9a84c]" /> Building Matrix</h3>
                      <p className="text-sm text-slate-500 font-medium">ภาพรวมทุกโครงการ × ตึก — คลิกช่องเพื่อเปิด/ปิดตึกนั้น (ตึกที่ปิดจะไม่แสดงในผังและตาราง)</p>
                    </div>
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="text-xs min-w-full">
                        <thead className="bg-slate-50"><tr><th className="text-left px-3 py-2 font-black uppercase text-slate-500 tracking-wider">Project</th><th className="px-3 py-2 font-black uppercase text-slate-500 tracking-wider">Access</th><th className="text-left px-3 py-2 font-black uppercase text-slate-500 tracking-wider">Buildings</th></tr></thead>
                        <tbody>
                          {catalog.map((proj) => {
                            const enabled = projectEnabled(proj.id);
                            return (
                              <tr key={proj.id} className="border-t border-slate-100 align-top">
                                <td className="px-3 py-2 font-bold text-slate-900 whitespace-nowrap">{proj.label}<div className="text-[10px] font-medium text-slate-400">{proj.rooms.toLocaleString()} units</div></td>
                                <td className="px-3 py-2 text-center"><Toggle checked={enabled} onChange={() => toggleProject(proj.id)} label={`Access ${proj.label}`} /></td>
                                <td className="px-3 py-2">
                                  <div className="flex flex-wrap gap-1">
                                    {proj.buildings.length === 0 && <span className="text-slate-400">—</span>}
                                    {proj.buildings.map((b) => {
                                      const on = enabled && buildingEnabled(proj.id, b.name);
                                      return <button key={b.name} disabled={!enabled} onClick={() => toggleBuilding(proj.id, b.name)} className={`px-2 py-0.5 rounded border font-bold ${!enabled ? 'opacity-40 cursor-not-allowed border-slate-200 text-slate-400' : on ? 'bg-emerald-50 border-emerald-300 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-600 line-through'}`}>{b.name} <span className="font-medium opacity-70">{b.rooms}</span></button>;
                                    })}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'Functions' && (
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-black text-slate-900 mb-1">Function Permissions</h3>
                        <p className="text-sm text-slate-500 font-medium">สิ่งที่ผู้ใช้ทำได้ — <span className="font-bold text-slate-700">UI</span> = ซ่อน/แสดงปุ่มและเมนู, <span className="font-bold text-slate-700">API</span> = เซิร์ฟเวอร์ตรวจสิทธิ์ด้วย (Admin ผ่านทุกข้อเสมอ)</p>
                      </div>
                      <div className="relative">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input value={fnSearch} onChange={(e) => setFnSearch(e.target.value)} placeholder="Filter functions…" className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs outline-none focus:border-amber-400" />
                      </div>
                    </div>

                    {/* โหมดตรวจสอบ (Audit) — ไม่ใช่ฟังก์ชันที่เพิ่มสิทธิ์ แต่เป็นข้อจำกัดที่ครอบทับทุกฟังก์ชันด้านล่าง */}
                    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${readOnly ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`}>
                      <Eye size={18} className={`mt-0.5 shrink-0 ${readOnly ? 'text-amber-600' : 'text-slate-400'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-black text-slate-900">โหมดตรวจสอบ (Audit) — ดูอย่างเดียว</div>
                        <div className="text-[11px] leading-snug text-slate-500">
                          เปิดแล้วผู้ใช้ยังเห็นทุกเมนูและทุกข้อมูลตามฟังก์ชันที่ติ๊กไว้ แต่เซิร์ฟเวอร์จะปฏิเสธทุกคำขอที่เขียนข้อมูล (สร้าง แก้ไข ลบ นำเข้า) ครอบทับทุกฟังก์ชัน แม้แต่บัญชี Admin
                        </div>
                        <div className="text-[9px] font-mono text-slate-300">{READ_ONLY_FUNCTION}</div>
                      </div>
                      <Toggle checked={readOnly} onChange={() => toggleFunction(READ_ONLY_FUNCTION)} label="โหมดตรวจสอบ (Audit)" />
                    </div>
                    {/* ล็อกอินได้ทีละเครื่อง — ข้อจำกัดรายบัญชี เปิดแล้วบัญชีนี้ใช้ได้พร้อมกันแค่เครื่องเดียว */}
                    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${singleDevice ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'}`}>
                      <MonitorSmartphone size={18} className={`mt-0.5 shrink-0 ${singleDevice ? 'text-sky-600' : 'text-slate-400'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-black text-slate-900">ล็อกอินได้ทีละเครื่อง — ป้องกันล็อกอินซ้ำ</div>
                        <div className="text-[11px] leading-snug text-slate-500">
                          เปิดแล้วเมื่อบัญชีนี้ล็อกอินจากเครื่องใหม่ เครื่องที่ล็อกอินค้างอยู่จะถูกเตะออกในคำขอถัดไป (ล็อกอินล่าสุดชนะ) ไม่ต้องให้ผู้ดูแลมาปลดล็อกเอง
                          ผู้ที่ล็อกอินอยู่แล้วหลายเครื่องจะต้องล็อกอินใหม่ทันทีหลังบันทึก และการล็อกอินที่เตะเครื่องเดิมออกจะถูกบันทึกไว้ใน Audit Log
                        </div>
                        <div className="text-[9px] font-mono text-slate-300">{SINGLE_DEVICE_FUNCTION}</div>
                      </div>
                      <Toggle checked={singleDevice} onChange={() => toggleFunction(SINGLE_DEVICE_FUNCTION)} label="ล็อกอินได้ทีละเครื่อง" />
                    </div>
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {groupedFunctions.map(({ group, fns }) => {
                        const on = fns.filter((f) => config.functions[f.id]).length;
                        return (
                          <div key={group} className="border border-slate-200 rounded-2xl p-4 bg-white shadow-sm">
                            <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-2">
                              <h4 className="text-sm font-black text-slate-900 uppercase tracking-widest">{group} <span className="text-slate-400 font-bold normal-case tracking-normal">{on}/{fns.length}</span></h4>
                              <div className="flex gap-1">
                                <button onClick={() => setGroup(group, true)} className="text-[10px] font-black uppercase text-emerald-700 hover:underline">All</button>
                                <span className="text-slate-300">·</span>
                                <button onClick={() => setGroup(group, false)} className="text-[10px] font-black uppercase text-rose-600 hover:underline">None</button>
                              </div>
                            </div>
                            <div className="space-y-1">
                              {fns.map((fn) => {
                                const isEnabled = !!config.functions[fn.id];
                                return (
                                  <label key={fn.id} className="flex items-start gap-3 p-2 hover:bg-slate-50 rounded-lg cursor-pointer">
                                    <div className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${isEnabled ? 'bg-amber-400 border-amber-400 text-slate-900' : 'border-slate-300 bg-white'}`}>{isEnabled && <Check size={14} strokeWidth={3} />}</div>
                                    <input type="checkbox" className="sr-only" checked={isEnabled} onChange={() => toggleFunction(fn.id)} aria-label={fn.label} />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className={`text-sm font-bold ${isEnabled ? 'text-slate-900' : 'text-slate-500'}`}>{fn.label}</span>
                                        {fn.enforced.map((e) => <span key={e} className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${e === 'api' ? 'bg-sky-50 text-sky-700' : 'bg-slate-100 text-slate-500'}`}>{e}</span>)}
                                      </div>
                                      <div className="text-[11px] text-slate-500 leading-snug">{fn.desc}</div>
                                      <div className="text-[9px] font-mono text-slate-300">{fn.id}</div>
                                    </div>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {summary.unknownFunctions.length > 0 && (
                      <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-start gap-2"><Info size={14} className="mt-0.5 shrink-0" /> Stored but no longer used: {summary.unknownFunctions.join(', ')} (ignored; removed on next save if you re-apply a template)</div>
                    )}
                  </div>
                )}

                {activeTab === 'Advanced' && (
                  <div className="space-y-6">
                    <div>
                      <h3 className="text-xl font-black text-slate-900 mb-1">Advanced</h3>
                      <p className="text-sm text-slate-500 font-medium">คัดลอกสิทธิ์ กำหนดให้หลายคน บันทึกเป็น template สำรอง/กู้คืน</p>
                    </div>
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      {/* summary */}
                      <div className="border border-slate-200 rounded-2xl p-4">
                        <h4 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2"><LayoutGrid size={16} className="text-[#c9a84c]" /> Effective permissions</h4>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {summary.byGroup.map((g) => <div key={g.group} className="flex justify-between border-b border-slate-100 py-1"><span className="font-bold text-slate-600">{g.group}</span><span className={`font-black ${g.enabled === g.total ? 'text-emerald-700' : g.enabled ? 'text-amber-700' : 'text-slate-400'}`}>{g.enabled}/{g.total}</span></div>)}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1">
                          {summary.projects.map((p) => <span key={p.id} className={`px-2 py-0.5 rounded text-[10px] font-bold ${p.access ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600 line-through'}`}>{p.label}{p.disabledBuildings.length ? ` (−${p.disabledBuildings.join(',')})` : ''}</span>)}
                        </div>
                      </div>
                      {/* copy from user */}
                      <div className="border border-slate-200 rounded-2xl p-4">
                        <h4 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2"><Copy size={16} className="text-[#c9a84c]" /> Copy from another user</h4>
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <select value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)} className="w-full appearance-none border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white">
                              <option value="">Select user…</option>
                              {users.filter((u) => u.id !== selectedUserId).map((u) => <option key={u.id} value={u.id}>{u.name} ({u.id})</option>)}
                            </select>
                            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          </div>
                          <button onClick={copyFromUser} disabled={!copyFrom} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold disabled:opacity-40">Copy</button>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-2">โหลดสิทธิ์ของผู้ใช้นั้นมาแทนค่าปัจจุบัน แล้วกด Save</p>
                      </div>
                      {/* bulk assign */}
                      <div className="border border-slate-200 rounded-2xl p-4">
                        <h4 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2"><Users size={16} className="text-[#c9a84c]" /> Assign to multiple users</h4>
                        <div className="max-h-44 overflow-y-auto border border-slate-100 rounded-lg p-2 space-y-1">
                          {users.filter((u) => u.id !== selectedUserId).map((u) => (
                            <label key={u.id} className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                              <input type="checkbox" checked={bulkTargets.has(u.id)} onChange={() => setBulkTargets((prev) => { const n = new Set(prev); n.has(u.id) ? n.delete(u.id) : n.add(u.id); return n; })} />
                              {u.name} <span className="text-slate-400 font-medium">{u.id}</span> <span className={`px-1.5 py-0.5 rounded text-[9px] uppercase ${roleBadge(u)}`}>{u.isAdmin ? 'Admin' : u.isAgency ? 'Agency' : 'Sale'}</span>
                            </label>
                          ))}
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <button onClick={() => setBulkTargets(new Set(users.filter((u) => u.id !== selectedUserId && !u.isAdmin).map((u) => u.id)))} className="text-[10px] font-black uppercase text-slate-500 hover:underline">Select all non-admin</button>
                          <button onClick={bulkApply} disabled={bulkTargets.size === 0} className="px-4 py-2 rounded-lg bg-amber-400 text-slate-900 text-xs font-black disabled:opacity-40">Apply current set to {bulkTargets.size} user{bulkTargets.size === 1 ? '' : 's'}</button>
                        </div>
                      </div>
                      {/* save as template */}
                      <div className="border border-slate-200 rounded-2xl p-4">
                        <h4 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2"><Sparkles size={16} className="text-[#c9a84c]" /> Save current set as template</h4>
                        <div className="space-y-2">
                          <input value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="Template name (e.g. Marina Sales)" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm" />
                          <input value={tplDesc} onChange={(e) => setTplDesc(e.target.value)} placeholder="Description" className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm" />
                          <label className="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={tplWithProjects} onChange={(e) => setTplWithProjects(e.target.checked)} /> Include project / building scope</label>
                          <button onClick={saveTemplate} disabled={!tplName.trim()} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-bold disabled:opacity-40">Save template</button>
                        </div>
                      </div>
                      {/* backup */}
                      <div className="border border-slate-200 rounded-2xl p-4 xl:col-span-2">
                        <h4 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2"><Download size={16} className="text-[#c9a84c]" /> Backup / restore</h4>
                        <div className="flex flex-wrap gap-2">
                          <button onClick={exportJson} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:border-slate-900 flex items-center gap-1.5"><Download size={13} /> Export JSON</button>
                          <label className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:border-slate-900 flex items-center gap-1.5 cursor-pointer"><Upload size={13} /> Import JSON<input type="file" accept=".json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.currentTarget.value = ''; }} /></label>
                          <button onClick={() => { setConfig(emptyConfig(selectedUserId)); setSelectedTemplate(''); }} className="px-4 py-2 rounded-lg border border-rose-200 text-xs font-bold text-rose-600 hover:bg-rose-50 flex items-center gap-1.5"><RotateCcw size={13} /> Reset (no functions, all projects)</button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* FOOTER */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 flex items-center justify-between flex-shrink-0 text-xs">
          <div className="text-slate-500 font-medium">{catalog.length} projects · {ALL_FUNCTIONS.length} functions · {allTemplates.length} templates ({customTemplates.length} custom)</div>
          {onClose && <button onClick={onClose} className="px-5 py-2 rounded-xl font-bold text-slate-600 hover:bg-slate-200">Close</button>}
        </div>
      </div>
    </div>
  );
};
