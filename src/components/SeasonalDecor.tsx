import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, TreePine, X } from 'lucide-react';
import { useT } from '../i18n';
import { afterNewYearMidnight, countdownTo, greetingYear, nextNewYear, particles, type Season } from '../lib/season';

const pad = (n: number) => String(n).padStart(2, '0');

/** ประกายดาว (ปีใหม่) — ตำแหน่งคงที่ กระจายทั้งหน้าจอ */
const SPARKS = [
  { left: 8, top: 22, size: 14, delay: 0 }, { left: 22, top: 62, size: 9, delay: -1.1 }, { left: 38, top: 14, size: 11, delay: -2 },
  { left: 55, top: 48, size: 16, delay: -0.6 }, { left: 67, top: 20, size: 9, delay: -1.7 }, { left: 79, top: 70, size: 13, delay: -2.3 },
  { left: 91, top: 36, size: 11, delay: -0.9 }, { left: 47, top: 82, size: 10, delay: -1.4 },
];

/**
 * ตกแต่งหน้าเว็บตามเทศกาล: แถบ + สายไฟบนสุด, หิมะ (คริสต์มาส) / กระดาษสีและประกายดาว (ปีใหม่),
 * ป้ายคำอวยพรมุมซ้ายล่าง (ปีใหม่มีนับถอยหลังสู่เที่ยงคืน 1 ม.ค. เวลาไทย)
 * ไม่รับคลิก (ยกเว้นปุ่มปิดป้าย) ไม่พิมพ์ลงกระดาษ และหยุดเคลื่อนไหวเมื่อผู้ใช้ตั้งลดการเคลื่อนไหว
 */
export const SeasonalDecor: React.FC<{ season: Season }> = ({ season }) => {
  const { bi } = useT();
  const flakes = useMemo(() => particles(season === 'christmas' ? 34 : 26), [season]);
  const [now, setNow] = useState(() => new Date());
  const [pillOpen, setPillOpen] = useState(true);

  useEffect(() => { setPillOpen(true); }, [season]);
  useEffect(() => {
    if (season !== 'newyear') return;
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, [season]);

  const year = greetingYear(now);
  const cd = countdownTo(nextNewYear(now), now);
  const celebrating = season === 'newyear' && afterNewYearMidnight(now);

  return (
    <div className={season === 'christmas' ? 'season-christmas' : 'season-newyear'} aria-hidden="true" data-testid="season-decor">
      <div className="season-top">
        <div className="season-stripe" />
        <div className="season-lights" />
      </div>
      <div className="season-layer">
        {flakes.map((p, i) => (
          <span
            key={i}
            className="season-flake"
            data-hue={p.hue}
            style={{ left: `${p.left}%`, width: p.size, height: p.size, ['--dur' as string]: `${p.duration}s`, ['--delay' as string]: `${p.delay}s`, ['--size' as string]: `${p.size}px`, ['--drift' as string]: p.drift }}
          />
        ))}
        {season === 'newyear' && SPARKS.map((s, i) => (
          <span key={i} className="season-spark" style={{ left: `${s.left}%`, top: `${s.top}%`, ['--size' as string]: `${s.size}px`, ['--delay' as string]: `${s.delay}s` }} />
        ))}
      </div>
      {pillOpen && (
        <div className="season-pill print:hidden" aria-hidden="false">
          {season === 'christmas' ? <TreePine size={18} className="text-emerald-300 shrink-0" /> : <Sparkles size={18} className="text-amber-300 shrink-0" />}
          {season === 'christmas' ? (
            <span>{bi('สุขสันต์วันคริสต์มาส', 'Merry Christmas')} · {bi(`สวัสดีปีใหม่ ${year}`, `Happy New Year ${year}`)}</span>
          ) : cd.done || celebrating ? (
            <span>{bi(`สวัสดีปีใหม่ ${year}`, `Happy New Year ${year}`)}</span>
          ) : (
            <span className="flex items-center gap-2">
              <span>{bi(`ปีใหม่ ${year} อีก`, `New Year ${year} in`)}</span>
              <span className="season-digits">{cd.days > 0 ? `${cd.days}d ` : ''}{pad(cd.hours)}:{pad(cd.minutes)}:{pad(cd.seconds)}</span>
            </span>
          )}
          <button type="button" onClick={() => setPillOpen(false)} aria-label={bi('ปิดป้าย', 'Dismiss')}><X size={14} /></button>
        </div>
      )}
    </div>
  );
};
