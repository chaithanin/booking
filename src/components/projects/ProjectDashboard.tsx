import React, { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { getProjectDashboard, STATUS_COLORS, type ProjectDashboard as Dash } from '../../services/projects';
import { formatCurrency } from '../../lib/utils';
import { Stat, errorMessage } from './ui';

/** แดชบอร์ดโครงการ: ตัวเลขรวม + กราฟ (ยอดขายรายเดือน / สถานะ / ตึก / ชั้น / ช่วงราคา / แบบห้อง) */
export const ProjectDashboard: React.FC<{ projectId: string }> = ({ projectId }) => {
  const [data, setData] = useState<Dash | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { setData(null); getProjectDashboard(projectId).then(setData).catch((e) => setError(errorMessage(e))); }, [projectId]);
  if (error) return <div className="p-4 text-sm text-rose-600">{error}</div>;
  if (!data) return <div className="p-4 text-sm text-slate-500">Loading dashboard…</div>;
  const u = data.units;
  const money = (n: number) => (n >= 1e6 ? `฿${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : `฿${formatCurrency(n)}`);
  const statusColor = (name: string) => ({ Available: STATUS_COLORS.AVAILABLE.fill, Holding: STATUS_COLORS.HOLDING.fill, Reserved: STATUS_COLORS.RESERVED.fill, Booked: STATUS_COLORS.BOOKED.fill, Sold: STATUS_COLORS.SOLD.fill, Inactive: STATUS_COLORS.NO_ACTIVE.fill }[name] ?? '#94a3b8');
  const card = 'rounded-2xl border border-slate-200 bg-white p-4';
  const title = 'text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2';
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
        <Stat label="Total Units" value={u.total} />
        <Stat label="Available" value={u.available} tone="text-emerald-600" />
        <Stat label="Holding" value={u.holding} tone="text-amber-600" />
        <Stat label="Reserved" value={u.reserved + u.booked} tone="text-orange-600" sub={u.booked ? `${u.booked} waiting payment` : undefined} />
        <Stat label="Sold" value={u.sold} tone="text-rose-600" />
        <Stat label="Sales Value" value={money(data.salesValue)} sub={`Inventory ${money(data.inventoryValue)}`} />
        <Stat label="Average Price" value={money(data.averagePrice)} />
        <Stat label="Occupancy" value={`${Math.round(data.occupancy * 100)}%`} sub="sold + booked + reserved" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={card}>
          <div className={title}>Sales by Month (units)</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.salesByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 10 }} tickFormatter={(m: string) => m.slice(5)} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip formatter={(v: number, n: string) => (n === 'value' ? money(v) : v)} />
                <Line type="monotone" dataKey="units" stroke="#c9a84c" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <div className={title}>Units by Status</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.unitsByStatus} dataKey="value" nameKey="name" innerRadius={45} outerRadius={80} paddingAngle={2}>
                  {data.unitsByStatus.map((s) => <Cell key={s.name} fill={statusColor(s.name)} />)}
                </Pie>
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <div className={title}>Sales by Building</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.salesByBuilding}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="sold" name="Sold" stackId="a" fill={STATUS_COLORS.SOLD.fill} />
                <Bar dataKey="available" name="Available" stackId="a" fill={STATUS_COLORS.AVAILABLE.fill} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <div className={title}>Sales by Floor</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.salesByFloor}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="sold" name="Sold" stackId="a" fill={STATUS_COLORS.SOLD.fill} />
                <Bar dataKey="available" name="Available" stackId="a" fill={STATUS_COLORS.AVAILABLE.fill} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <div className={title}>Price Range</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.priceRange}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="total" name="Units" fill="#64748b" />
                <Bar dataKey="sold" name="Sold" fill={STATUS_COLORS.SOLD.fill} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className={card}>
          <div className={title}>Room Type Performance</div>
          <table className="w-full text-xs">
            <thead className="text-[9px] uppercase text-slate-400 font-black"><tr><th className="text-left py-1">Type</th><th className="text-right">Units</th><th className="text-right">Sold</th><th className="text-right">Available</th><th className="text-right">Sales value</th></tr></thead>
            <tbody>
              {data.roomTypePerformance.map((t) => (
                <tr key={t.name} className="border-t border-slate-100"><td className="py-1 font-bold">{t.name}</td><td className="text-right">{t.total}</td><td className="text-right text-rose-600 font-bold">{t.sold}</td><td className="text-right text-emerald-600">{t.available}</td><td className="text-right">{money(t.value)}</td></tr>
              ))}
              {!data.roomTypePerformance.length && <tr><td colSpan={5} className="py-3 text-slate-400 text-center">No units yet</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
