import { getToken } from '../lib/apiClient';
import { useT } from '../i18n';
import React, { useState, useEffect, useMemo } from 'react';
import { SaleUser } from '../types';
import { getSalesUsers } from '../constants/sales';
import { PROJECTS } from '../constants';
import {
  getAgencyProjectPermissions,
  saveAgencyProjectPermissions,
  setAgencyProjectPermission,
  deleteAgencyProjectPermission,
  bulkAssignAgencyProjects,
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

export const AgencyPermissionManager: React.FC = () => {
  const { bi } = useT();
  const [agencies, setAgencies] = useState<SaleUser[]>([]);
  const [permissions, setPermissions] = useState<AgencyProjectPermission[]>([]);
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
    // Load all sales users and filter agency accounts or all users
    getSalesUsers().then(allUsers => {
      const agencyUsers = allUsers.filter(u => u.isAgency || !u.isAdmin);
      setAgencies(agencyUsers.length > 0 ? agencyUsers : allUsers);
    });

    // Load agency project permissions
    const loadedPerms = getAgencyProjectPermissions();
    setPermissions(loadedPerms);
  }, []);

  const handleSyncBackend = async (newPerms: AgencyProjectPermission[]) => {
    setPermissions(newPerms);
    saveAgencyProjectPermissions(newPerms);
    try {
      const token = getToken();
      await fetch('/api/admin/agency-permissions', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ permissions: newPerms })
      });
    } catch (e) {
      console.warn('Failed to sync permissions to backend endpoint:', e);
    }
  };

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
    const assignedProjs = agencyPerms.map(p => p.project_id);
    setEditProjectIds(assignedProjs.length > 0 ? assignedProjs : ['loveit']);

    // Pick roles from first assigned or default
    if (agencyPerms.length > 0 && agencyPerms[0].roles) {
      setEditRoles([...agencyPerms[0].roles]);
      setEditVisibility(agencyPerms[0].unit_visibility || { mode: 'ALL' });
    } else {
      setEditRoles([...DEFAULT_FULL_PERMISSIONS]);
      setEditVisibility({ mode: 'ALL' });
    }
  };

  const handleSaveAgencyPermissions = () => {
    if (!editingAgency) return;
    const agencyId = editingAgency.id;
    let newPerms = [...permissions];

    // Remove old mappings for this agency
    newPerms = newPerms.filter(p => p.agency_id !== agencyId);

    // Add new selected project permissions
    const now = new Date().toISOString();
    editProjectIds.forEach((projId) => {
      newPerms.push({
        id: `${agencyId}_${projId}`,
        agency_id: agencyId,
        project_id: projId,
        status: 'active',
        created_at: now,
        updated_at: now,
        assigned_by: 'Admin',
        roles: [...editRoles],
        unit_visibility: { ...editVisibility }
      });
    });

    handleSyncBackend(newPerms);
    setEditingAgency(null);
  };

  const handleSaveBulkAssignments = () => {
    if (selectedAgencyIds.length === 0 || bulkProjectIds.length === 0) {
      alert('Please select at least 1 agency and 1 project.');
      return;
    }

    bulkAssignAgencyProjects(
      selectedAgencyIds,
      bulkProjectIds,
      bulkRoles,
      bulkVisibility,
      'Admin'
    );

    const updated = getAgencyProjectPermissions();
    handleSyncBackend(updated);
    setShowBulkModal(false);
    setSelectedAgencyIds([]);
  };

  const handleToggleProjectStatus = (agencyId: string, projectId: string) => {
    const existing = permissions.find(p => p.agency_id === agencyId && p.project_id === projectId);
    let newPerms = [...permissions];

    if (existing) {
      const idx = newPerms.findIndex(p => p.id === existing.id);
      newPerms[idx] = {
        ...existing,
        status: existing.status === 'active' ? 'disabled' : 'active',
        updated_at: new Date().toISOString()
      };
    } else {
      newPerms.push({
        id: `${agencyId}_${projectId}`,
        agency_id: agencyId,
        project_id: projectId,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        assigned_by: 'Admin',
        roles: [...DEFAULT_FULL_PERMISSIONS],
        unit_visibility: { mode: 'ALL' }
      });
    }

    handleSyncBackend(newPerms);
  };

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
              {PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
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
                          {PROJECTS.map((proj) => {
                            const matched = agencyPerms.find((p) => p.project_id === proj.id);
                            const isActive = matched && matched.status === 'active';

                            return (
                              <button
                                key={proj.id}
                                onClick={() => handleToggleProjectStatus(agency.id, proj.id)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1.5 transition-all border ${
                                  isActive
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 shadow-2xs hover:bg-emerald-100'
                                    : 'bg-slate-100 text-slate-400 border-slate-200 hover:border-slate-300'
                                }`}
                                title={isActive ? 'Click to Disable Access' : 'Click to Enable Access'}
                              >
                                <span>{proj.name}</span>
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
                      No matching agency accounts found.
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
                {PROJECTS.map((proj) => {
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
                        <div className="font-bold text-xs">{proj.name}</div>
                        <div className="text-[9px] uppercase font-bold text-slate-400 mt-0.5">{proj.type}</div>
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
                  {bi('4. Building Access / เลือกตึกที่อนุญาต (ตึก A, B, C, D)', '4. Building Access (A, B, C, D)')}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const currentB = editVisibility.allowedBuildings || [];
                    if (currentB.length === 4) {
                      setEditVisibility({ ...editVisibility, allowedBuildings: [] });
                    } else {
                      setEditVisibility({ ...editVisibility, allowedBuildings: ['A', 'B', 'C', 'D'] });
                    }
                  }}
                  className="text-[10px] font-bold text-[#c9a84c] hover:underline"
                >
                  {(editVisibility.allowedBuildings || []).length === 4 ? 'Clear All (All Buildings)' : bi('Select All (ตึก A-D)', 'Select All (A-D)')}
                </button>
              </div>

              <p className="text-[11px] text-slate-500 font-medium">
                {bi('เลือกตึกที่ต้องการอนุญาตให้เอเจนซี่มองเห็น หากไม่เลือกตึกใดเลย จะสามารถเข้าถึงยูนิตได้ทุกตึก', 'Choose the buildings this agency may see. If none is selected, every building is accessible.')}
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {['A', 'B', 'C', 'D'].map((bldg) => {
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
                        <div className={`text-[9px] ${isChecked ? 'text-amber-300' : 'text-slate-400'}`}>
                          Building {bldg}
                        </div>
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
                className="px-6 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 shadow-md transition-all flex items-center gap-2"
              >
                <Check size={14} />
                <span>Save Project Permissions</span>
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

            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700">Select Projects to Assign</label>
              <div className="grid grid-cols-2 gap-2">
                {PROJECTS.map((proj) => {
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
                      <span>{proj.name}</span>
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
              <button onClick={handleSaveBulkAssignments} className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold">
                Apply Bulk Access
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
