import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { parseCsv, readWorkbook, rowsToObjects } from './spreadsheet';

describe('parseCsv', () => {
  it('อ่านไฟล์ธรรมดาได้', () => {
    expect(parseCsv('a,b\n1,2\n3,4')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']]);
  });

  it('รองรับคำพูดครอบ คอมมาในเซลล์ และคำพูดซ้อน', () => {
    expect(parseCsv('name,note\n"Doe, John","said ""hi"""')).toEqual([
      ['name', 'note'],
      ['Doe, John', 'said "hi"'],
    ]);
  });

  it('รองรับขึ้นบรรทัดใหม่ในเซลล์ และ CRLF', () => {
    expect(parseCsv('a,b\r\n"line1\nline2",x')).toEqual([['a', 'b'], ['line1\nline2', 'x']]);
  });

  it('ตัด BOM ที่ Excel ใส่มา ไม่ให้ติดไปกับชื่อคอลัมน์แรก', () => {
    expect(parseCsv('﻿Room,Status\nA101,Available')[0][0]).toBe('Room');
  });

  it('ไฟล์ว่างคืนรายการว่าง', () => {
    expect(parseCsv('')).toEqual([]);
  });
});

describe('rowsToObjects', () => {
  it('ใช้แถวแรกเป็นหัวคอลัมน์ และข้ามแถวที่ว่างทั้งแถว', () => {
    expect(rowsToObjects([['Room', 'Price'], ['A101', '2500000'], ['', ''], ['A102', '2600000']])).toEqual([
      { Room: 'A101', Price: 2500000 },
      { Room: 'A102', Price: 2600000 },
    ]);
  });

  it('ช่องว่างเป็นสตริงว่าง ไม่ใช่ undefined (ตัวนำเข้าฝั่งเซิร์ฟเวอร์ใช้แยกว่าคอลัมน์ไหนถูกระบุมา)', () => {
    expect(rowsToObjects([['Room', 'Note'], ['A101']])).toEqual([{ Room: 'A101', Note: '' }]);
  });

  it('ตัวเลขที่มีคอมมาคั่นหลักอ่านเป็นตัวเลข ส่วนข้อความที่มีตัวเลขปนคงเป็นข้อความ', () => {
    expect(rowsToObjects([['Price', 'Room', 'Size'], ['2,500,000', 'A101', '26.5']])).toEqual([
      { Price: 2500000, Room: 'A101', Size: 26.5 },
    ]);
  });

  it('คอลัมน์ที่ไม่มีชื่อถูกข้าม', () => {
    expect(rowsToObjects([['Room', ''], ['A101', 'ignored']])).toEqual([{ Room: 'A101' }]);
  });

  it('ไม่มีหัวคอลัมน์คืนรายการว่าง', () => {
    expect(rowsToObjects([])).toEqual([]);
  });
});

describe('readWorkbook', () => {
  const build = async (rows: unknown[][]) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Rooms');
    rows.forEach((r) => ws.addRow(r));
    return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  };

  it('อ่านไฟล์ .xlsx จริงเป็นรายการ object ได้', async () => {
    const buf = await build([
      ['Project', 'Room', 'Status', 'Price TC'],
      ['Project LOVEIT', 'A101', 'Available', 2500000],
      ['Project LOVEIT', 'A102', 'Booked', 2600000],
    ]);
    expect(await readWorkbook(buf)).toEqual([
      { Project: 'Project LOVEIT', Room: 'A101', Status: 'Available', 'Price TC': 2500000 },
      { Project: 'Project LOVEIT', Room: 'A102', Status: 'Booked', 'Price TC': 2600000 },
    ]);
  });

  it('เซลล์ที่เว้นว่างไว้กลางแถวยังตรงคอลัมน์', async () => {
    const buf = await build([['Room', 'Note', 'Status'], ['A101', null, 'Available']]);
    expect(await readWorkbook(buf)).toEqual([{ Room: 'A101', Note: '', Status: 'Available' }]);
  });

  it('ไฟล์ที่ไม่มีข้อมูลคืนรายการว่าง', async () => {
    expect(await readWorkbook(await build([]))).toEqual([]);
  });
});

describe('ไม่ใช้ xlsx อ่านไฟล์', () => {
  it('ไม่มีที่ไหนเรียก XLSX.read / XLSX.readFile อีก (ช่องโหว่ของแพ็กเกจอยู่ในฝั่งอ่าน)', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const path = await import('node:path');
    const root = path.resolve(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) { walk(full); continue; }
        if (!/\.tsx?$/.test(name) || name.endsWith('.test.ts')) continue;
        readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
          // นับเฉพาะโค้ดจริง ไม่นับบรรทัดคอมเมนต์ที่อธิบายว่าทำไมถึงเลิกใช้
          if (/XLSX\.(read|readFile)\b/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line)) {
            offenders.push(`${path.relative(root, full)}:${i + 1}`);
          }
        });
      }
    };
    walk(root);
    expect(offenders, `ให้ใช้ readRowsFromFile() จาก lib/spreadsheet แทน:\n${offenders.join('\n')}`).toEqual([]);
  });
});
