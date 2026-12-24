import { describe, expect, it } from 'vitest';
import { countUserGroups, filterUsers, userGroupOf } from './userGroups';

const u = (id: string, name: string, isAdmin = false, isAgency = false) => ({ id, name, isAdmin, isAgency });
const users = [u('oradee.k', 'Oradee Kaowichitr'), u('freya.s', 'Freya S'), u('sunrise', 'Sunrise Agency', false, true), u('boss', 'Boss', true), u('both', 'Admin Agency', true, true)];

describe('userGroups', () => {
  it('Admin มาก่อนเสมอ (ตรงกับป้ายบทบาทเดิม) ที่เหลือแบ่งเป็น Agency / พนักงาน', () => {
    expect(users.map(userGroupOf)).toEqual(['staff', 'staff', 'agency', 'admin', 'admin']);
  });
  it('นับแต่ละกลุ่มได้ผลรวมเท่าทั้งหมด', () => {
    const c = countUserGroups(users);
    expect(c).toEqual({ all: 5, staff: 2, agency: 1, admin: 2 });
    expect(c.staff + c.agency + c.admin).toBe(c.all);
  });
  it('กรองตามกลุ่ม', () => {
    expect(filterUsers(users, 'staff', '').map((x) => x.id)).toEqual(['oradee.k', 'freya.s']);
    expect(filterUsers(users, 'agency', '').map((x) => x.id)).toEqual(['sunrise']);
    expect(filterUsers(users, 'all', '')).toHaveLength(5);
  });
  it('ค้นหาด้วยชื่อหรือ username ไม่สนตัวพิมพ์ และใช้ร่วมกับกลุ่มได้', () => {
    expect(filterUsers(users, 'all', 'FREYA').map((x) => x.id)).toEqual(['freya.s']);
    expect(filterUsers(users, 'all', ' oradee.k ').map((x) => x.id)).toEqual(['oradee.k']);
    expect(filterUsers(users, 'agency', 'freya')).toEqual([]);
  });
  it('ค้นหาจากชื่อเอเจนซี่ อีเมล หรือเบอร์โทรได้ด้วย', () => {
    const rows = [
      { ...u('ag1', 'Somchai', false, true), agencyName: 'Sunrise Property Co., Ltd.', phone: '081-234-5678', email: 'ops@sunrise.example' },
      { ...u('ag2', 'Malee', false, true), agencyName: 'Moonlight Realty', phone: null, email: null },
      u('staff1', 'Staff'),
    ];
    expect(filterUsers(rows, 'all', 'sunrise').map((x) => x.id)).toEqual(['ag1']);
    expect(filterUsers(rows, 'all', '234-5678').map((x) => x.id)).toEqual(['ag1']);
    expect(filterUsers(rows, 'all', 'OPS@').map((x) => x.id)).toEqual(['ag1']);
    expect(filterUsers(rows, 'agency', 'realty').map((x) => x.id)).toEqual(['ag2']);
  });
});
