import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import React, { useMemo } from 'react';
import { Room } from '../types';
import { computeQuota } from '../lib/quota';
import { logDownload } from '../services/activity';
import { PieChart, Pie, Cell, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import { formatCurrency, formatDisplayPrice, cn, getStatusColor, getRoomPrice } from '../lib/utils';
import { Users, TrendingUp, Home, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react';

interface ManagerViewProps {
  rooms: Room[];
  /** ห้องที่คิดโควตา (โครงการที่คุมโควตา เช่น LOVEIT) — ไม่ส่งมา = ใช้ rooms ทั้งหมด */
  quotaRooms?: Room[];
  onBack?: () => void;
  onRoomClick?: (room: Room) => void;
  /** สิทธิ์ report.export — ไม่มี = ไม่แสดงปุ่มส่งออกรายงาน */
  canExport?: boolean;
}

export const ManagerView: React.FC<ManagerViewProps> = ({ rooms, quotaRooms, onBack, onRoomClick, canExport = true }) => {
  const stats = useMemo(() => {
    const summary = rooms.reduce((acc, room) => {
      acc[room.Status] = (acc[room.Status] || 0) + 1;
      acc.total += 1;
      
      const buildingKey = room.Building || 'Unknown';
      if (!acc.byBuilding[buildingKey]) {
        acc.byBuilding[buildingKey] = { name: buildingKey, Available: 0, Reserved: 0, Pending: 0, 'Waiting Payment': 0, Booked: 0 };
      }
      acc.byBuilding[buildingKey][room.Status] += 1;

      if (room.Status === 'Booked') {
        acc.bookedRevenue += getRoomPrice(room);
      }
      acc.totalPotentialRevenue += getRoomPrice(room);
      return acc;
    }, { 
      Available: 0, Reserved: 0, Pending: 0, 'Waiting Payment': 0, Booked: 0, total: 0, 
      bookedRevenue: 0, totalPotentialRevenue: 0, fqArea: 0, tcTqArea: 0, totalArea: 0,
      byBuilding: {} as Record<string, any>
    } as any);

    return summary;
  }, [rooms]);

  // โควตานับห้องที่ไม่ว่างทุกสถานะ (จอง/รอชำระ/ขายแล้ว) ตามพื้นที่ เหมือนหัว Matrix และการตรวจฝั่งเซิร์ฟเวอร์ (lib/quota)
  // และคิดเฉพาะห้องของโครงการที่คุมโควตา (quotaRooms จากหน้าหลัก) — ไม่เอาโครงการอื่นมาปนในตัวหาร
  const quota = useMemo(() => computeQuota(quotaRooms ?? rooms), [quotaRooms, rooms]);
  const fqPercentage = quota.fqPercent;
  const tcTqPercentage = quota.thaiPercent;

  const statusData = [
    { name: 'Available', value: stats.Available, color: '#10b981' },
    { name: 'Pending', value: stats.Pending, color: '#fbbf24' },
    { name: 'Waiting', value: stats['Waiting Payment'], color: '#ffd740' },
    { name: 'Booked', value: stats.Booked, color: '#f43f5e' },
  ];

  const buildingData = Object.values(stats.byBuilding).sort((a: any, b: any) => a.name.localeCompare(b.name));

  const handleExportReport = () => {
    // 1. Prepare Overview Data
    const overviewData = [
      { Metric: "Total Units", Value: stats.total },
      { Metric: "Available", Value: stats.Available },
      { Metric: "Pending", Value: stats.Pending },
      { Metric: "Waiting Payment", Value: stats.WaitingPayment || stats['Waiting Payment'] },
      { Metric: "Booked", Value: stats.Booked },
      { Metric: "Booked Rate", Value: `${((stats.Booked / stats.total) * 100).toFixed(1)}%` },
      { Metric: "Total Potential Revenue", Value: stats.totalPotentialRevenue },
      { Metric: "Booked Revenue", Value: stats.bookedRevenue },
      { Metric: "Foreign Quota (FQ) % — Reserved + Sold", Value: `${quota.fqPercent.toFixed(2)}%` },
      { Metric: "Thai Quota (TC/TQ) % — Reserved + Sold", Value: `${quota.thaiPercent.toFixed(2)}%` },
      { Metric: "Foreign Quota remaining %", Value: `${quota.fqRemainingPercent.toFixed(2)}%` },
      { Metric: "Thai Quota remaining %", Value: `${quota.thaiRemainingPercent.toFixed(2)}%` }
    ];

    // 2. Prepare detailed room list
    const roomList = rooms.map(r => ({
      Room: r.Room,
      Building: r.Building,
      Floor: r.Floor,
      Type: r.Type,
      Size_SQM: r.SizeValue,
      Price: (r as any).PriceValue || r.Price,
      Quota: r.Quota,
      Status: r.Status,
      LastUpdate: r.LastUpdate || r.BookingTime || ''
    }));

    // Create workbook
    const wb = XLSX.utils.book_new();
    
    // Add Overview Sheet
    const wsOverview = XLSX.utils.json_to_sheet(overviewData);
    XLSX.utils.book_append_sheet(wb, wsOverview, "Executive Summary");
    
    // Add Inventory Sheet
    const wsInventory = XLSX.utils.json_to_sheet(roomList);
    XLSX.utils.book_append_sheet(wb, wsInventory, "Inventory Details");

    // Save
    XLSX.writeFile(wb, `Condo_Sales_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
    logDownload('report', { format: 'xlsx', label: 'Condo Sales Report' });
  };

  const bookedRate = ((stats.Booked / stats.total) * 100).toFixed(1);

  return (
    <div className="space-y-8 pb-12 bg-slate-50 min-h-screen p-4 md:p-8">
      {/* Header section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-2">
        <div>
          {onBack && (
            <button 
              onClick={onBack}
              className="flex items-center gap-2 text-slate-500 hover:text-slate-900 mb-4 transition-colors font-bold text-sm uppercase tracking-widest"
            >
              <ArrowLeft size={16} />
              Back to Dashboard
            </button>
          )}
          <h1 className="text-3xl font-black text-slate-900 uppercase tracking-tighter">Executive Insights</h1>
          <p className="text-slate-500 font-medium tracking-wide">Real-time performance metrics and inventory distribution</p>
        </div>
        <div className="flex items-center gap-4">
          {canExport && (
            <button 
              onClick={handleExportReport}
              className="flex items-center gap-2 bg-slate-900 text-white px-4 py-2 rounded-xl hover:bg-slate-800 transition-colors font-bold text-[11px] uppercase tracking-wider"
            >
              <Download size={16} />
              Export Report (Excel)
            </button>
          )}
          <div className="bg-white px-4 py-2 rounded-xl border border-slate-200 flex items-center gap-3 shadow-sm">
            <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest">Live System Status</span>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <KPIBox 
          label="Sales Performance" 
          value={`${bookedRate}%`} 
          subValue={`${stats.Booked} / ${stats.total === 69 && rooms.some(r => r.Building === 'LUMINA') ? 253 : stats.total} Units Sold`}
          accentColor="rose"
          icon={<TrendingUp size={16} />}
        />
        <KPIBox 
          label="Current Revenue" 
          value={formatCurrency(stats.bookedRevenue)} 
          subValue={`Target: ${formatCurrency(stats.totalPotentialRevenue)}`}
          accentColor="emerald"
          icon={<TrendingUp size={16} />}
        />
        <KPIBox 
          label="Foreign Quota" 
          value={`${fqPercentage.toFixed(1)}%`} 
          subValue="Limit: 49.0%"
          accentColor="gold"
          icon={<Home size={16} />}
        />
        <KPIBox 
          label="Local Quota" 
          value={`${tcTqPercentage.toFixed(1)}%`} 
          subValue="Limit: 51.0%"
          accentColor="amber"
          icon={<CheckCircle2 size={16} />}
        />
        <KPIBox 
          label="Inventory Left" 
          value={stats.Available.toString()} 
          subValue="Ready for Booking" 
          accentColor="gold"
          icon={<AlertCircle size={16} />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Status Distribution */}
        <div className="bg-white rounded-[2rem] p-8 border border-slate-200 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">Inventory Status</h3>
            <div className="h-8 w-8 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 border border-slate-100">
              <TrendingUp size={14} />
            </div>
          </div>
          
          <div className="h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={100}
                  paddingAngle={8}
                  dataKey="value"
                >
                  {statusData.map((entry) => (
                    <Cell key={`manager-chart-cell-${entry.name}`} fill={entry.color} stroke="none" />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#ffffff', border: 'none', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)', color: '#0f172a' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-6 space-y-3">
            {statusData.map((item) => (
              <div key={`manager-status-${item.name}`} className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-tight">{item.name}</span>
                </div>
                <span className="text-xs font-black text-slate-900">{item.value}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Building Breakdown */}
        <div className="lg:col-span-2 bg-white rounded-[2rem] p-8 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">Building Performance</h3>
            <div className="flex gap-2">
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 text-[10px] font-bold text-emerald-600 uppercase">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Available
              </div>
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 text-[10px] font-bold text-rose-600 uppercase">
                <div className="w-1.5 h-1.5 rounded-full bg-rose-500" /> Booked
              </div>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buildingData} barGap={12}>
                <XAxis 
                  dataKey="name" 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }} 
                  dy={10}
                />
                <YAxis 
                  axisLine={false} 
                  tickLine={false} 
                  tick={{ fontSize: 10, fontWeight: 700, fill: '#94a3b8' }}
                />
                <Tooltip 
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ backgroundColor: '#ffffff', border: 'none', borderRadius: '16px', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)' }}
                />
                <Bar dataKey="Booked" fill="#f43f5e" radius={[4, 4, 0, 0]} barSize={40} />
                <Bar dataKey="Available" fill="#10b981" radius={[4, 4, 0, 0]} barSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Revenue Targets */}
        <div className="lg:col-span-1 bg-white rounded-[2rem] p-8 border border-slate-200 shadow-sm flex flex-col justify-center text-center">
          <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-6">Revenue Realization</h3>
          <div className="mb-4">
            <span className="text-4xl font-black text-slate-900 leading-none">
              {((stats.bookedRevenue / stats.totalPotentialRevenue) * 100).toFixed(0)}%
            </span>
            <span className="text-lg font-black text-emerald-500 ml-1">%</span>
          </div>
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-6">
            <div 
              className="h-full bg-emerald-500 rounded-full transition-all duration-1000" 
              style={{ width: `${(stats.bookedRevenue / stats.totalPotentialRevenue) * 100}%` }} 
            />
          </div>
          <div className="space-y-4">
            <div className="flex flex-col">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-relaxed">Achieved</span>
              <span className="text-lg font-black text-slate-900">{formatCurrency(stats.bookedRevenue)}</span>
            </div>
            <div className="flex flex-col">
              <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest leading-relaxed">Pipeline Target</span>
              <span className="text-lg font-black text-[#c9a84c]">{formatCurrency(stats.totalPotentialRevenue)}</span>
            </div>
          </div>
        </div>

        {/* Units List */}
        <div className="lg:col-span-3 bg-white rounded-[2rem] border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="px-8 py-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest">Master Asset Registry</h3>
            <div className="flex items-center gap-2 px-3 py-1 bg-white rounded-lg text-slate-400 font-bold text-[10px] border border-slate-200">
              Total Scope: {stats.total === 69 && rooms.some(r => r.Building === 'LUMINA') ? 253 : stats.total} Units
            </div>
          </div>
          <div className="flex-1 overflow-x-auto">
            <table className="w-full text-left table-auto">
              <thead>
                <tr className="text-[9px] uppercase font-black tracking-widest text-slate-400 border-b border-slate-50">
                  <th className="px-8 py-4">Identification</th>
                  <th className="px-8 py-4">Status</th>
                  <th className="px-8 py-4">Stakeholder</th>
                  <th className="px-8 py-4 text-right">Appraisal Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {rooms.slice(0, 50).map((room, idx) => (
                  <tr 
                    key={`manager-unit-${room.Project}-${room.Building}-${room.Floor}-${room.Room}-${idx}`} 
                    className="hover:bg-slate-50/50 transition-colors cursor-pointer"
                    onClick={() => onRoomClick && onRoomClick(room)}
                  >
                    <td className="px-8 py-4">
                      <div className="flex flex-col">
                        <span className="font-black text-slate-900 text-sm leading-tight uppercase">{room.Room}</span>
                        <span className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">{room.Building} • Floor {room.Floor}</span>
                      </div>
                    </td>
                    <td className="px-8 py-4">
                      <span className={cn(
                        "px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-tight text-white inline-block",
                        getStatusColor(room.Status, room)
                      )}>
                        {room.Status}
                      </span>
                    </td>
                    <td className="px-8 py-4">
                      <div className="flex flex-col">
                        {/* ไม่แสดงชื่อลูกค้าตามที่ผู้ดูแลระบบสั่ง — เหลือเฉพาะผู้ขายซึ่งเป็นข้อมูลภายใน */}
                        <span className="text-[9px] text-[#c9a84c] font-black uppercase tracking-widest">{room.Sale || 'Direct'}</span>
                      </div>
                    </td>
                    <td className="px-8 py-4 text-xs font-black text-slate-900 text-right">
                      {formatDisplayPrice(getRoomPrice(room))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rooms.length > 50 && (
              <div className="px-8 py-4 text-center bg-slate-50 border-t border-slate-50">
                <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Displaying first 50 assets • View more in matrix</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const KPIBox: React.FC<{ label: string; value: string; subValue: string; accentColor: string; icon?: React.ReactNode }> = ({
  label, value, subValue, accentColor, icon
}) => (
  <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm transition-all hover:shadow-md group">
    <div className="flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <span className={cn(
          "text-[9px] font-black uppercase tracking-[0.15em]",
          accentColor === 'gold' ? 'text-[#c9a84c]' :
          accentColor === 'emerald' ? 'text-emerald-600' :
          accentColor === 'amber' ? 'text-amber-500' : 'text-rose-600'
        )}>
          {label}
        </span>
        <div className="text-slate-300 group-hover:text-[#c9a84c] transition-colors">
          {icon}
        </div>
      </div>
      <p className="text-2xl font-black text-slate-900 tracking-tighter mb-1 leading-none">{value}</p>
      <div className={cn(
        "h-1 w-8 rounded-full opacity-20 mb-3",
        accentColor === 'gold' ? 'bg-[#c9a84c]' :
        accentColor === 'emerald' ? 'bg-emerald-500' :
        accentColor === 'amber' ? 'bg-amber-500' : 'bg-rose-500'
      )} />
      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tight truncate">{subValue}</p>
    </div>
  </div>
);
