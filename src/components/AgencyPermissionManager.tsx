import { useT } from '../i18n';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { SaleUser } from '../types';
import { getSalesUsers } from '../constants/sales';
import { fetchRooms } from '../services/api';
import { buildProjectCatalog, type ProjectCatalogEntry } from '../services/userPermission';
import { assignProjects, buildingsFor, bulkAssign, strandedBuildings, toggleProject, type AssignInput } from '../lib/agencyPermissionPlan';
import {
  loadAgencyPermissionsFromServer,
  saveAgencyPermissionsToServer,
  ALL_ACTION_PERMISSIONS,
  DEFAULT_FULL_PERMISSIONS,
  AgencyProjectPermission,
  ProjectActionPermission,
  UnitVisibilityConfig
} from '../services/agencyPermission';
import {
  Search,
  Building2,
  ShieldCheck,
  Plus,
  Check,
  X,
  Edit2,
  Trash2,
  Sliders,
  Filter,
  CheckSquare,
  Square,
  UserCheck,
  Layers,
  ArrowRight,
  Eye,
  AlertCircle
} from 'lucide-react';

interface AgencyPermissionManagerProps {
  /** ชื่อผู้ที่กำลังตั้งสิทธิ์ — บันทึกไว้ว่าใครให้สิทธิ์ */
  currentUserName?: string;
}

export const AgencyPermissionManager: React.FC<AgencyPermissionManagerProps> = ({ currentUserName }) => {
  const { bi } = useT();
  const [agencies, setAgencies] = useState<SaleUser[]>([]);
  const [permissions, setPermissions] = useState<AgencyProjectPermission[]>([]);
  /** โครงการ+ตึกที่มีอยู่จริงในข้อมูลห้อง — ชุดเดียวกับที่เซิร์ฟเวอร์ใช้ตัดสินขอบเขต */
  const [catalog, setCatalog] = useState<ProjectCatalogEntry[]>([]);
  /** โหลดตารางจากเซิร์ฟเวอร์สำเร็จแล้วหรือยัง — ยังไม่สำเร็จ ห้ามบันทึกเด็ดขาด (POST แทนที่ทั้งตาราง) */
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('ALL');
  
  // Selection for bulk operations
  const [selectedAgencyIds, setSelectedAgencyIds] = useState<string[]>([]);
  
  // Edit permission modal
  const [editingAgency, setEditingAgency] = useState<SaleUser | null>(null);
  const [editProjectIds, setEditProjectIds] = useState<string[]>([]);
  const [editRoles, setEditRoles] = useState<ProjectActionPermission[]>([...DEFAULT_FULL_PERMISSIONS]);
  const [editVisibility, setEditVisibility] = useState<UnitVisibilityConfig>({
    mode: 'ALL',
    allowedBuildings: [],
    allowedFloors: [],
    allowedTypes: []
  });

  // Bulk Edit Modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkProjectIds, setBulkProjectIds] = useState<string[]>([]);
  const [bulkRoles, setBulkRoles] = useState<ProjectActionPermission[]>([...DEFAULT_FULL_PERMISSIONS]);
  const [bulkVisibility, setBulkVisibility] = useState<UnitVisibilityConfig>({ mode: 'ALL' });

  useEffect(() => {
    // เฉพาะบัญชีที่ทำเครื่องหมายว่าเป็นเอเจนซี่ — เซิร์ฟเวอร์ใช้ขอบเขตนี้เมื่อ isAgency เท่านั้น
    // ตั้งให้ผู้ใช้ทั่วไปก็ไม่มีผลอะไร จึงไม่เอามาแสดงให้เข้าใจผิดว่าตั้งแล้วได้ผล
    getSalesUsers().then((allUsers) => setAgencies(allUsers.filter((u) => u.isAgency)));

    // รายการโครงการต้องมาจากห้องจริง ไม่ใช่รายชื่อที่ฝังไว้ในโค้ด
    // เพราะเซิร์ฟเวอร์เทียบ project_id กับ id ที่คำนวณจากห้อง ชื่อที่ไม่ตรงจะให้สิทธิ์ที่ไม่มีผล
    fetchRooms().then((rooms) => setCatalog(buildProjectCatalog(rooms))).catch(() => setCatalog([]));

    loadAgencyPermissionsFromServer()
      .then((rows) => { setPermissions(rows); setLoaded(true); })
      .catch((e: Error) => setLoadError(e.message));
  }, []);

  const assignInput = useCallback((roles: ProjectActionPermission[], visibility: UnitVisibilityConfig): AssignInput => ({
    roles,
    visibility,
    assignedBy: currentUserName?.trim() || 'Admin',
  }), [currentUserName]);

  /**
   * บันทึกตารางใหม่ขึ้นเซิร์ฟเวอร์แล้วอ่านกลับมา
   *
   * อ่านกลับทุกครั้งเพราะ POST นี้ลบตารางทิ้งแล้วสร้างใหม่ สิ่งที่หน้าจอคิดว่าบันทึกไป
   * กับสิ่งที่อยู่ในฐานข้อมูลจริงต้องเป็นอันเดียวกัน ไม่ใช่เดาจาก state
   * ล้มเหลวเมื่อไหร่ต้องบอก ไม่ใช่เงียบแล้วปล่อยให้เข้าใจว่าบันทึกแล้ว
   */
  const applyPermissions = async (next: AgencyProjectPermission[]): Promise<boolean> => {
    if (!loaded) {
      setToast({ kind: 'error', text: bi('ยังโหลดสิทธิ์ปัจจุบันไม่สำเร็จ จึงยังบันทึกไม่ได้', 'Current permissions are not loaded yet — saving is disabled') });
      return false;
    }
    setSaving(true);
    try {
      await saveAgencyPermissionsToServer(next);
      setPermissions(await loadAgencyPermissionsFromServer());
      setToast({ kind: 'ok', text: bi('บันทึกแล้ว', 'Saved') });
      return true;
    } catch (e) {
      setToast({ kind: 'error', text: bi('บันทึกไม่สำเร็จ: ', 'Save failed: ') + (e as Error).message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const filteredAgencies = useMemo(() => {
    return agencies.filter((a) => {
      const matchText = a.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                        a.name.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchText) return false;

      if (selectedProjectFilter !== 'ALL') {
        const agencyPerms = permissions.filter(p => p.agency_id === a.id && p.status === 'active');
        const hasProj = agencyPerms.some(p => p.project_id === selectedProjectFilter);
        if (!hasProj) return false;
      }

      return true;
    });
  }, [agencies, permissions, searchTerm, selectedProjectFilter]);

  const toggleAgencySelection = (agencyId: string) => {
    setSelectedAgencyIds(prev => 
      prev.includes(agencyId) ? prev.filter(id => id !== agencyId) : [...prev, agencyId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedAgencyIds.length === filteredAgencies.length) {
      setSelectedAgencyIds([]);
    } else {
      setSelectedAgencyIds(filteredAgencies.map(a => a.id));
    }
  };

  const handleOpenEditModal = (agency: SaleUser) => {
    setEditingAgency(agency);
    const agencyPerms = permissions.filter(p => p.agency_id === agency.id && p.status === 'active');
    setEditProjectIds(agencyPerms.map(p => p.project_id));

    // Pick roles from first assigned or default
    if (agencyPerms.length > 0 && agencyPerms[0].roles) {
      setEditRoles([...agencyPerms[0].roles]);
      setEditVisibility(agencyPerms[0].unit_visibility || { mode: 'ALL' });
    } else {
      setEditRoles([...DEFAULT_FULL_PERMISSIONS]);
      setEditVisibility({ mode: 'ALL' });
    }
  };

  const handleSaveAgencyPermissions = async () => {
    if (!editingAgency) return;
    const ok = await applyPermissions(
      assignProjects(permissions, editingAgency.id, editProjectIds, assignInput(editRoles, editVisibility)),
    );
    if (ok) setEditingAgency(null);
  };

  const handleSaveBulkAssignments = async () => {
    if (selectedAgencyIds.length === 0 || bulkProjectIds.length === 0) return;
    const ok = await applyPermissions(
      bulkAssign(permissions, selectedAgencyIds, bulkProjectIds, assignInput(bulkRoles, bulkVisibility)),
    );
    if (ok) {
      setShowBulkModal(false);
      setSelectedAgencyIds([]);
    }
  };

  const handleToggleProjectStatus = (agencyId: string, projectId: string) => {
    void applyPermissions(
      toggleProject(permissions, agencyId, projectId, assignInput([...DEFAULT_FULL_PERMISSIONS], { mode: 'ALL' })),
    );
  };

  /** ตึกที่เลือกให้เห็นได้ แต่ไม่มีอยู่ในโครงการที่เลือก — เอเจนซี่จะไม่เห็นห้องเลย */
  const editStranded = useMemo(
    () => strandedBuildings(catalog, editProjectIds, editVisibility.allowedBuildings ?? []),
    [catalog, editProjectIds, editVisibility.allowedBuildings],
  );
  /** ตึกที่เลือกได้ในหน้าต่างแก้ไข — มาจากโครงการที่เลือกไว้จริง ไม่ใช่ A–D ตายตัวของ LOVEIT */
  const editBuildings = useMemo(() => buildingsFor(catalog, editProjectIds), [catalog, editProjectIds]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-6 md:p-8 h-full">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* HEADER BAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-black text-[#c9a84c] uppercase tracking-widest mb-1">
              <ShieldCheck size={16} />
              <span>Settings & Permissions</span>
            </div>
            <h2 className="text-2xl font-black font-display text-slate-900 tracking-tight">
              Agency Project Permission Management
            </h2>
            <p className="text-xs font-medium text-slate-500 mt-0.5">
              Control project visibility, action roles, and unit accessibility for each partner agency
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {selectedAgencyIds.length > 0 && (
              <button
                onClick={() => setShowBulkModal(true)}
                className="flex items-center gap-2 bg-[#c9a84c] text-slate-900 px-4 py-2.5 rounded-xl font-bold text-xs hover:bg-[#b8973b] transition-all shadow-sm"
              >
                <Layers size={14} />
                <span>Bulk Assign ({selectedAgencyIds.length} Selected)</span>
              </button>
            )}
          </div>
        </div>

        {/* โหลดตารางปัจจุบันไม่สำเร็จ = ห้ามบันทึก เพราะการบันทึกคือการแทนที่ทั้งตาราง */}
        {loadError && (
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900">
            <AlertCircle size={18} className="mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-black">{bi('โหลดสิทธิ์ปัจจุบันไม่สำเร็จ — ปิดการบันทึกไว้', 'Could not load current permissions — saving is disabled')}</div>
              <div className="text-xs font-medium mt-0.5">{loadError}</div>
              <div className="text-[11px] font-medium mt-1 opacity-80">
                {bi('การบันทึกจะแทนที่ตารางสิทธิ์ทั้งหมด ถ้าบันทึกทั้งที่ยังไม่รู้ของเดิม สิทธิ์ที่มีอยู่จะหายทันที', 'Saving replaces the whole table — writing without knowing the current rows would wipe existing access')}
              </div>
            </div>
          </div>
        )}

        {/* SEARCH & FILTERS BAR */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-slate-200 flex flex-col md:flex-row items-center gap-4">
          <div className="relative flex-1 w-full">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search Agency by Name or Username..."
              className="w-full pl-10 pr-4 py-2.5 text-xs font-bold bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-slate-900 focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto shrink-0">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
              <Filter size={14} />
              <span>Project Filter:</span>
            </div>
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Projects</option>
              {catalog.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* AGENCIES TABLE */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-3">
              <button
                onClick={toggleSelectAll}
                className="p-1 text-slate-400 hover:text-slate-800 transition-colors"
                title="Select All"
              >
                {selectedAgencyIds.length === filteredAgencies.length && filteredAgencies.length > 0 ? (
                  <CheckSquare size={18} className="text-[#c9a84c]" />
                ) : (
                  <Square size={18} />
                )}
              </button>
              <span className="text-xs font-bold text-slate-700">
                Showing {filteredAgencies.length} Agencies
              </span>
            </div>

            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {permissions.filter(p => p.status === 'active').length} Active Project Assignments
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50 text-[10px] uppercase font-black text-slate-400 tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3.5 w-10 text-center">Select</th>
                  <th className="px-6 py-3.5">Agency Partner</th>
                  <th className="px-6 py-3.5">Assigned Projects</th>
                  <th className="px-6 py-3.5">Action Permissions & Unit Access</th>
                  <th className="px-6 py-3.5 text-right w-36">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredAgencies.map((agency) => {
                  const agencyPerms = permissions.filter((p) => p.agency_id === agency.id);
                  const activePerms = agencyPerms.filter((p) => p.status === 'active');
                  const isSelected = selectedAgencyIds.includes(agency.id);

                  return (
                    <tr key={agency.id} className={`hover:bg-slate-50/80 transition-colors ${isSelected ? 'bg-amber-50/30' : ''}`}>
                      <td className="px-4 py-4 text-center">
                        <button onClick={() => toggleAgencySelection(agency.id)}>
                          {isSelected ? (
                            <CheckSquare size={16} className="text-[#c9a84c]" />
                          ) : (
                            <Square size={16} className="text-slate-300" />
                          )}
                        </button>
                      </td>

                      {/* AGENCY NAME & DETAILS */}
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-slate-900 text-amber-400 font-bold flex items-center justify-center font-display shadow-sm">
                            {agency.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div className="font-bold text-slate-900 text-sm flex items-center gap-2">
                              <span>{agency.name}</span>
                              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-500 uppercase">
                                @{agency.id}
                              </span>
                            </div>
                            <div className="text-[10px] font-bold text-slate-400 mt-0.5">
                              {agency.isAgency ? 'Official Agency Partner' : 'Sales Member'}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* ASSIGNED PROJECTS BADGES */}
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1.5 max-w-md">
                          {catalog.map((proj) => {
                            const matched = agencyPerms.find((p) => p.project_id === proj.id);
                            const isActive = matched && matched.status === 'active';

                            return (
                              <button
                                key={proj.id}
                                onClick={() => handleToggleProjectStatus(agency.id, proj.id)}
                                disabled={!loaded || saving}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-all border disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isActive
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 shadow-2xs hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-400 border-slate-200 hover:border-slate-300'
                                }`}
                                title={isActive ? 'Click to Disable Access' : 'Click to Enable Access'}
                              >
                                <span>{proj.label}</span>
                                {isActive ? (
                                  <Check size={12} className="text-emerald-600" />
                                ) : (
                                  <X size={12} className="text-slate-400 opacity-60" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </td>

                      {/* ROLES & VISIBILITY SUMMARY */}
                      <td className="px-6 py-4">
                        {activePerms.length > 0 ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap gap-1">
                              {activePerms[0].roles?.slice(0, 4).map((role) => (
                                <span key={role} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[9px] font-bold border border-slate-200">
                                  {role}
                                </span>
                              ))}
                              {activePerms[0].roles && activePerms[0].roles.length > 4 && (
                                <span className="text-[9px] font-bold text-slate-400 self-center">
                                  +{activePerms[0].roles.length - 4} more
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-500 font-medium flex items-center gap-1.5 flex-wrap">
                              <span>Visibility:</span>
                              <span className="font-bold text-slate-700">
                                {activePerms[0].unit_visibility?.mode || 'ALL'}
                              </span>
                              {activePerms[0].unit_visibility?.allowedBuildings && activePerms[0].unit_visibility.allowedBuildings.length > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold border border-amber-200">
                                  {bi('ตึก:', 'Buildings:')} {activePerms[0].unit_visibility.allowedBuildings.join(', ')}
                                </span>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] font-bold text-rose-500 bg-rose-50 px-2 py-1 rounded border border-rose-100">
                            No Active Projects Assigned
                          </span>
                        )}
                      </td>

                      {/* EDIT ACTION BUTTON */}
                      <td className="px-6 py-4 text-right">
                        <button
                          onClick={() => handleOpenEditModal(agency)}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 shadow-sm"
                        >
                          <Edit2 size={13} />
                          <span>Edit Rights</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {filteredAgencies.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400 font-bold">
                      {agencies.length === 0
                        ? bi('ยังไม่มีบัญชีที่ตั้งเป็นเอเจนซี่ — ตั้งได้ที่ Users & Permissions › Account › Agency', 'No account is marked as an agency yet — set it in Users & Permissions › Account › Agency')
                        : bi('ไม่พบเอเจนซี่ที่ตรงกับที่ค้น', 'No matching agency accounts found.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* SINGLE AGENCY EDIT MODAL */}
      {editingAgency && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <span className="text-[10px] font-black uppercase text-[#c9a84c] tracking-wider">
                  Permission Settings
                </span>
                <h3 className="text-xl font-bold font-display text-slate-900">
                  Project Access: {editingAgency.name} (@{editingAgency.id})
                </h3>
              </div>
              <button
                onClick={() => setEditingAgency(null)}
                className="p-2 text-slate-400 hover:text-slate-800 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* 1. ASSIGNED PROJECTS SELECTION */}
            <div className="space-y-3">
              <label className="text-xs font-black uppercase tracking-wider text-slate-700 block">
                1. Select Accessible Projects
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {catalog.map((proj) => {
                  const isChecked = editProjectIds.includes(proj.id);
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => {
                        setEditProjectIds(prev => 
                          prev.includes(proj.id) ? prev.filter(id => id !== proj.id) : [...prev, proj.id]
                        );
                      }}
                      className={`p-3 rounded-2xl border text-left transition-all flex items-center justify-between ${
                        isChecked 
                          ? 'border-[#c9a84c] bg-amber-50/50 text-slate-900 shadow-sm' 
                          : 'border-slate-200 bg-slate-50 text-slate-400 hover:bg-slate-100'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-xs">{proj.label}</div>
                        <div className="text-[9px] uppercase font-bold text-slate-400 mt-0.5">{proj.rooms} {bi('ห้อง', 'units')}</div>
                      </div>
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center border ${isChecked ? 'bg-[#c9a84c] border-[#c9a84c] text-slate-900' : 'border-slate-300'}`}>
                        {isChecked && <Check size={13} strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 2. PROJECT ROLES & PERMISSIONS */}
            <div className="space-y-3 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700 block">
                  {bi('2. Project Action Permissions (สิทธิ์ภายในโครงการ)')}
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditRoles(['view', 'create_quotation', 'download', 'view_promotion'])}
                    className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold hover:bg-amber-100 transition-colors flex items-center gap-1"
                    title="Agency can view and generate quotations, but cannot reserve units"
                  >
                    ⚡ Quotation Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditRoles(['view', 'create_quotation', 'download', 'reserve', 'create_lead', 'view_promotion', 'upload_documents'])}
                    className="px-2.5 py-1 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-bold hover:bg-slate-200 transition-colors"
                  >
                    Full Agency
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditRoles(ALL_ACTION_PERMISSIONS.map(p => p.id))}
                    className="text-[10px] font-bold text-[#c9a84c] hover:underline"
                  >
                    Select All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ALL_ACTION_PERMISSIONS.map((perm) => {
                  const isChecked = editRoles.includes(perm.id);
                  return (
                    <label
                      key={perm.id}
                      className={`p-2.5 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        isChecked ? 'border-slate-900 bg-slate-900/5 text-slate-900' : 'border-slate-200 text-slate-500'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {
                          setEditRoles(prev => 
                            prev.includes(perm.id) ? prev.filter(r => r !== perm.id) : [...prev, perm.id]
                          );
                        }}
                        className="mt-0.5 rounded text-slate-900 focus:ring-slate-900"
                      />
                      <div>
                        <div className="font-bold text-xs text-slate-900">{bi(perm.label)}</div>
                        <div className="text-[10px] text-slate-500">{perm.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* 3. UNIT VISIBILITY RULES */}
            <div className="space-y-3 border-t border-slate-100 pt-5">
              <label className="text-xs font-black uppercase tracking-wider text-slate-700 block">
                {bi('3. Unit Visibility Rules (สิทธิ์การมองเห็นยูนิต)')}
              </label>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { mode: 'ALL', label: 'All Units', desc: 'See all units' },
                  { mode: 'AVAILABLE_ONLY', label: 'Available Only', desc: 'Hide booked/pending' },
                  { mode: 'EXCLUDE_VIP', label: 'Exclude VIP/Hold', desc: 'Hide reserved VIP units' }
                ].map((item) => (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={() => setEditVisibility({ ...editVisibility, mode: item.mode as any })}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      editVisibility.mode === item.mode
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-900 font-bold'
                        : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <div className="text-xs font-bold">{bi(item.label)}</div>
                    <div className="text-[9px] text-slate-400">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 4. BUILDING SELECTION (ตึก A, B, C, D) */}
            <div className="space-y-3 border-t border-slate-100 pt-5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700 block">
                  {bi('4. Building Access / เลือกตึกที่อนุญาต', '4. Building Access')}
                </label>
                <button
                  type="button"
                  onClick={() => setEditVisibility({
                    ...editVisibility,
                    allowedBuildings: (editVisibility.allowedBuildings || []).length === editBuildings.length ? [] : [...editBuildings],
                  })}
                  className="text-[10px] font-bold text-[#c9a84c] hover:underline"
                >
                  {(editVisibility.allowedBuildings || []).length === editBuildings.length && editBuildings.length > 0
                    ? bi('ล้างทั้งหมด (เห็นทุกตึก)', 'Clear All (All Buildings)')
                    : bi('เลือกทุกตึก', 'Select All')}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 font-medium">
                {bi('เลือกตึกที่ต้องการอนุญาตให้เอเจนซี่มองเห็น หากไม่เลือกตึกใดเลย จะสามารถเข้าถึงยูนิตได้ทุกตึก', 'Choose the buildings this agency may see. If none is selected, every building is accessible.')}
              </p>

              {/* ตึกที่เลือกค้างไว้จากโครงการที่ถูกถอดออก จะทำให้เอเจนซี่ไม่เห็นห้องเลยสักห้อง */}
              {editStranded.length > 0 && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900">
                  <AlertCircle size={14} className="mt-0.5 shrink-0" />
                  <p className="text-[11px] font-bold">
                    {bi('ตึกที่เลือกไว้ไม่มีอยู่ในโครงการที่เลือก: ', 'Selected buildings are not in the chosen projects: ')}
                    {editStranded.join(', ')}
                    {bi(' — บันทึกแบบนี้เอเจนซี่จะไม่เห็นห้องเลย', ' — saving this hides every unit from the agency')}
                  </p>
                </div>
              )}

              {editBuildings.length === 0 ? (
                <p className="text-[11px] font-bold text-slate-400 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  {bi('เลือกโครงการก่อน แล้วตึกของโครงการนั้นจะขึ้นมาให้เลือก', 'Pick a project first — its buildings will appear here')}
                </p>
              ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {editBuildings.map((bldg) => {
                  const allowed = editVisibility.allowedBuildings || [];
                  const isChecked = allowed.includes(bldg);
                  return (
                    <button
                      key={bldg}
                      type="button"
                      onClick={() => {
                        let next: string[];
                        if (isChecked) {
                          next = allowed.filter((b) => b !== bldg);
                        } else {
                          next = [...allowed, bldg];
                        }
                        setEditVisibility({ ...editVisibility, allowedBuildings: next });
                      }}
                      className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                        isChecked
                          ? 'border-slate-900 bg-slate-900 text-white font-bold shadow-sm'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold">{bi('ตึก', 'Building')} {bldg}</div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded flex items-center justify-center border ${
                          isChecked ? 'bg-[#c9a84c] border-[#c9a84c] text-slate-950' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isChecked && <Check size={12} strokeWidth={3} />}
                      </div>
                    </button>
                  );
                })}
              </div>
              )}
            </div>

            {/* FOOTER ACTIONS */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setEditingAgency(null)}
                className="px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveAgencyPermissions}
                disabled={!loaded || saving}
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 shadow-md transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check size={14} />
                <span>{saving ? bi('กำลังบันทึก…', 'Saving…') : bi('บันทึกสิทธิ์โครงการ', 'Save Project Permissions')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK ASSIGN MODAL */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase text-[#c9a84c]">Bulk Selection</span>
                <h3 className="text-lg font-bold text-slate-900">
                  Bulk Assign Projects to {selectedAgencyIds.length} Agencies
                </h3>
              </div>
              <button onClick={() => setShowBulkModal(false)} className="p-1.5 text-slate-400 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>

            {/* หน้าต่างนี้ไม่มีช่องปรับสิทธิ์ย่อย จึงต้องบอกตรงๆ ว่ากำลังจะให้อะไร */}
            <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <p className="text-[11px] font-bold">
                {bi('ให้สิทธิ์ชุดมาตรฐาน (ดู · ใบเสนอราคา · ดาวน์โหลด · จองห้อง · สร้าง Lead · ดูโปรโมชัน · อัปโหลดเอกสาร) และเห็นได้ทุกยูนิต',
                    'Grants the standard set (view · quotation · download · reserve · create lead · promotions · upload documents) with access to every unit')}
                {bi(' — โครงการเดิมที่ไม่ได้เลือกจะไม่ถูกถอน ปรับรายเอเจนซี่ทีหลังได้ที่ปุ่ม Edit Rights',
                    ' — projects already assigned are kept; fine-tune per agency with Edit Rights')}
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">Select Projects to Assign</label>
              <div className="grid grid-cols-2 gap-2">
                {catalog.map((proj) => {
                  const isChecked = bulkProjectIds.includes(proj.id);
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => setBulkProjectIds(prev => prev.includes(proj.id) ? prev.filter(i => i !== proj.id) : [...prev, proj.id])}
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-between ${
                        isChecked ? 'border-amber-500 bg-amber-50 text-slate-900' : 'border-slate-200 text-slate-400'
                      }`}
                    >
                      <span>{proj.label}</span>
                      {isChecked && <Check size={14} className="text-amber-600" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <button onClick={() => setShowBulkModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold border border-slate-200 text-slate-600">
                Cancel
              </button>
              <button
                onClick={handleSaveBulkAssignments}
                disabled={!loaded || saving || bulkProjectIds.length === 0}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? bi('กำลังบันทึก…', 'Saving…') : bi('ให้สิทธิ์ทั้งหมดที่เลือก', 'Apply Bulk Access')}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 right-6 z-[60] px-4 py-3 rounded-xl shadow-lg text-xs font-bold border ${
            toast.kind === 'ok' ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-rose-600 text-white border-rose-700'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};
