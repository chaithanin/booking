import { describe, expect, it } from 'vitest';
import { matchFilesToTypes, typeKey } from './matchTypeImages';

const types = ['A · TYPE 001', 'A · TYPE 002', 'B · TYPE 010', 'Studio'];

describe('typeKey', () => {
  it('ตัดนามสกุลและอักขระพิเศษ ชื่อไฟล์กับชื่อแบบจึงตรงกันได้', () => {
    expect(typeKey('A-TYPE-001.jpg')).toBe(typeKey('A · TYPE 001'));
    expect(typeKey('a_type_001.PNG')).toBe(typeKey('A · TYPE 001'));
  });

  it('ไม่ตัดตัวเลขในชื่อทิ้ง', () => {
    expect(typeKey('B TYPE 010.webp')).toBe('BTYPE010');
  });

  it('ภาษาไทยใช้ได้', () => {
    expect(typeKey('สตูดิโอ.jpg')).toBe('สตูดิโอ');
  });
});

describe('matchFilesToTypes', () => {
  it('จับคู่ไฟล์กับแบบที่ชื่อตรงกัน', () => {
    const got = matchFilesToTypes(['A-TYPE-001.jpg', 'B TYPE 010.png'], types);
    expect(got.matched).toEqual([
      { fileName: 'A-TYPE-001.jpg', typeName: 'A · TYPE 001' },
      { fileName: 'B TYPE 010.png', typeName: 'B · TYPE 010' },
    ]);
    expect(got.unmatched).toEqual([]);
  });

  it('ไฟล์ที่ไม่ตรงกับแบบไหนถูกบอกออกมา ไม่ใช่เงียบหาย', () => {
    const got = matchFilesToTypes(['ไม่รู้จัก.jpg'], types);
    expect(got.matched).toEqual([]);
    expect(got.unmatched).toEqual(['ไม่รู้จัก.jpg']);
  });

  it('แบบเดียวมีหลายไฟล์ ต้องไม่เดาว่าจะเอาอันไหน', () => {
    const got = matchFilesToTypes(['A TYPE 001.jpg', 'a-type-001.png'], types);
    expect(got.matched).toEqual([]);
    expect(got.conflicts).toEqual([{ typeName: 'A · TYPE 001', files: ['A TYPE 001.jpg', 'a-type-001.png'] }]);
  });

  it('ชื่อแบบซ้ำกันในโครงการใช้ตัวแรก ไม่พัง', () => {
    const got = matchFilesToTypes(['studio.jpg'], ['Studio', 'STUDIO']);
    expect(got.matched[0].typeName).toBe('Studio');
  });

  it('ไม่มีไฟล์หรือไม่มีแบบ คืนค่าว่าง', () => {
    expect(matchFilesToTypes([], types).matched).toEqual([]);
    expect(matchFilesToTypes(['x.jpg'], []).unmatched).toEqual(['x.jpg']);
  });
});
