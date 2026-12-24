import { describe, expect, it } from 'vitest';
import { ALL_FUNCTIONS, PERMISSION_TEMPLATES } from '../services/userPermission';
import { FUNCTION_DESC_EN, TEMPLATE_DESC_EN, functionDesc, templateDesc } from './permissionText';

const THAI = /[\u0E00-\u0E7F]/;

describe('permission descriptions in EN mode', () => {
  it('has an English description for every function and built-in template', () => {
    for (const f of ALL_FUNCTIONS) expect(FUNCTION_DESC_EN[f.id], f.id).toBeTruthy();
    for (const name of Object.keys(PERMISSION_TEMPLATES)) expect(TEMPLATE_DESC_EN[name], name).toBeTruthy();
  });
  it('contains no Thai characters', () => {
    for (const v of [...Object.values(FUNCTION_DESC_EN), ...Object.values(TEMPLATE_DESC_EN)]) expect(THAI.test(v), v).toBe(false);
  });
  it('shows the original Thai text in TH mode and the English one in EN mode', () => {
    const f = ALL_FUNCTIONS[0];
    expect(functionDesc(f, 'th')).toBe(f.desc);
    expect(functionDesc(f, 'en')).toBe(FUNCTION_DESC_EN[f.id]);
    expect(templateDesc({ name: 'Sales', description: 'ไทย' }, 'en')).toBe(TEMPLATE_DESC_EN.Sales);
    // template ที่ผู้ดูแลสร้างเองไม่มีคำแปล → แสดงตามที่เขียนไว้
    expect(templateDesc({ name: 'My custom', description: 'ของฉัน' }, 'en')).toBe('ของฉัน');
  });
});
