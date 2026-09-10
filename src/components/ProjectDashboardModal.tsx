import React from 'react';
import { Room, SaleUser } from '../types';
import { PROJECTS } from '../constants';
import { getProjectSummaryData } from '../services/agencyPermission';
import { UserPermissionConfig } from '../services/userPermission';
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Sparkles,
  Lock,
  Layers,
  ArrowRight,
  Clock,
  Tag,
  ShieldCheck,
  X,
  Compass
} from 'lucide-react';
import { motion } from 'motion/react';
import { useT } from '../i18n';

interface ProjectDashboardModalProps {
  agencyUser: SaleUser;
  userPermissions: UserPermissionConfig | null;
  allRooms: Room[];
  currentProjectId?: string;
  onSelectProject: (projectId: string) => void;
  onClose?: () => void;
  isChangeProjectMode?: boolean;
}

export const ProjectDashboardModal: React.FC<ProjectDashboardModalProps> = ({
  agencyUser,
  userPermissions,
  allRooms,
  currentProjectId,
  onSelectProject,
  onClose,
  isChangeProjectMode = false
}) => {
  const { bi } = useT();
  // Map assigned permissions to full project metadata
  const availableProjects = PROJECTS.filter((proj) => {
    if (agencyUser.isAdmin) return true;
    if (!userPermissions) return true; // Default allow if not loaded
    const pConf = userPermissions.projects[proj.id.toLowerCase()];
    return pConf && pConf.enabled !== false;
  }).map((proj) => {
    const summary = getProjectSummaryData(proj.id, allRooms);
    return {
      ...summary,
      project: proj
    };
  });

  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center p-4 md:p-6 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="w-full max-w-5xl bg-slate-900 text-white rounded-3xl overflow-hidden shadow-2xl border border-slate-800 my-auto flex flex-col max-h-[92vh]"
      >
        {/* HEADER BAR */}
        <div className="p-6 md:p-8 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[#c9a84c]/20 border border-[#c9a84c]/40 flex items-center justify-center text-[#c9a84c] shadow-lg shrink-0">
              <Compass size={26} />
            </div>
            <div>
              <div className="flex items-center gap-2 text-xs font-black text-[#c9a84c] uppercase tracking-widest">
                <ShieldCheck size={14} />
                <span>Agency Partner Portal • @{agencyUser.id}</span>
              </div>
              <h2 className="text-2xl md:text-3xl font-black font-display text-white tracking-tight mt-0.5">
                {bi('Select Your Project / เลือกโครงการ')}
              </h2>
              <p className="text-xs font-medium text-slate-400 mt-1">
                You have authorized access to {availableProjects.length} property projects. Choose a project to open.
              </p>
            </div>
          </div>

          {isChangeProjectMode && onClose && (
            <button
              onClick={onClose}
              className="p-2.5 rounded-full bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
            >
              <X size={20} />
            </button>
          )}
        </div>

        {/* CONTENT - PROJECT CARDS GRID */}
        <div className="p-6 md:p-8 overflow-y-auto space-y-6 flex-1">
          {availableProjects.length === 0 ? (
            <div className="p-12 text-center bg-slate-800/50 rounded-2xl border border-slate-800 space-y-3">
              <Lock size={36} className="mx-auto text-amber-500 opacity-80" />
              <h3 className="text-lg font-bold text-white">No Assigned Projects</h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Your agency account currently has no active project permissions assigned. Please contact your system administrator to enable project access.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {availableProjects.map((projData) => {
                const summary = projData;
                const proj = projData.project;
                const isCurrent = currentProjectId === proj.id;

                return (
                  <div
                    key={proj.id}
                    onClick={() => onSelectProject(proj.id)}
                    className={`group relative rounded-2xl overflow-hidden border transition-all duration-300 flex flex-col cursor-pointer ${
                      isCurrent
                        ? 'border-[#c9a84c] bg-slate-800/90 ring-2 ring-[#c9a84c]/50 shadow-xl'
                        : 'border-slate-800 bg-slate-800/40 hover:border-slate-700 hover:bg-slate-800/80 hover:shadow-xl hover:-translate-y-1'
                    }`}
                  >
                    {/* CARD COVER IMAGE */}
                    <div className="relative h-44 w-full bg-slate-950 overflow-hidden">
                      <img
                        src={summary.image}
                        alt={proj.name}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 opacity-90 group-hover:opacity-100"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/40 to-transparent" />

                      {/* BADGES ON IMAGE */}
                      <div className="absolute top-3 left-3 flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-md text-[#c9a84c] border border-[#c9a84c]/30 text-[10px] font-black uppercase tracking-wider">
                          {proj.type}
                        </span>
                        {isCurrent && (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-md">
                            <CheckCircle2 size={12} />
                            Active
                          </span>
                        )}
                      </div>

                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between">
                        <div>
                          <h3 className="text-xl font-black font-display text-white tracking-tight leading-snug drop-shadow-md">
                            {proj.name}
                          </h3>
                        </div>
                      </div>
                    </div>

                    {/* CARD BODY & STATS */}
                    <div className="p-5 space-y-4 flex-1 flex flex-col justify-between">
                      <div className="space-y-3">
                        {/* STATS GRID */}
                        <div className="grid grid-cols-2 gap-2 bg-slate-900/60 p-3 rounded-xl border border-slate-800/80">
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Available Units</div>
                            <div className="text-lg font-black text-emerald-400 font-display">
                              {summary.availableUnits} <span className="text-xs font-normal text-slate-400">/ {summary.totalUnits}</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] font-bold text-slate-400 uppercase">Updated</div>
                            <div className="text-xs font-bold text-slate-300 mt-1 flex items-center gap-1">
                              <Clock size={12} className="text-slate-400" />
                              <span>Live Sync</span>
                            </div>
                          </div>
                        </div>

                        {/* PROMOTION ANNOUNCEMENT */}
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-[11px] font-medium flex items-start gap-2">
                          <Sparkles size={14} className="text-amber-400 shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{summary.latestPromotion}</span>
                        </div>

                        {/* BUILDING ACCESS BADGES */}
                        <div className="space-y-1">
                          <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Building Access:</div>
                          <div className="flex flex-wrap gap-1">
                            {(() => {
                              if (agencyUser.isAdmin) return <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-bold border border-emerald-500/30">ALL Buildings</span>;
                              if (!userPermissions) return <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] font-bold border border-slate-700">Loading...</span>;
                              
                              const pConf = userPermissions.projects[proj.id.toLowerCase()];
                              if (!pConf || pConf.enabled === false) return <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[9px] font-bold border border-rose-500/30">No Access</span>;
                              
                              const buildings = ['A', 'B', 'C', 'D'];
                              const relevantBuildings = buildings.filter(b => {
                                if (proj.id.toLowerCase() === 'olympus' && b !== 'A') return false;
                                if (proj.id.toLowerCase() === 'lumina' && b === 'D') return false;
                                return true;
                              });

                              const hasAll = relevantBuildings.every(b => pConf.buildings?.[b] !== false);
                              if (hasAll) return <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-bold border border-emerald-500/30">ALL Buildings</span>;

                              return relevantBuildings.map(bldg => {
                                const bEnabled = pConf.buildings?.[bldg] ?? false;
                                return (
                                  <span key={bldg} className={`flex items-center gap-1 px-2 py-0.5 rounded text-[9px] font-bold border ${bEnabled ? 'bg-slate-800 text-slate-200 border-slate-700' : 'bg-slate-900 text-slate-600 border-slate-800'}`}>
                                    {bldg} {bEnabled ? <span className="text-emerald-400">✔</span> : <span className="text-slate-600">✕</span>}
                                  </span>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      </div>

                      {/* OPEN PROJECT BUTTON */}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectProject(proj.id);
                        }}
                        className={`w-full py-3 rounded-xl font-display font-black text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 shadow-lg ${
                          isCurrent
                            ? 'bg-[#c9a84c] text-slate-950 hover:bg-[#b8973b]'
                            : 'bg-slate-800 text-white hover:bg-[#c9a84c] hover:text-slate-950'
                        }`}
                      >
                        <span>{bi('Open Project (เข้าสู่โครงการ)')}</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="p-4 md:p-6 bg-slate-950 border-t border-slate-800 text-center text-xs text-slate-500 flex items-center justify-between">
          <span>Chaithanin Co.,LTD • Property Access System</span>
          <span className="font-mono text-[10px] text-slate-600">ID: {agencyUser.id}</span>
        </div>
      </motion.div>
    </div>
  );
};
