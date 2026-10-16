import { describe, expect, it } from 'vitest';
import { describeImport } from './importResult';

describe('describeImport', () => {
  it('ไม่มีห้องไหนถูกแก้ = ร้ายแรง ต้องบอกวิธีตรวจ ไม่ใช่แจ้งว่าสำเร็จ', () => {
    const got = describeImport({ created: 0, updated: 0, skipped: 0 });
    expect(got.severity).toBe('error');
    expect(got.headline).toMatch(/ไม่มีห้องไหนถูกแก้/);
    expect(got.hint).toMatch(/เลขห้อง/);
  });

  it('ข้ามทั้งหมดก็ยังเป็นร้ายแรง และบอกจำนวนที่ข้าม', () => {
    const got = describeImport({ created: 0, updated: 0, skipped: 120 });
    expect(got.severity).toBe('error');
    expect(got.headline).toMatch(/120 ห้อง/);
    expect(got.hint).toMatch(/Update/);
  });

  it('แก้ได้บางส่วนแต่มีที่ข้าม = เตือน', () => {
    const got = describeImport({ created: 0, updated: 100, skipped: 20 });
    expect(got.severity).toBe('warn');
    expect(got.headline).toMatch(/แก้ไข 100 ห้อง/);
    expect(got.hint).toMatch(/20 ห้อง/);
  });

  it('เลขห้องถูกเติมรหัสตึก = เตือน เพราะอาจไม่ใช่เลขที่ตั้งใจ', () => {
    const got = describeImport({ created: 10, updated: 0, skipped: 0, prefixed: 10 });
    expect(got.severity).toBe('warn');
    expect(got.hint).toMatch(/รหัสตึก/);
  });

  it('สำเร็จสะอาดไม่ต้องมีคำแนะนำ', () => {
    const got = describeImport({ created: 5, updated: 115, skipped: 0 });
    expect(got).toEqual({ severity: 'ok', headline: 'เพิ่มใหม่ 5 ห้อง · แก้ไข 115 ห้อง', hint: '' });
  });

  it('ลบอย่างเดียวก็ถือว่ามีผล', () => {
    expect(describeImport({ created: 0, updated: 0, skipped: 0, deleted: 3 }).severity).toBe('ok');
  });

  it('ค่าที่ไม่ใช่ตัวเลขหรือติดลบไม่ทำให้สรุปเพี้ยน', () => {
    const got = describeImport({ created: NaN as unknown as number, updated: -5, skipped: 0 });
    expect(got.severity).toBe('error');
  });
});
