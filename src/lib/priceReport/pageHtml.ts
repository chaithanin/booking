import { floorNotes, formatSqm, formatTablePrice, type FloorReport, type UnitRow } from './model';
import { REPORT_COLORS as C, reportFooter, reportHeaderDate, textOn, type ReportMeta } from './meta';

/**
 * หน้ารายงานหนึ่งชั้นเป็น HTML ล้วน (style ในตัว) ขนาด A3 แนวนอน
 * ใช้ทั้งพรีวิวในแอปและหน้าต่างพิมพ์ จึงไม่พึ่ง class ของ Tailwind
 */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const FONT = "'PriceReportInter', Inter, 'Segoe UI', Arial, sans-serif";

export function floorPageHtml(f: FloorReport, meta: ReportMeta, planSrc: string | null, page: number, total: number): string {
  const W = f.decimals ? [900, 700, 1480, 1960, 1960] : [940, 720, 1540, 1720, 1720];
  const mm = (tw: number) => `${(tw / 56.693).toFixed(2)}mm`;
  const td = (style: string, html: string, extra = '') => `<td${extra} style="border:0.18mm solid #${C.border};padding:0 1.6mm;height:8.55mm;${style}">${html}</td>`;
  const head = [f.project.unitLabel, f.sizeUnit, 'Type', 'TQ (THB)', 'FQ (THB)']
    .map((h, i) => `<th style="background:#${i === 3 ? C.teal : C.brown};color:#fff;height:10.2mm;font-weight:700;font-size:11pt;border:0.18mm solid #${C.border};padding:0 1.6mm;text-align:${i < 2 ? 'center' : i === 2 ? 'left' : 'right'};width:${mm(W[i])}">${h}</th>`)
    .join('');
  const rows = f.rows
    .map((r) => {
      if (r.kind === 'lobby') return `<tr>${td(`background:#${C.lobbyBg};color:#${C.grey};text-align:center`, `${esc(r.label)}&nbsp;&nbsp;Lobby`, ' colspan="5"')}</tr>`;
      const u = r as UnitRow;
      const price = (v: number | null, c: string) => td(`text-align:right;font-weight:${v === null ? 400 : 700};color:#${v === null ? C.grey : c}`, formatTablePrice(v, f.decimals));
      return `<tr>${td(`text-align:center;font-weight:700;background:${u.color ? `#${u.color}` : '#fff'};color:#${textOn(u.color)};padding:0`, esc(u.code))}${td('text-align:center;padding:0', formatSqm(u.sqm))}${td('', esc(u.type))}${
        u.sold ? td(`text-align:center;font-weight:700;color:#${C.soldRed};background:#${C.soldBg}`, 'SOLD', ' colspan="2"') : price(u.tq, C.teal) + price(u.fq, C.brown)
      }</tr>`;
    })
    .join('');
  const legend = `<span style="color:#${C.teal};font-weight:700">TQ</span> = Thai Quota price&nbsp;&nbsp;&nbsp;&nbsp; <span style="color:#${C.brown};font-weight:700">FQ</span> = Foreign Quota price&nbsp;&nbsp;&nbsp;&nbsp; <span style="color:#${C.soldRed};font-weight:700">SOLD</span> = Unit sold${
    f.decimals && f.plan ? '&nbsp;&nbsp;&nbsp;&nbsp; Prices on the plan are rounded to the nearest baht' : ''
  }`;
  const notes = floorNotes(f).map((n) => `<div style="margin-top:1.6mm">${esc(n)}</div>`).join('');
  return `<section class="pr-page" style="position:relative;box-sizing:border-box;width:420mm;height:297mm;padding:6mm 12mm 0 12mm;background:#fff;color:#${C.ink};font-family:${FONT};font-size:11.5pt;overflow:hidden;page-break-after:always;break-after:page">
  <div style="display:flex;justify-content:space-between;align-items:flex-end;height:15mm">
    <img src="${f.project.logo}" alt="${esc(f.project.name)}" style="height:11.3mm">
    <div style="font-size:11pt"><b>${esc(f.project.reportTitle)}</b><span style="color:#555">&nbsp;&nbsp;&nbsp;${esc(reportHeaderDate(meta))}</span></div>
  </div>
  <div style="font-size:18pt;font-weight:700;color:#${C.brown};margin:3mm 0 2.5mm">${esc(f.title)}</div>
  <div style="display:flex;align-items:center;gap:4.2mm">
    <table style="border-collapse:collapse;table-layout:fixed;flex:none;font-size:11.5pt">${`<thead><tr>${head}</tr></thead><tbody>${rows}</tbody>`}</table>
    ${
      planSrc
        ? `<div style="flex:1;text-align:center;font-size:10pt"><img src="${planSrc}" alt="${esc(f.title)} plan" style="width:100%;display:block;max-height:215mm;object-fit:contain"><div style="margin-top:3mm">${legend}</div>${notes}</div>`
        : ''
    }
  </div>
  ${planSrc ? '' : `<div style="margin-top:5mm;font-size:10pt">${legend}${notes}</div>`}
  <div style="position:absolute;left:12mm;right:12mm;bottom:5mm;display:flex;justify-content:space-between;font-size:8.5pt;color:#666">
    <span>${esc(reportFooter(meta))}</span><span>Page ${page} / ${total}</span>
  </div>
</section>`;
}

/** เอกสารเต็มสำหรับหน้าต่างพิมพ์ */
export function printDocumentHtml(pages: string[], title: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@font-face{font-family:'PriceReportInter';font-weight:600;src:url(/price-report/Inter-SemiBold.woff2) format('woff2')}
@font-face{font-family:'PriceReportInter';font-weight:700;src:url(/price-report/Inter-Bold.woff2) format('woff2')}
@page{size:A3 landscape;margin:0}
html,body{margin:0;background:#888}
body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pr-page{margin:6mm auto;box-shadow:0 1px 6px rgba(0,0,0,.3)}
@media print{html,body{background:#fff}.pr-page{margin:0;box-shadow:none}}
</style></head><body>${pages.join('\n')}</body></html>`;
}
