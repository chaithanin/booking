import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import { ShieldAlert, X, Save, Copy, Users, Check, Search, User as UserIcon, Download, Upload, Trash2, Info, RotateCcw, Building2, LayoutGrid, Sparkles, ChevronDown, Eye, EyeOff, Plus, UserCog, MonitorSmartphone, Ban, CircleCheck } from 'lucide-react';
import {
  ALL_FUNCTIONS, FUNCTION_GROUPS, PERMISSION_TEMPLATES, UserPermissionConfig, PermissionTemplate, ProjectCatalogEntry,
  buildProjectCatalog, getUserPermissionsFromFirebase, saveUserPermissionsToFirebase, bulkSaveUserPermissions,
  listCustomTemplates, saveCustomTemplate, deleteCustomTemplate, summarizePermissions, READ_ONLY_FUNCTION, isReadOnlyConfig, SINGLE_DEVICE_FUNCTION, isSingleDeviceConfig,
} from '../services/userPermission';
import { getSalesUsers, saveSalesUsers, setUserAvatar } from '../constants/sales';
import { fetchRooms } from '../services/api';
import { SaleUser } from '../types';
import { UserAvatar } from './UserAvatar';
import { AvatarEditor } from './AvatarEditor';
import { USER_GROUPS, countUserGroups, filterUsers, type UserGroupFilter } from '../lib/userGroups';
import { parseContact, CONTACT_LIMITS, missingAgencyContact, agencyContactError } from '../lib/userContact';
import { useT } from '../i18n';
import { functionDesc, templateDesc } from '../lib/permissionText';

interface UserPermissionManagerProps {
  onClose?: () => void;
  userId?: string;
  /** ผู้ใช้ปัจจุบันมีสิทธิ์ admin.users หรือไม่ — คุมแท็บ Account และปุ่มเพิ่ม/ลบผู้ใช้ */
  canManageUsers?: boolean;
  /** ผู้ใช้ปัจจุบันเป็น Admin — คุมปุ่มระงับ/เปิดบัญชีเอเจนซี่ (เซิร์ฟเวอร์ตรวจซ้ำ) */
  canSuspend?: boolean;
}

/** ค่าตั้งต้นของฟอร์มบัญชีจากผู้ใช้ที่เลือก (ไม่มีรหัสผ่าน — เซิร์ฟเวอร์ไม่ส่งมา) */
const acctFromUser = (u: SaleUser): Partial<SaleUser> => ({ id: u.id, name: u.name, isAdmin: u.isAdmin, isAgency: u.isAgency, agencyCode: u.agencyCode, agencyName: u.agencyName ?? '', phone: u.phone ?? '', email: u.email ?? '', password: '' });

type Tab = 'Account' | 'Projects' | 'Functions' | 'Buildings' | 'Advanced';
const ALL_TABS: { id: Tab; label: string; hint: string; hintEn: string; needsUserAdmin?: boolean }[] = [
  { id: 'Account', label: 'Account', hint: 'ชื่อ รหัสผ่าน ติดต่อ บทบาท', hintEn: 'Name, contact, password, role', needsUserAdmin: true },
  { id: 'Projects', label: 'Projects', hint: 'โครงการที่เห็นได้', hintEn: 'Visible projects' },
  { id: 'Functions', label: 'Functions', hint: 'สิ่งที่ทำได้', hintEn: 'What they can do' },
  { id: 'Buildings', label: 'Buildings', hint: 'ตึกรายโครงการ', hintEn: 'Buildings per project' },
  { id: 'Advanced', label: 'Advanced', hint: 'คัดลอก / กำหนดหลายคน / สำรอง', hintEn: 'Copy / bulk assign / backup' },
];

const emptyConfig = (userId: string): UserPermissionConfig => ({ user_id: userId, projects: {}, functions: {} });

const Toggle: React.FC<{ checked: boolean; onChange: () => void; label?: string }> = ({ checked, onChange, label }) => (
  <label className="relative inline-flex items-center cursor-pointer" title={label}>
    <input type="checkbox" className="sr-only peer" checked={checked} onChange={onChange} aria-label={label} />
    <div className="w-11 h-6 bg-slate-300 rounded-full peer peer-checked:bg-amber-400 after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
  </label>
);

export const UserPermissionManager: React.FC<UserPermissionManagerProps> = ({ onClose, userId, canManageUsers = false, canSuspend = false }) => {
  const { lang, bi } = useT();
  const TABS = useMemo(() => ALL_TABS.filter((t) => !t.needsUserAdmin || canManageUsers), [canManageUsers]);
  const [activeTab, setActiveTab] = useState<Tab>(canManageUsers ? 'Account' : 'Projects');
  const [users, setUsers] = useState<SaleUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>(userId || '');
  const [searchQuery, setSearchQuery] = useState('');
  // แยกรายชื่อ พนักงาน / Agency / Admin (เดิมรวมในรายการเดียว แยกกันแค่ป้ายสี)
  const [userGroup, setUserGroup] = useState<UserGroupFilter>('all');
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
    setAcct(u ? acctFromUser(u) : {});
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

  const filteredUsers = filterUsers(users, userGroup, searchQuery);
  const groupCounts = countUserGroups(users);
  const fnFilter = fnSearch.trim().toLowerCase();
  const groupedFunctions = FUNCTION_GROUPS.map((g) => ({ group: g, fns: ALL_FUNCTIONS.filter((f) => f.group === g && (!fnFilter || f.label.toLowerCase().includes(fnFilter) || f.id.includes(fnFilter) || f.desc.toLowerCase().includes(fnFilter))) })).filter((g) => g.fns.length);
  /** เปลี่ยนกลุ่มแล้วย้ายการเลือกไปคนแรกของกลุ่มนั้น (ไม่งั้นแผงขวายังแก้ไขคนจากกลุ่มอื่นค้างอยู่) */
  const selectGroup = (g: UserGroupFilter) => {
    setUserGroup(g);
    if (creating) return;
    const inGroup = filterUsers(users, g, '');
    if (inGroup.length && !inGroup.some((u) => u.id === selectedUserId)) setSelectedUserId(inGroup[0].id);
  };

  const groupChips = (
    <div className="flex gap-1" role="tablist" aria-label={bi('กลุ่มผู้ใช้', 'User groups')}>
      {USER_GROUPS.map((g) => (
        <button
          key={g.id}
          type="button"
          role="tab"
          aria-selected={userGroup === g.id}
          onClick={() => selectGroup(g.id)}
          className={`flex-1 min-w-0 px-1.5 py-1.5 rounded-lg text-[11px] font-black leading-tight transition-colors ${userGroup === g.id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-500 hover:border-slate-400'}`}
        >
          {lang === 'th' ? g.label : g.labelEn}
          <span className={`ml-1 font-bold ${userGroup === g.id ? 'text-amber-300' : 'text-slate-400'}`}>{groupCounts[g.id]}</span>
        </button>
      ))}
    </div>
  );
  const roleBadge = (u: SaleUser) => u.isAdmin ? 'bg-purple-100 text-purple-700' : u.isAgency ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600';

  // บัญชี Agency ต้องมีข้อมูลติดต่อครบ — ช่องที่ยังว่างขึ้นกรอบแดงระหว่างกรอก
  const agencyRequired = !!acct.isAgency && !acct.isAdmin;
  const missingNow = missingAgencyContact({ isAgency: acct.isAgency, isAdmin: acct.isAdmin, agencyName: acct.agencyName, phone: acct.phone, email: acct.email });

  /**
   * บันทึกบัญชี — API /api/users เป็นการแทนที่รายชื่อทั้งชุด ผู้ใช้ที่ไม่ได้ส่งไปจะถูกลบ
   * จึงต้องส่ง users ทั้งหมดเสมอ แล้วแทนที่เฉพาะคนที่แก้
   */
  const saveAccount = async () => {
    const id = String(acct.id ?? '').trim().toLowerCase();
    const name = String(acct.name ?? '').trim();
    if (!id || !name) { showToast('error', bi('ต้องมีทั้ง ID และชื่อที่แสดง', 'Both an ID and a display name are required')); return; }
    const pw = String(acct.password ?? '');
    if (pw && pw.length < 8) { showToast('error', bi('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร', 'Password must be at least 8 characters')); return; }
    if (creating && users.some((u) => u.id.toLowerCase() === id)) { showToast('error', bi(`มีผู้ใช้ "${id}" อยู่แล้ว`, `User "${id}" already exists`)); return; }
    const contact = parseContact({ agencyName: acct.agencyName ?? '', phone: acct.phone ?? '', email: acct.email ?? '' });
    if (contact.ok === false) { showToast('error', contact.error); return; }
    // บัญชี Agency ต้องกรอกชื่อเอเจนซี่ เบอร์โทร และอีเมลให้ครบ (เซิร์ฟเวอร์ตรวจซ้ำอีกชั้น)
    const missing = missingAgencyContact({ isAgency: acct.isAgency, isAdmin: acct.isAdmin, ...contact.value });
    if (missing.length) { showToast('error', agencyContactError(missing)); return; }

    setAcctSaving(true);
    try {
      const row = { id, name, isAdmin: !!acct.isAdmin, isAgency: !!acct.isAgency, ...(acct.agencyCode !== undefined ? { agencyCode: String(acct.agencyCode ?? '').trim() || null } : {}), agencyName: contact.value.agencyName ?? null, phone: contact.value.phone ?? null, email: contact.value.email ?? null, ...(pw ? { password: pw } : {}) } as SaleUser;
      const next = creating ? [...users, row] : users.map((u) => (u.id === acct.id ? { ...u, ...row } : u));
      await saveSalesUsers(next);
      const fresh = await getSalesUsers();
      setUsers(fresh);
      setCreating(false);
      setSelectedUserId(id);
      showToast('ok', creating ? bi(`เพิ่มผู้ใช้ "${name}" แล้ว`, `Added user "${name}"`) : bi(`บันทึกบัญชี "${name}" แล้ว`, `Saved account "${name}"`));
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : bi('บันทึกบัญชีไม่สำเร็จ', 'Could not save the account'));
    } finally {
      setAcctSaving(false);
    }
  };

  const deleteAccount = async () => {
    const u = users.find((x) => x.id === selectedUserId);
    if (!u) return;
    if (!confirm(bi(`ลบผู้ใช้ "${u.name}" (${u.id}) ออกจากระบบ?\n\nสิทธิ์ของผู้ใช้นี้จะถูกลบไปด้วย และกู้คืนไม่ได้`, `Delete user "${u.name}" (${u.id}) from the system?\n\nThis user's permissions will be deleted too and cannot be recovered.`))) return;
    setAcctSaving(true);
    try {
      await saveSalesUsers(users.filter((x) => x.id !== u.id));
      const fresh = await getSalesUsers();
      setUsers(fresh);
      setSelectedUserId(fresh[0]?.id ?? '');
      showToast('ok', bi(`ลบผู้ใช้ "${u.name}" แล้ว`, `Deleted user "${u.name}"`));
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : bi('ลบผู้ใช้ไม่สำเร็จ', 'Could not delete the user'));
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
      const input = prompt(bi(`ระงับบัญชี "${u.name}" (${u.id}) ชั่วคราว?\n\nบัญชีจะถูกออกจากระบบทันทีและล็อกอินไม่ได้จนกว่าจะเปิดคืน ข้อมูลเดิมยังอยู่ครบ\n\nเหตุผล (บังคับ):`, `Suspend "${u.name}" (${u.id})?\n\nThe account is signed out at once and cannot log in until reactivated. Its data is kept.\n\nReason (required):`));
      if (input === null) return;
      reason = input.trim();
      if (!reason) { showToast('error', bi('ต้องใส่เหตุผลการระงับ', 'A reason is required')); return; }
    } else if (!confirm(bi(`เปิดบัญชี "${u.name}" (${u.id}) คืน?\n\nบัญชีจะล็อกอินได้ทันที`, `Reactivate "${u.name}" (${u.id})?\n\nThe account can log in again at once.`))) return;
    setAcctSaving(true);
    try {
      await apiFetch(`/api/users/${encodeURIComponent(u.id)}/${suspending ? 'suspend' : 'reactivate'}`, { method: 'POST', body: JSON.stringify(suspending ? { reason } : {}) });
      setUsers(await getSalesUsers());
      showToast('ok', suspending ? bi(`ระงับบัญชี "${u.name}" แล้ว`, `Suspended "${u.name}"`) : bi(`เปิดบัญชี "${u.name}" คืนแล้ว`, `Reactivated "${u.name}"`));
    } catch (e) {
      showToast('error', e instanceof Error ? e.message : bi('ทำรายการไม่สำเร็จ', 'Could not update the account'));
    } finally {
      setAcctSaving(false);
    }
  };

  const startCreate = () => {
    setCreating(true);
    setActiveTab('Account');
    // เปิดจากแท็บ Agency = สร้างบัญชี Agency (Admin ไม่ตั้งให้อัตโนมัติ)
    setAcct({ id: '', name: '', password: '', isAdmin: false, isAgency: userGroup === 'agency', agencyName: '', phone: '', email: '' });
    setShowPw(true);
  };

  const cancelCreate = () => {
    setCreating(false);
    const u = users.find((x) => x.id === selectedUserId);
    setAcct(u ? acctFromUser(u) : {});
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
                {selectedUser ? <>Editing <span className="text-white">{selectedUser.name}</span> · {summary.functions}/{summary.totalFunctions} functions · {summary.projects.filter((p) => p.access).length}/{summary.projects.length || '–'} projects{selectedUser.isAdmin && <span className="ml-2 text-purple-300">(Admin: all functions always allowed)</span>}{summary.readOnly && <span className="ml-2 text-amber-300">{bi('(Audit: ดูอย่างเดียว แก้ไขไม่ได้)', '(Audit: read-only, cannot edit)')}</span>}{summary.singleDevice && <span className="ml-2 text-sky-300">{bi('(ล็อกอินได้ทีละเครื่อง)', '(single-device login)')}</span>}</> : 'Manage user access and rights'}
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
              {groupChips}
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" placeholder="Search users..." className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredUsers.map((user) => (
                <button key={user.id} onClick={() => { setCreating(false); setSelectedUserId(user.id); }} className={`w-full flex items-center gap-3 p-2.5 rounded-xl transition-all text-left ${selectedUserId === user.id ? 'bg-amber-100/60 border border-amber-200 shadow-sm' : 'hover:bg-slate-100 border border-transparent'}`}>
                  <UserAvatar user={user} size={36} className={selectedUserId === user.id ? 'ring-2 ring-amber-400' : ''} />
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{user.name}</div>
                    {user.agencyName && <div className="text-[11px] text-slate-500 truncate">{user.agencyName}</div>}
                    <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                      <span className="truncate max-w-[80px]">{user.id}</span>
                      <span className={`px-1.5 py-0.5 rounded ${roleBadge(user)}`}>{user.isAdmin ? 'Admin' : user.isAgency ? 'Agency' : 'Sale'}</span>
                      {user.suspendedAt && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700">Suspended</span>}
                      {missingAgencyContact(user).length > 0 && <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 normal-case tracking-normal" title={bi('บัญชี Agency นี้ยังไม่มีข้อมูลติดต่อครบ — เปิดแล้วกรอกให้ครบ', 'This Agency account has incomplete contact details — open it and fill them in')}>{bi('ข้อมูลไม่ครบ', 'Incomplete')}</span>}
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
                <div className={`text-[10px] font-medium ${activeTab === tab.id ? 'text-slate-300' : 'text-slate-400'}`}>{bi(tab.hint, tab.hintEn)}</div>
              </button>
            ))}
            <div className="mt-6">
              <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-1 ml-2 flex items-center gap-1"><Sparkles size={11} /> Templates</div>
              <div className="space-y-0.5">
                {allTemplates.map((t) => (
                  <div key={t.name} className="flex items-center group">
                    <button onClick={() => applyTemplate(t)} title={templateDesc(t, lang)} className={`flex-1 text-left px-3 py-1.5 rounded-lg text-xs font-bold transition-all truncate ${selectedTemplate === t.name ? 'bg-amber-100 text-amber-900 border border-amber-200' : 'text-slate-600 hover:bg-slate-100'}`}>
                      {t.name}{t.custom && <span className="ml-1 text-[9px] font-black uppercase text-sky-600">custom</span>}
                    </button>
                    {t.custom && <button onClick={() => removeTemplate(t)} className="p-1 text-slate-300 hover:text-rose-600 opacity-0 group-hover:opacity-100" title="Delete template"><Trash2 size={12} /></button>}
                  </div>
                ))}
              </div>
              {selectedTemplate && <p className="mt-2 mx-2 text-[10px] text-slate-500 leading-snug">{(() => { const tpl = allTemplates.find((t) => t.name === selectedTemplate); return tpl ? templateDesc(tpl, lang) : null; })()}</p>}
              <p className="mt-2 mx-2 text-[10px] text-slate-400 leading-snug">Applying a template replaces the function list (and project scope if the template has one). Save your own in Advanced.</p>
            </div>
          </div>

          {/* CONTENT */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-white relative">
            {/* มือถือ: ไม่มีคอลัมน์รายชื่อผู้ใช้ (ซ่อนที่ < md) จึงต้องมีตัวเลือกผู้ใช้ตรงนี้ ไม่งั้นเห็นแต่บัญชีที่ล็อกอินอยู่ */}
            <div className="md:hidden mb-4 space-y-2" data-testid="mobile-user-picker">
              <label htmlFor="mobile-user-select" className="block text-[11px] font-black uppercase tracking-wider text-slate-500">{bi('ผู้ใช้', 'Users')} ({filterUsers(users, userGroup, '').length})</label>
              {groupChips}
              <div className="flex gap-2">
                <select
                  id="mobile-user-select"
                  value={creating ? '' : selectedUserId}
                  onChange={(e) => { setCreating(false); setSelectedUserId(e.target.value); }}
                  className="flex-1 min-w-0 px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 outline-none focus:border-amber-400"
                >
                  {creating && <option value="">{bi('(ผู้ใช้ใหม่)', '(new user)')}</option>}
                  {filterUsers(users, userGroup, '').map((u) => (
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
              <div className="flex flex-col items-center justify-center h-full text-slate-400"><Users size={48} className="mb-4 opacity-20" /><p className="font-bold">{bi('เลือกผู้ใช้จากรายการเพื่อแก้ไขบัญชีและสิทธิ์', 'Select a user from the list to edit their account and permissions')}</p></div>
            ) : (
              <>
                {activeTab === 'Account' && canManageUsers && (
                  <div className="max-w-2xl space-y-5">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center"><UserCog size={18} /></div>
                      <div>
                        <h3 className="font-black text-slate-900 text-lg">{creating ? bi('เพิ่มผู้ใช้ใหม่', 'Add new user') : bi('ข้อมูลบัญชี', 'Account details')}</h3>
                        <p className="text-xs text-slate-500">{creating ? bi('ตั้ง ID ชื่อ ข้อมูลติดต่อ และรหัสผ่านเริ่มต้น', 'Set the ID, name, contact details and initial password') : bi('แก้ชื่อ ข้อมูลติดต่อ รหัสผ่าน และบทบาทของผู้ใช้นี้', 'Edit this user’s name, contact details, password and role')}</p>
                      </div>
                    </div>

                    {!creating && acct.id && (
                      <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                        <AvatarEditor
                          user={users.find((u) => u.id === acct.id) ?? { id: acct.id, name: acct.name }}
                          onSave={async (avatar) => {
                            const saved = await setUserAvatar(String(acct.id), avatar);
                            setUsers((list) => list.map((u) => (u.id === acct.id ? { ...u, avatar: saved } : u)));
                            showToast('ok', saved ? bi('เปลี่ยนรูปโปรไฟล์แล้ว', 'Profile picture updated') : bi('ลบรูปโปรไฟล์แล้ว', 'Profile picture removed'));
                          }}
                        />
                      </div>
                    )}

                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">ID / Username</span>
                        <input type="text" value={acct.id ?? ''} disabled={!creating}
                          onChange={(e) => setAcct({ ...acct, id: e.target.value })}
                          placeholder={bi('เช่น somchai', 'e.g. somchai')}
                          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400 disabled:bg-slate-50 disabled:text-slate-400" />
                        {!creating && <span className="text-[10px] text-slate-400">{bi('เปลี่ยน ID ไม่ได้หลังสร้างแล้ว', 'The ID cannot be changed after creation')}</span>}
                      </label>

                      <label className="flex flex-col gap-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('ชื่อที่แสดง', 'Display name')}</span>
                        <input type="text" value={acct.name ?? ''}
                          onChange={(e) => setAcct({ ...acct, name: e.target.value })}
                          placeholder={bi('ชื่อ-นามสกุล', 'Full name')}
                          className="h-10 px-3 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400" />
                      </label>

                      <label className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('รหัสผ่าน', 'Password')}</span>
                        <div className="relative">
                          <input type={showPw ? 'text' : 'password'} value={acct.password ?? ''}
                            onChange={(e) => setAcct({ ...acct, password: e.target.value })}
                            placeholder={creating ? bi('อย่างน้อย 8 ตัวอักษร', 'At least 8 characters') : bi('เว้นว่าง = ไม่เปลี่ยนรหัสผ่านเดิม', 'Leave blank = keep the current password')}
                            className="w-full h-10 px-3 pr-10 rounded-lg border border-slate-200 text-sm font-bold outline-none focus:border-amber-400" />
                          <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700" aria-label={showPw ? bi('ซ่อนรหัสผ่าน', 'Hide password') : bi('แสดงรหัสผ่าน', 'Show password')}>
                            {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                        <span className="text-[10px] text-slate-400">{bi('ระบบไม่ส่งรหัสผ่านเดิมกลับมาแสดง — กรอกเฉพาะตอนต้องการตั้งใหม่', 'The current password is never sent back — fill this in only to set a new one')}</span>
                      </label>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div>
                        <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('ข้อมูลติดต่อ (เก็บไว้ในทะเบียนผู้ใช้)', 'Contact details (kept on the user record)')}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{agencyRequired
                          ? bi('บัญชี Agency ต้องกรอกครบทั้ง 3 ช่อง — เห็นและแก้ได้เฉพาะผู้ดูแลผู้ใช้', 'Required for Agency accounts (all 3 fields) — visible and editable by user administrators only')
                          : bi('ไม่บังคับ — เห็นและแก้ได้เฉพาะผู้ดูแลผู้ใช้', 'Optional — visible and editable by user administrators only')}</div>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <label className="flex flex-col gap-1.5 sm:col-span-2">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('ชื่อเอเจนซี่ / บริษัท', 'Agency name')}{agencyRequired && <span className="text-rose-500"> *</span>}</span>
                          <input type="text" value={acct.agencyName ?? ''} maxLength={CONTACT_LIMITS.agencyName} autoComplete="off"
                            required={agencyRequired} aria-invalid={agencyRequired && missingNow.includes('agencyName')} onChange={(e) => setAcct({ ...acct, agencyName: e.target.value })}
                            placeholder={bi('เช่น Sunrise Property Co., Ltd.', 'e.g. Sunrise Property Co., Ltd.')}
                            className={`h-10 px-3 rounded-lg border text-sm font-bold outline-none focus:border-amber-400 ${agencyRequired && missingNow.includes('agencyName') ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`} />
                        </label>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('เบอร์โทรศัพท์', 'Telephone number')}{agencyRequired && <span className="text-rose-500"> *</span>}</span>
                          <input type="tel" inputMode="tel" value={acct.phone ?? ''} maxLength={CONTACT_LIMITS.phone} autoComplete="off"
                            required={agencyRequired} aria-invalid={agencyRequired && missingNow.includes('phone')} onChange={(e) => setAcct({ ...acct, phone: e.target.value })}
                            placeholder="081-234-5678"
                            className={`h-10 px-3 rounded-lg border text-sm font-bold outline-none focus:border-amber-400 ${agencyRequired && missingNow.includes('phone') ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`} />
                        </label>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('อีเมล', 'Email')}{agencyRequired && <span className="text-rose-500"> *</span>}</span>
                          <input type="email" inputMode="email" value={acct.email ?? ''} maxLength={CONTACT_LIMITS.email} autoComplete="off" autoCapitalize="none" spellCheck={false}
                            required={agencyRequired} aria-invalid={agencyRequired && missingNow.includes('email')} onChange={(e) => setAcct({ ...acct, email: e.target.value })}
                            placeholder="name@company.com"
                            className={`h-10 px-3 rounded-lg border text-sm font-bold outline-none focus:border-amber-400 ${agencyRequired && missingNow.includes('email') ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200'}`} />
                        </label>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">{bi('บทบาท', 'Role')}</div>
                      <label className="flex items-center justify-between gap-3">
                        <div>
                          <div className="font-bold text-sm text-slate-900">Admin</div>
                          <div className="text-[11px] text-slate-500">{bi('ผ่านทุกฟังก์ชันเสมอ ไม่ต้องตั้งสิทธิ์รายข้อ', 'Always allowed every function — no per-function permissions needed')}</div>
                        </div>
                        <Toggle checked={!!acct.isAdmin} onChange={() => setAcct({ ...acct, isAdmin: !acct.isAdmin })} label="Admin" />
                      </label>
                      <label className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                        <div>
                          <div className="font-bold text-sm text-slate-900">Agency</div>
                          <div className="text-[11px] text-slate-500">{bi('เห็นเฉพาะโครงการที่ได้รับมอบหมาย', 'Sees only the projects assigned to them')}</div>
                        </div>
                        <Toggle checked={!!acct.isAgency} onChange={() => setAcct({ ...acct, isAgency: !acct.isAgency })} label="Agency" />
                      </label>
                      {acct.isAgency && (
                        <label className="block pt-3 border-t border-slate-100">
                          <div className="font-bold text-sm text-slate-900">{bi('รหัสเอเจนซี่ (Agency Care)', 'Agency code (Agency Care)')}</div>
                          <div className="text-[11px] text-slate-500 mb-1.5">{bi('Agency.code ใน Agency Care — ผูกบัญชีนี้กับทะเบียนเอเจนซี่เพื่อเข้า Marketing Materials ผ่านการล็อกอินครั้งเดียว · เฉพาะ Admin ตั้งได้ · เว้นว่าง = ยังไม่ผูก', 'Agency.code in Agency Care — links this account to the agency record so it can open Marketing Materials with single sign-on · Admin only · blank = not linked')}</div>
                          <input value={acct.agencyCode ?? ''} onChange={(e) => setAcct({ ...acct, agencyCode: e.target.value })} maxLength={64}
                            placeholder={bi('เช่น AG-0123', 'e.g. AG-0123')} className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono" />
                        </label>
                      )}
                    </div>

                    {!creating && selectedUser?.isAgency && !selectedUser.isAdmin && (selectedUser.suspendedAt || canSuspend) && (
                      <div className={`rounded-2xl border p-4 flex flex-wrap items-center gap-3 ${selectedUser.suspendedAt ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`}>
                        <div className="flex-1 min-w-[220px]">
                          <div className="font-bold text-sm text-slate-900">{bi('สถานะบัญชี', 'Account status')}: {selectedUser.suspendedAt ? <span className="text-rose-700">{bi('ถูกระงับ', 'Suspended')}</span> : <span className="text-emerald-700">{bi('ใช้งานได้', 'Active')}</span>}</div>
                          <div className="text-[11px] text-slate-500">
                            {selectedUser.suspendedAt
                              ? <>{bi('ระงับเมื่อ', 'Suspended')} {new Date(selectedUser.suspendedAt).toLocaleString(lang === 'th' ? 'th-TH' : 'en-GB', { timeZone: 'Asia/Bangkok' })}{selectedUser.suspendReason ? <> · {bi('เหตุผล', 'Reason')}: {selectedUser.suspendReason}</> : null}</>
                              : bi('ระงับชั่วคราวได้โดยไม่ลบข้อมูล — ล็อกอินไม่ได้จนกว่าจะเปิดคืน · เฉพาะ Admin', 'Suspend without deleting anything — no login until reactivated · admins only')}
                          </div>
                        </div>
                        {canSuspend && (
                          <button onClick={toggleSuspension} disabled={acctSaving}
                            className={`px-4 py-2 rounded-xl font-bold text-sm disabled:opacity-50 flex items-center gap-2 ${selectedUser.suspendedAt ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'text-rose-700 border border-rose-200 hover:bg-rose-50'}`}>
                            {selectedUser.suspendedAt ? <><CircleCheck size={15} /> {bi('เปิดบัญชีคืน', 'Reactivate')}</> : <><Ban size={15} /> {bi('ระงับบัญชี', 'Suspend')}</>}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button onClick={saveAccount} disabled={acctSaving}
                        className="px-5 py-2.5 rounded-xl font-black text-sm bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50 flex items-center gap-2">
                        <Save size={16} /> {acctSaving ? bi('กำลังบันทึก…', 'Saving…') : creating ? bi('สร้างผู้ใช้', 'Create user') : bi('บันทึกบัญชี', 'Save account')}
                      </button>
                      {creating ? (
                        <button onClick={cancelCreate} disabled={acctSaving} className="px-4 py-2.5 rounded-xl font-bold text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50">{bi('ยกเลิก', 'Cancel')}</button>
                      ) : (
                        <button onClick={deleteAccount} disabled={acctSaving}
                          className="px-4 py-2.5 rounded-xl font-bold text-sm text-rose-600 hover:bg-rose-50 disabled:opacity-50 flex items-center gap-2">
                          <Trash2 size={15} /> {bi('ลบผู้ใช้', 'Delete user')}
                        </button>
                      )}
                      <span className="text-[11px] text-slate-400">{lang === 'th' ? <>ปุ่ม Save ด้านบนใช้บันทึก<strong>สิทธิ์</strong> ส่วนปุ่มนี้บันทึก<strong>บัญชี</strong> แยกกัน</> : <>The Save button at the top saves <strong>permissions</strong>; this button saves the <strong>account</strong> — they are separate</>}</span>
                    </div>
                  </div>
                )}

                {activeTab === 'Projects' && (
                  <div className="space-y-6">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h3 className="text-xl font-black text-slate-900 mb-1">Project & Building Access</h3>
                        <p className="text-sm text-slate-500 font-medium">{bi('โครงการและตึกที่ผู้ใช้เห็นได้ — รายการมาจากห้องที่มีในระบบจริง โครงการที่ไม่ได้ตั้งค่า = เห็นได้', 'Projects and buildings the user can see — the list comes from the rooms that actually exist; a project with no setting = visible')}</p>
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
                      <p className="text-sm text-slate-500 font-medium">{bi('ภาพรวมทุกโครงการ × ตึก — คลิกช่องเพื่อเปิด/ปิดตึกนั้น (ตึกที่ปิดจะไม่แสดงในผังและตาราง)', 'Overview of every project × building — click a cell to turn that building on/off (a turned-off building is hidden from plans and tables)')}</p>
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
                        <p className="text-sm text-slate-500 font-medium">{lang === 'th' ? 'สิ่งที่ผู้ใช้ทำได้ — ' : 'What the user can do — '}<span className="font-bold text-slate-700">UI</span> = {bi('ซ่อน/แสดงปุ่มและเมนู', 'shows/hides buttons and menus')}, <span className="font-bold text-slate-700">API</span> = {bi('เซิร์ฟเวอร์ตรวจสิทธิ์ด้วย (Admin ผ่านทุกข้อเสมอ)', 'the server checks the permission too (Admin always passes)')}</p>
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
                        <div className="text-sm font-black text-slate-900">{bi('โหมดตรวจสอบ (Audit) — ดูอย่างเดียว', 'Audit mode — read-only')}</div>
                        <div className="text-[11px] leading-snug text-slate-500">
                          {bi('เปิดแล้วผู้ใช้ยังเห็นทุกเมนูและทุกข้อมูลตามฟังก์ชันที่ติ๊กไว้ แต่เซิร์ฟเวอร์จะปฏิเสธทุกคำขอที่เขียนข้อมูล (สร้าง แก้ไข ลบ นำเข้า) ครอบทับทุกฟังก์ชัน แม้แต่บัญชี Admin', 'When on, the user still sees every menu and all data allowed by the ticked functions, but the server rejects every write request (create, edit, delete, import) — overriding every function, even for an Admin account')}
                        </div>
                        <div className="text-[9px] font-mono text-slate-300">{READ_ONLY_FUNCTION}</div>
                      </div>
                      <Toggle checked={readOnly} onChange={() => toggleFunction(READ_ONLY_FUNCTION)} label={bi('โหมดตรวจสอบ (Audit)', 'Audit mode')} />
                    </div>
                    {/* ล็อกอินได้ทีละเครื่อง — ข้อจำกัดรายบัญชี เปิดแล้วบัญชีนี้ใช้ได้พร้อมกันแค่เครื่องเดียว */}
                    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${singleDevice ? 'border-sky-300 bg-sky-50' : 'border-slate-200 bg-white'}`}>
                      <MonitorSmartphone size={18} className={`mt-0.5 shrink-0 ${singleDevice ? 'text-sky-600' : 'text-slate-400'}`} />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-black text-slate-900">{bi('ล็อกอินได้ทีละเครื่อง — ป้องกันล็อกอินซ้ำ', 'Single-device login — prevents duplicate logins')}</div>
                        <div className="text-[11px] leading-snug text-slate-500">
                          {bi('เปิดแล้วเมื่อบัญชีนี้ล็อกอินจากเครื่องใหม่ เครื่องที่ล็อกอินค้างอยู่จะถูกเตะออกในคำขอถัดไป (ล็อกอินล่าสุดชนะ) ไม่ต้องให้ผู้ดูแลมาปลดล็อกเอง', 'When on, signing in from a new device signs out the device that is still logged in on its next request (the latest login wins) — no admin needs to unlock it')}
                          {bi('ผู้ที่ล็อกอินอยู่แล้วหลายเครื่องจะต้องล็อกอินใหม่ทันทีหลังบันทึก และการล็อกอินที่เตะเครื่องเดิมออกจะถูกบันทึกไว้ใน Audit Log', 'Anyone already logged in on several devices must sign in again right after saving, and a login that signs out the old device is recorded in the Audit Log')}
                        </div>
                        <div className="text-[9px] font-mono text-slate-300">{SINGLE_DEVICE_FUNCTION}</div>
                      </div>
                      <Toggle checked={singleDevice} onChange={() => toggleFunction(SINGLE_DEVICE_FUNCTION)} label={bi('ล็อกอินได้ทีละเครื่อง', 'Single-device login')} />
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
                                      <div className="text-[11px] text-slate-500 leading-snug">{functionDesc(fn, lang)}</div>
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
                      <p className="text-sm text-slate-500 font-medium">{bi('คัดลอกสิทธิ์ กำหนดให้หลายคน บันทึกเป็น template สำรอง/กู้คืน', 'Copy permissions, assign to several users, save as a template, back up / restore')}</p>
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
                        <p className="text-[11px] text-slate-400 mt-2">{bi('โหลดสิทธิ์ของผู้ใช้นั้นมาแทนค่าปัจจุบัน แล้วกด Save', 'Loads that user’s permissions in place of the current ones — then press Save')}</p>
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
