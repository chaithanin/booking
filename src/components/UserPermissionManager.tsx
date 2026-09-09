import React, { useState, useEffect } from 'react';
import { Shield, ShieldAlert, X, Save, Copy, Users, FileText, Check, Layout, AlertCircle, Search, User as UserIcon } from 'lucide-react';
import { ALL_FUNCTIONS, PERMISSION_TEMPLATES, UserPermissionConfig, ProjectPermissionConfig, getUserPermissionsFromFirebase, saveUserPermissionsToFirebase } from '../services/userPermission';
import { getSalesUsers } from '../constants/sales';
import { SaleUser } from '../types';

interface UserPermissionManagerProps {
  onClose?: () => void;
  userId?: string;
}

export const UserPermissionManager: React.FC<UserPermissionManagerProps> = ({ onClose, userId }) => {
  const [activeTab, setActiveTab] = useState<'General' | 'Projects' | 'Buildings' | 'Functions' | 'Reports' | 'Advanced'>('Projects');
  
  const [users, setUsers] = useState<SaleUser[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>(userId || '');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [config, setConfig] = useState<UserPermissionConfig>({
    user_id: '',
    projects: {},
    functions: {}
  });

  const [isSaving, setIsSaving] = useState(false);
  const [showSaved, setShowSaved] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');

  useEffect(() => {
    getSalesUsers().then(data => {
      setUsers(data);
      if (!selectedUserId && data.length > 0) {
        setSelectedUserId(data[0].id);
      }
    });
  }, []);

  useEffect(() => {
    if (!selectedUserId) return;
    
    // Initialize default config for the user
    setConfig({
      user_id: selectedUserId,
      projects: {
        'loveit': { enabled: true, buildings: { 'A': true, 'B': true, 'C': true, 'D': true } },
        'lumina': { enabled: true, buildings: { 'A': true, 'B': true, 'C': true } },
        'olympus': { enabled: true, buildings: { 'A': true } }
      },
      functions: { ...PERMISSION_TEMPLATES['Sales']?.functions }
    });
    setSelectedTemplate('');

    getUserPermissionsFromFirebase(selectedUserId)
      .then(data => {
        if (data) {
          // Merge with defaults so we don't lose structure if new fields were added
          setConfig(prev => ({
            ...prev,
            user_id: selectedUserId,
            projects: {
              ...prev.projects,
              ...data.projects
            },
            functions: {
              ...prev.functions,
              ...data.functions
            }
          }));
        }
      })
      .catch(console.error);
  }, [selectedUserId]);

  const handleSave = async () => {
    if (!selectedUserId) return;
    setIsSaving(true);
    try {
      await saveUserPermissionsToFirebase(selectedUserId, config);
      setShowSaved(true);
      setTimeout(() => setShowSaved(false), 2000);
    } catch (error) {
      console.error(error);
    }
    setIsSaving(false);
  };

  const applyTemplate = (templateName: string) => {
    const template = PERMISSION_TEMPLATES[templateName];
    if (template) {
      setConfig(prev => ({
        ...prev,
        functions: { ...template.functions }
      }));
      setSelectedTemplate(templateName);
    }
  };

  const toggleFunction = (fnId: string) => {
    setConfig(prev => ({
      ...prev,
      functions: {
        ...prev.functions,
        [fnId]: !prev.functions[fnId]
      }
    }));
  };

  const toggleProject = (projectId: string) => {
    setConfig(prev => {
      const isEnabled = prev.projects[projectId]?.enabled;
      return {
        ...prev,
        projects: {
          ...prev.projects,
          [projectId]: {
            ...prev.projects[projectId],
            enabled: !isEnabled
          }
        }
      };
    });
  };

  const toggleBuilding = (projectId: string, building: string) => {
    setConfig(prev => {
      const bStatus = prev.projects[projectId]?.buildings?.[building];
      return {
        ...prev,
        projects: {
          ...prev.projects,
          [projectId]: {
            ...prev.projects[projectId],
            buildings: {
              ...(prev.projects[projectId]?.buildings || {}),
              [building]: !bStatus
            }
          }
        }
      };
    });
  };

  // Group functions by group
  const groupedFunctions = ALL_FUNCTIONS.reduce((acc, fn) => {
    if (!acc[fn.group]) acc[fn.group] = [];
    acc[fn.group].push(fn);
    return acc;
  }, {} as Record<string, typeof ALL_FUNCTIONS>);

  const filteredUsers = users.filter(u => u.name?.toLowerCase().includes(searchQuery.toLowerCase()) || u.id.toLowerCase().includes(searchQuery.toLowerCase()));

  return (
    <div className={`flex flex-col h-full bg-slate-50 ${onClose ? 'fixed inset-0 z-[1000] p-4 lg:p-8 bg-slate-900/60 backdrop-blur-sm' : ''}`}>
      <div className={`flex flex-col flex-1 overflow-hidden bg-white ${onClose ? 'rounded-[2rem] shadow-2xl mx-auto w-full max-w-7xl' : ''}`}>
        {/* HEADER */}
        <div className="bg-slate-950 p-6 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-amber-400 rounded-2xl flex items-center justify-center shadow-lg">
              <ShieldAlert className="text-slate-950" size={24} />
            </div>
            <div>
              <h2 className="text-2xl font-black text-white uppercase tracking-wider">Permission Management</h2>
              <p className="text-amber-400 font-bold text-[11px] uppercase tracking-widest mt-1">Manage user access and rights</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
              onClick={handleSave} 
              disabled={isSaving || !selectedUserId}
              className={`px-6 py-2 rounded-xl font-black shadow-lg flex items-center gap-2 transition-all ${
                isSaving || !selectedUserId ? 'bg-slate-800 text-slate-500 cursor-not-allowed' : 'text-slate-900 bg-amber-400 hover:bg-amber-500'
              }`}
            >
              {isSaving ? (
                <span className="animate-pulse">Saving...</span>
              ) : showSaved ? (
                <><Check size={18} /> Saved!</>
              ) : (
                <><Save size={18} /> Save Permissions</>
              )}
            </button>
            {onClose && (
              <button onClick={onClose} className="w-10 h-10 bg-white/10 hover:bg-white/20 rounded-full flex items-center justify-center text-white transition-colors">
                <X size={20} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          
          {/* USER SELECTOR SIDEBAR */}
          <div className="w-72 bg-slate-50 border-r border-slate-200 flex flex-col hidden md:flex">
            <div className="p-4 border-b border-slate-200">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Search users..." 
                  className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-lg text-sm outline-none focus:border-amber-400 transition-colors"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredUsers.map(user => (
                <button
                  key={user.id}
                  onClick={() => setSelectedUserId(user.id)}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl transition-all text-left ${
                    selectedUserId === user.id 
                      ? 'bg-amber-100/50 border border-amber-200 shadow-sm'
                      : 'hover:bg-slate-100 border border-transparent'
                  }`}
                >
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    selectedUserId === user.id ? 'bg-amber-400 text-amber-950' : 'bg-slate-200 text-slate-500'
                  }`}>
                    <UserIcon size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-bold text-sm text-slate-900 truncate">{user.name}</div>
                    <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider flex items-center gap-2 mt-0.5">
                      <span className="truncate max-w-[80px]">{user.id}</span>
                      <span className={`px-1.5 py-0.5 rounded ${user.isAdmin ? 'bg-purple-100 text-purple-700' : user.isAgency ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 text-slate-600'}`}>
                        {user.isAdmin ? 'Admin' : user.isAgency ? 'Agency' : 'Sale'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
              {filteredUsers.length === 0 && (
                <div className="text-center p-4 text-sm text-slate-400 font-bold">No users found.</div>
              )}
            </div>
          </div>

          {/* SIDEBAR TABS */}
          <div className="w-56 bg-slate-50 border-r border-slate-200 p-4 flex flex-col gap-2 overflow-y-auto hidden lg:flex">
            <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-2 ml-2">Configuration</div>
            
            {(['Projects', 'Functions', 'Buildings', 'Advanced'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`text-left px-4 py-3 rounded-xl font-bold text-sm transition-all ${
                  activeTab === tab 
                    ? 'bg-slate-900 text-white shadow-md'
                    : 'text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}

            <div className="mt-8">
              <div className="text-[10px] font-black uppercase text-slate-400 tracking-wider mb-2 ml-2">Templates</div>
              <div className="space-y-1">
                {Object.keys(PERMISSION_TEMPLATES).map(tmpl => (
                  <button
                    key={tmpl}
                    onClick={() => applyTemplate(tmpl)}
                    className={`w-full text-left px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                      selectedTemplate === tmpl
                        ? 'bg-amber-100 text-amber-900 border border-amber-200'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tmpl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* CONTENT AREA */}
          <div className="flex-1 overflow-y-auto p-6 bg-white relative">
            
            {!selectedUserId ? (
              <div className="flex flex-col items-center justify-center h-full text-slate-400">
                <Users size={48} className="mb-4 opacity-20" />
                <p className="font-bold">Select a user to manage permissions.</p>
              </div>
            ) : (
              <>
                {activeTab === 'Projects' && (
                  <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    <div>
                      <h3 className="text-xl font-black text-slate-900 mb-1">Project & Building Access</h3>
                      <p className="text-sm text-slate-500 font-medium">Toggle projects and specific buildings the user can access.</p>
                    </div>

                    <div className="space-y-6">
                      {['loveit', 'lumina', 'olympus'].map(proj => {
                        const projectData = config.projects[proj];
                        const isEnabled = projectData?.enabled;
                        
                        return (
                          <div key={proj} className={`border rounded-2xl p-5 transition-all ${isEnabled ? 'border-amber-400 bg-amber-50/30' : 'border-slate-200 bg-slate-50'}`}>
                            <div className="flex items-center justify-between mb-4">
                              <div className="flex items-center gap-3">
                                <label className="relative inline-flex items-center cursor-pointer">
                                  <input 
                                    type="checkbox" 
                                    className="sr-only peer"
                                    checked={isEnabled || false}
                                    onChange={() => toggleProject(proj)}
                                  />
                                  <div className="w-11 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                                </label>
                                <h4 className="text-lg font-black uppercase text-slate-900 tracking-wider">{proj}</h4>
                              </div>
                              {!isEnabled && (
                                <span className="px-2 py-1 bg-slate-200 text-slate-600 rounded text-[10px] font-bold uppercase">No Access</span>
                              )}
                            </div>

                            {isEnabled && (
                              <div className="pl-14">
                                <div className="text-xs font-bold text-slate-500 mb-3 uppercase tracking-wider">Building Visibility</div>
                                <div className="flex flex-wrap gap-2">
                                  {['A', 'B', 'C', 'D'].map(bldg => {
                                    if (proj === 'olympus' && bldg !== 'A') return null;
                                    if (proj === 'lumina' && bldg === 'D') return null;

                                    const bEnabled = projectData?.buildings?.[bldg] ?? false;
                                    return (
                                      <button
                                        key={bldg}
                                        onClick={() => toggleBuilding(proj, bldg)}
                                        className={`px-3 py-1.5 rounded text-[11px] font-black border transition-all flex items-center gap-1.5 ${
                                          bEnabled 
                                            ? 'bg-slate-900 border-slate-900 text-white'
                                            : 'bg-slate-100 border-slate-200 text-slate-400 hover:border-slate-300'
                                        }`}
                                      >
                                        <span>{bldg}</span>
                                        {bEnabled ? (
                                          <span className="text-emerald-400">✔</span>
                                        ) : (
                                          <span className="text-slate-400">✕</span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTab === 'Functions' && (
                  <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    <div>
                      <h3 className="text-xl font-black text-slate-900 mb-1">Function Permissions</h3>
                      <p className="text-sm text-slate-500 font-medium">Control what actions the user can perform across the system.</p>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                      {Object.entries(groupedFunctions).map(([group, fns]) => (
                        <div key={group} className="border border-slate-200 rounded-2xl p-5 bg-white shadow-sm">
                          <h4 className="text-sm font-black text-slate-900 uppercase tracking-widest mb-4 border-b border-slate-100 pb-2">{group}</h4>
                          <div className="space-y-2">
                            {fns.map(fn => {
                              const isEnabled = config.functions[fn.id];
                              return (
                                <label key={fn.id} className="flex items-center gap-3 p-2 hover:bg-slate-50 rounded-lg cursor-pointer transition-colors">
                                  <div className={`w-5 h-5 rounded border flex items-center justify-center transition-colors ${isEnabled ? 'bg-amber-400 border-amber-400 text-slate-900' : 'border-slate-300 bg-white'}`}>
                                    {isEnabled && <Check size={14} strokeWidth={3} />}
                                  </div>
                                  <input 
                                    type="checkbox" 
                                    className="sr-only" 
                                    checked={isEnabled || false}
                                    onChange={() => toggleFunction(fn.id)}
                                  />
                                  <span className={`text-sm font-bold ${isEnabled ? 'text-slate-900' : 'text-slate-500'}`}>{fn.label}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                
                {(activeTab === 'Buildings' || activeTab === 'Advanced' || activeTab === 'Reports') && (
                  <div className="flex flex-col items-center justify-center h-full text-slate-400">
                    <Layout size={48} className="mb-4 opacity-20" />
                    <p className="font-bold">This section is under construction.</p>
                    <p className="text-sm mt-2">Manage settings from Projects and Functions tabs.</p>
                  </div>
                )}
              </>
            )}

          </div>
        </div>

        {/* FOOTER */}
        <div className="bg-slate-50 border-t border-slate-200 p-4 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-4">
            <button className="text-slate-500 hover:text-slate-800 text-sm font-bold flex items-center gap-2">
              <Users size={16} /> Bulk Assign (Coming Soon)
            </button>
          </div>
          <div className="flex items-center gap-3">
            {onClose && (
              <button onClick={onClose} className="px-6 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-200 transition-colors">
                Cancel
              </button>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};
