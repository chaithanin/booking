import { floorNotes, formatSqm, formatTablePrice, type FloorReport, type PriceReport, type UnitRow } from './model';
import { canvasToJpeg, renderFloorPlan } from './render';
import { REPORT_COLORS as C, reportFileName, reportFooter, reportHeaderDate, textOn, type ReportMeta } from './meta';

/**
 * ไฟล์ Word ของรายงานราคารายชั้น — A3 แนวนอน หน้าละหนึ่งชั้น ตารางซ้าย ผังขวา
 * โหลดไลบรารี docx ตอนกดเท่านั้น (ไม่ให้หน้าแรกของแอปหนักขึ้น)
 */
export async function buildPriceReportDocx(report: PriceReport, meta: ReportMeta, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const D = await import('docx');
  const {
    Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun, Header, Footer, PageNumber,
    AlignmentType, ShadingType, BorderStyle, VerticalAlign, HeadingLevel, PageOrientation, TableLayoutType, HeightRule, TabStopType,
  } = D;

  const FONT = { ascii: 'Tahoma', hAnsi: 'Tahoma', cs: 'Tahoma', eastAsia: 'Tahoma' };
  type RunOpts = { size?: number; bold?: boolean; color?: string };
  const R = (text: string, o: RunOpts = {}) =>
    new TextRun({ text, font: FONT, size: o.size ?? 20, sizeComplexScript: o.size ?? 20, bold: o.bold, boldComplexScript: o.bold, color: o.color ?? C.ink });
  const P = (children: (InstanceType<typeof TextRun> | InstanceType<typeof ImageRun>)[], al?: (typeof AlignmentType)[keyof typeof AlignmentType], before = 0) =>
    new Paragraph({ children, alignment: al, spacing: { before, after: 0 } });
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'D5CFBF' };
  const NB = { top: none, bottom: none, left: none, right: none };
  const LB = { top: line, bottom: line, left: line, right: line };

  const PAGE = 23811 - 2 * 680; // A3 แนวนอน หักขอบซ้ายขวา (twip)
  const RH = 485;
  type CellOpts = { fill?: string; tight?: boolean; span?: number };
  const cell = (w: number, children: InstanceType<typeof Paragraph>[], o: CellOpts = {}) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      children,
      verticalAlign: VerticalAlign.CENTER,
      borders: LB,
      shading: o.fill ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fill } : undefined,
      margins: o.tight ? { left: 20, right: 20, top: 0, bottom: 0 } : { left: 90, right: 110, top: 0, bottom: 0 },
      columnSpan: o.span,
    });

  const priceTable = (f: FloorReport, W: number[]) => {
    const TW = W.reduce((a, b) => a + b, 0);
    const head: [string, (typeof AlignmentType)[keyof typeof AlignmentType]][] = [
      [f.project.unitLabel, AlignmentType.CENTER], [f.sizeUnit, AlignmentType.CENTER], ['Type', AlignmentType.LEFT], ['TQ (THB)', AlignmentType.RIGHT], ['FQ (THB)', AlignmentType.RIGHT],
    ];
    const rows = [
      new TableRow({
        tableHeader: true,
        height: { value: 580, rule: HeightRule.EXACT },
        children: head.map(([t, al], i) => cell(W[i], [P([R(t, { bold: true, color: 'FFFFFF', size: 22 })], al)], { fill: i === 3 ? C.teal : C.brown, tight: i < 2 })),
      }),
    ];
    for (const r of f.rows) {
      if (r.kind === 'lobby') {
        rows.push(new TableRow({ height: { value: RH, rule: HeightRule.EXACT }, children: [cell(TW, [P([R(`${r.label}  Lobby`, { color: C.grey, size: 22 })], AlignmentType.CENTER)], { span: 5, fill: 'F4F2EC' })] }));
        continue;
      }
      const u = r as UnitRow;
      const pr = (v: number | null, color: string) => P([R(formatTablePrice(v, f.decimals), { size: 23, bold: v !== null, color: v === null ? C.grey : color })], AlignmentType.RIGHT);
      rows.push(
        new TableRow({
          height: { value: RH, rule: HeightRule.EXACT },
          children: [
            cell(W[0], [P([R(u.code, { bold: true, size: 23, color: textOn(u.color) })], AlignmentType.CENTER)], { fill: u.color || undefined, tight: true }),
            cell(W[1], [P([R(formatSqm(u.sqm), { size: 23 })], AlignmentType.CENTER)], { tight: true }),
            cell(W[2], [P([R(u.type, { size: 23 })])]),
            ...(u.sold
              ? [cell(W[3] + W[4], [P([R('SOLD', { bold: true, color: C.soldRed, size: 23 })], AlignmentType.CENTER)], { span: 2, fill: C.soldBg })]
              : [cell(W[3], [pr(u.tq, C.teal)]), cell(W[4], [pr(u.fq, C.brown)])]),
          ],
        }),
      );
    }
    return new Table({ width: { size: TW, type: WidthType.DXA }, columnWidths: W, layout: TableLayoutType.FIXED, rows });
  };

  const body: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];
  let done = 0;
  for (const f of report.floors) {
    const W = f.decimals ? [900, 700, 1480, 1960, 1960] : [940, 720, 1540, 1720, 1720];
    const TW = W.reduce((a, b) => a + b, 0);
    const RW = PAGE - TW;
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: body.length > 0, children: [new TextRun({ text: f.title })] }));

    const right: InstanceType<typeof Paragraph>[] = [];
    const canvas = await renderFloorPlan(f, 2400);
    if (canvas) {
      const iw = Math.floor((RW - 260) / 15);
      const ih = Math.round((iw * canvas.height) / canvas.width);
      right.push(
        P([new ImageRun({
          type: 'jpg',
          data: await canvasToJpeg(canvas),
          transformation: { width: iw, height: ih },
          altText: { title: f.title, name: `plan-${f.building}${f.floor}`, description: f.plan ? `${f.title} plan with TQ and FQ prices or sold status` : `${f.title} plan` },
        })], AlignmentType.CENTER),
      );
    }
    const LS = canvas ? 20 : 16; // ใต้ตาราง (ไม่มีผัง) พื้นที่แคบ ใช้ตัวเล็กลงให้พอดีบรรทัดเดียว
    const legendParas: InstanceType<typeof Paragraph>[] = [
      P([
        R('TQ', { bold: true, color: C.teal, size: LS }), R(' = Thai Quota price   ', { size: LS }),
        R('FQ', { bold: true, color: C.brown, size: LS }), R(' = Foreign Quota price   ', { size: LS }),
        R('SOLD', { bold: true, color: C.soldRed, size: LS }), R(` = Unit sold${f.decimals && f.plan ? '     Prices on the plan are rounded to the nearest baht' : ''}`, { size: LS }),
      ], AlignmentType.CENTER, 160),
    ];
    for (const n of floorNotes(f)) legendParas.push(P([R(n)], AlignmentType.CENTER, 80));
    // ไม่มีผัง: คำอธิบายอยู่ใต้ตารางแทนคอลัมน์ขวา
    if (canvas) right.push(...legendParas);

    body.push(
      new Table({
        width: { size: PAGE, type: WidthType.DXA },
        columnWidths: [TW, RW],
        layout: TableLayoutType.FIXED,
        borders: { ...NB, insideHorizontal: none, insideVertical: none },
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({ width: { size: TW, type: WidthType.DXA }, borders: NB, margins: { left: 0, right: 0, top: 0, bottom: 0 }, children: [priceTable(f, W), new Paragraph({ spacing: { line: 20, lineRule: 'exact' }, children: [] }), ...(canvas ? [] : legendParas)] }),
              new TableCell({ width: { size: RW, type: WidthType.DXA }, borders: NB, margins: { left: 240, right: 0, top: 0, bottom: 0 }, verticalAlign: VerticalAlign.CENTER, children: right.length ? right : [new Paragraph({ children: [] })] }),
            ],
          }),
        ],
      }),
    );
    body.push(new Paragraph({ spacing: { line: 20, lineRule: 'exact' }, children: [] }));
    onProgress?.(++done, report.floors.length);
  }

  const logo = new Uint8Array(await (await fetch(report.project.logo)).arrayBuffer());
  const tabs = [{ type: TabStopType.RIGHT, position: PAGE }];
  const doc = new Document({
    title: reportFileName(meta).replace(/\.\w+$/, ''),
    creator: 'Chaithanin Booking System',
    styles: {
      default: {
        document: { run: { font: FONT, size: 20, language: { value: 'en-US' } } },
        heading1: { run: { font: FONT, size: 36, sizeComplexScript: 36, bold: true, boldComplexScript: true, color: C.brown }, paragraph: { spacing: { before: 0, after: 140 }, keepNext: true } },
      },
    },
    sections: [
      {
        properties: { page: { size: { width: 16838, height: 23811, orientation: PageOrientation.LANDSCAPE }, margin: { top: 1500, bottom: 800, left: 680, right: 680, header: 400, footer: 360 } } },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                tabStops: tabs,
                children: [
                  new ImageRun({ type: report.project.logoType, data: logo, transformation: { width: Math.round(64 * report.project.logoAspect), height: 64 }, altText: { title: 'Logo', name: 'logo', description: report.project.name } }),
                  R('\t'), R(report.project.reportTitle, { size: 22, bold: true }), R(`   ${reportHeaderDate(meta)}`, { size: 22, color: '555555' }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                tabStops: tabs,
                children: [R(reportFooter(meta), { size: 17, color: '666666' }), R('\t'), new TextRun({ font: FONT, size: 17, color: '666666', children: ['Page ', PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })],
              }),
            ],
          }),
        },
        children: body,
      },
    ],
  });
  return Packer.toBlob(doc);
}
