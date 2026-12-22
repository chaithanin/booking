import { floorNotes, formatSqm, formatTablePrice, type PriceReport, type UnitRow } from './model';
import { renderFloorPlan } from './render';
import { REPORT_COLORS as C, reportFooter, reportHeaderDate, textOn, type ReportMeta } from './meta';

/**
 * PDF ของรายงานราคารายชั้น — A3 แนวนอน หน้าละหนึ่งชั้น ข้อความเป็นตัวอักษรจริง (ค้นหา/คัดลอกได้)
 * ผังเป็นรูปที่วาดป้ายราคาแล้ว
 */
export async function buildPriceReportPdf(report: PriceReport, meta: ReportMeta, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const { default: jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3', compress: true });
  const PW = 420;
  const PH = 297;
  const M = 12;
  const rgb = (hex: string): [number, number, number] => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
  const fill = (hex: string) => pdf.setFillColor(...rgb(hex));
  const color = (hex: string) => pdf.setTextColor(...rgb(hex));
  const font = (style: 'normal' | 'bold', size: number) => {
    pdf.setFont('helvetica', style);
    pdf.setFontSize(size);
  };

  const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = report.project.logo;
  });
  const LOGO_H = 11.3;

  const total = report.floors.length;
  for (let p = 0; p < total; p++) {
    const f = report.floors[p];
    if (p > 0) pdf.addPage('a3', 'landscape');

    // หัวกระดาษ
    pdf.addImage(logoImg, report.project.logoType === 'png' ? 'PNG' : 'JPEG', M, 6, LOGO_H * report.project.logoAspect, LOGO_H);
    font('bold', 11);
    color(C.ink);
    const dateText = `   ${reportHeaderDate(meta)}`;
    font('normal', 11);
    const dateW = pdf.getTextWidth(dateText);
    color('555555');
    pdf.text(dateText, PW - M, 21, { align: 'right' });
    font('bold', 11);
    color(C.ink);
    pdf.text(report.project.reportTitle, PW - M - dateW, 21, { align: 'right' });

    font('bold', 18);
    color(C.brown);
    pdf.text(f.title, M, 31);

    // ตาราง
    const Wtw = f.decimals ? [900, 700, 1480, 1960, 1960] : [940, 720, 1540, 1720, 1720];
    const W = Wtw.map((w) => w / 56.693);
    const TW = W.reduce((a, b) => a + b, 0);
    const X = W.reduce<number[]>((acc, w, i) => [...acc, acc[i] + w], [M]);
    const HH = 10.2;
    const RH = 8.55;
    let y = 35;
    pdf.setDrawColor(...rgb(C.border));
    pdf.setLineWidth(0.18);
    const heads = [f.project.unitLabel, f.sizeUnit, 'Type', 'TQ (THB)', 'FQ (THB)'];
    heads.forEach((h, i) => {
      fill(i === 3 ? C.teal : C.brown);
      pdf.rect(X[i], y, W[i], HH, 'FD');
      font('bold', 11);
      color('FFFFFF');
      const al = i < 2 ? 'center' : i === 2 ? 'left' : 'right';
      const tx = al === 'center' ? X[i] + W[i] / 2 : al === 'left' ? X[i] + 1.6 : X[i + 1] - 1.9;
      if (h === 'm²') {
        // ฟอนต์มาตรฐานของ jsPDF ไม่มีตัว ² จึงวาด 2 ตัวยกเอง
        const mw = pdf.getTextWidth('m');
        pdf.text('m', tx - 0.9, y + HH / 2, { align: 'center', baseline: 'middle' });
        font('bold', 7);
        pdf.text('2', tx - 0.9 + mw / 2 + 0.2, y + HH / 2 - 1.6, { baseline: 'middle' });
      } else pdf.text(h, tx, y + HH / 2, { align: al, baseline: 'middle' });
    });
    y += HH;
    for (const r of f.rows) {
      if (r.kind === 'lobby') {
        fill(C.lobbyBg);
        pdf.rect(M, y, TW, RH, 'FD');
        font('normal', 11);
        color(C.grey);
        pdf.text(`${r.label}  Lobby`, M + TW / 2, y + RH / 2, { align: 'center', baseline: 'middle' });
        y += RH;
        continue;
      }
      const u = r as UnitRow;
      const mid = y + RH / 2;
      if (u.color) fill(u.color);
      else fill('FFFFFF');
      pdf.rect(X[0], y, W[0], RH, 'FD');
      pdf.rect(X[1], y, W[1], RH, 'S');
      pdf.rect(X[2], y, W[2], RH, 'S');
      font('bold', 11.5);
      color(textOn(u.color));
      pdf.text(u.code, X[0] + W[0] / 2, mid, { align: 'center', baseline: 'middle' });
      font('normal', 11.5);
      color(C.ink);
      pdf.text(formatSqm(u.sqm), X[1] + W[1] / 2, mid, { align: 'center', baseline: 'middle' });
      pdf.text(u.type, X[2] + 1.6, mid, { baseline: 'middle' });
      if (u.sold) {
        fill(C.soldBg);
        pdf.rect(X[3], y, W[3] + W[4], RH, 'FD');
        font('bold', 11.5);
        color(C.soldRed);
        pdf.text('SOLD', X[3] + (W[3] + W[4]) / 2, mid, { align: 'center', baseline: 'middle' });
      } else {
        pdf.rect(X[3], y, W[3], RH, 'S');
        pdf.rect(X[4], y, W[4], RH, 'S');
        for (const [i, v, c] of [[3, u.tq, C.teal], [4, u.fq, C.brown]] as const) {
          font(v === null ? 'normal' : 'bold', 11.5);
          color(v === null ? C.grey : c);
          pdf.text(formatTablePrice(v, f.decimals), X[i + 1] - 1.9, mid, { align: 'right', baseline: 'middle' });
        }
      }
      y += RH;
    }
    const tableBottom = y;

    // ผังและคำอธิบาย
    const ix = M + TW + 4.2;
    const iw = PW - M - ix;
    const notes = floorNotes(f).map((n) => n.replace(/ m²/g, ' sq.m'));
    const canvas = await renderFloorPlan(f, 2400);
    const ih = canvas ? (iw * canvas.height) / canvas.width : 0;
    const blockH = ih + 9 + notes.length * 5.5;
    const top = 35 + Math.max(0, (tableBottom - 35 - blockH) / 2);
    if (canvas) pdf.addImage(canvas.toDataURL('image/jpeg', 0.82), 'JPEG', ix, top, iw, ih, undefined, 'FAST');
    // ไม่มีผัง: วางคำอธิบายใต้ตารางชิดซ้าย
    const legendCenter = canvas ? ix + iw / 2 : M + TW / 2;
    let ly = canvas ? top + ih + 7 : tableBottom + 8;
    const legend: [string, string, 'bold' | 'normal'][] = [
      ['TQ', C.teal, 'bold'], [' = Thai Quota price     ', C.ink, 'normal'],
      ['FQ', C.brown, 'bold'], [' = Foreign Quota price     ', C.ink, 'normal'],
      ['SOLD', C.soldRed, 'bold'], [` = Unit sold${f.decimals && f.plan ? '     Prices on the plan are rounded to the nearest baht' : ''}`, C.ink, 'normal'],
    ];
    const widths = legend.map(([t, , s]) => {
      font(s, 10);
      return pdf.getTextWidth(t);
    });
    let lx = legendCenter - widths.reduce((a, b) => a + b, 0) / 2;
    legend.forEach(([t, c, s], i) => {
      font(s, 10);
      color(c);
      pdf.text(t, lx, ly);
      lx += widths[i];
    });
    for (const n of notes) {
      ly += 5.5;
      font('normal', 10);
      color(C.ink);
      pdf.text(n, legendCenter, ly, { align: 'center' });
    }

    // ท้ายกระดาษ
    font('normal', 8.5);
    color('666666');
    pdf.text(reportFooter(meta), M, PH - 7);
    pdf.text(`Page ${p + 1} / ${total}`, PW - M, PH - 7, { align: 'right' });
    onProgress?.(p + 1, total);
  }
  return pdf.output('blob');
}
