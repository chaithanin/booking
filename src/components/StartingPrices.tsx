import React from 'react';
import { Tag } from 'lucide-react';
import { useT } from '../i18n';
import { cn, formatCurrency } from '../lib/utils';
import { formatMillions, startingPriceSaving, type StartingPrice } from '../lib/startingPrices';

/**
 * แถบ "ราคาเริ่มต้นของแต่ละโครงการ" บนหน้า Home — กดการ์ดเพื่อเข้าไปดูโครงการนั้น
 */
export const StartingPrices: React.FC<{
  items: StartingPrice[];
  onSelect: (p: StartingPrice) => void;
}> = ({ items, onSelect }) => {
  const { bi } = useT();
  if (items.length === 0) return null;
  return (
    <section
      data-testid="starting-prices"
      aria-label={bi('ราคาเริ่มต้นของแต่ละโครงการ', 'Starting price by project')}
      className="bg-white border border-slate-200/90 rounded-2xl shadow-sm p-3 sm:p-4 mb-4 sm:mb-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 mb-3">
        <h2 className="flex items-center gap-2 text-sm sm:text-base font-display font-black uppercase tracking-tight text-slate-900">
          <Tag size={16} className="text-[#c9a84c]" />
          {bi('ราคาเริ่มต้นของแต่ละโครงการ', 'Starting price by project')}
        </h2>
        <p className="text-[11px] text-slate-400">
          {bi('หน่วย: บาท · ราคาอ้างอิง อาจเปลี่ยนแปลงโดยไม่แจ้งล่วงหน้า', 'THB · Reference only, subject to change without prior notice')}
        </p>
      </div>
      <ul className="flex gap-2.5 overflow-x-auto pb-1 scrollbar-thin snap-x">
        {items.map((p) => {
          const saving = startingPriceSaving(p);
          return (
            <li key={p.label} className="shrink-0 snap-start">
              <button
                type="button"
                onClick={() => onSelect(p)}
                className="group w-[168px] h-full text-left rounded-xl border border-slate-200 bg-slate-50 hover:bg-white hover:border-[#c9a84c] hover:shadow-md focus-visible:outline-2 focus-visible:outline-[#c9a84c] transition-all p-3 flex flex-col gap-1.5"
              >
                <div className="flex items-center gap-2 min-h-[34px]">
                  <span className="w-9 h-9 shrink-0 rounded-lg bg-white border border-slate-200 p-0.5 flex items-center justify-center">
                    <img src={p.logo} alt="" className="max-w-full max-h-full object-contain" referrerPolicy="no-referrer" />
                  </span>
                  <span className="text-[11px] font-black leading-tight text-slate-700 group-hover:text-slate-900">{p.label}</span>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400">{bi('เริ่มต้น', 'From')}</span>
                  <span className="text-lg font-display font-black text-slate-900 tabular-nums">{formatMillions(p.price)}</span>
                </div>
                <div className="text-[11px] tabular-nums text-slate-500">฿{formatCurrency(p.price)}</div>
                <div className="mt-auto pt-0.5 min-h-[18px]">
                  {p.presale ? (
                    <span className="inline-block rounded-full bg-sky-100 text-sky-700 px-2 py-0.5 text-[10px] font-black uppercase">Pre-sale</span>
                  ) : saving > 0 ? (
                    <span className={cn('text-[10px] tabular-nums')}>
                      <s className="text-slate-400">{formatCurrency(p.listPrice!)}</s>{' '}
                      <span className="font-black text-emerald-600">−{formatCurrency(saving)}</span>
                    </span>
                  ) : null}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default StartingPrices;
