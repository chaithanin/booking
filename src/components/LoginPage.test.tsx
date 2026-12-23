import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LoginPage, requestLogin } from './LoginPage';

describe('LoginPage — หน้าเข้าสู่ระบบเต็มหน้าจอ', () => {
  const html = renderToStaticMarkup(<LoginPage onLogin={() => {}} />);

  it('มีช่องชื่อผู้ใช้/รหัสผ่านพร้อม label และ autocomplete ให้ตัวจัดการรหัสผ่านทำงาน', () => {
    expect(html).toContain('for="login-username"');
    expect(html).toContain('id="login-username"');
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain('for="login-password"');
    expect(html).toContain('autoComplete="current-password"');
    expect(html).toContain('type="password"');
  });

  it('ไม่มีปุ่มปิด (ข้ามไปดูข้อมูลโดยไม่ล็อกอินไม่ได้)', () => {
    expect(html).not.toMatch(/aria-label="Close"/i);
  });

  it('ไม่มีข้อความแจ้งเมื่อเปิดใหม่ และแสดงข้อความแจ้งเมื่อเซสชันหมดอายุ', () => {
    expect(html).not.toContain('role="status"');
    const withNotice = renderToStaticMarkup(<LoginPage onLogin={() => {}} notice="Your session has expired. Please log in again." />);
    expect(withNotice).toContain('Your session has expired');
  });
});

describe('requestLogin', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (res: { ok: boolean; body: unknown } | Error) =>
    vi.stubGlobal('fetch', vi.fn(async () => { if (res instanceof Error) throw res; return { ok: res.ok, json: async () => res.body }; }));

  it('ส่งชื่อผู้ใช้เป็นตัวพิมพ์เล็กและตัดช่องว่างหัวท้าย', async () => {
    stub({ ok: true, body: { token: 't', user: { id: 'a.b', name: 'A B' } } });
    const r = await requestLogin('  Oradee.K ', ' Gtg@2026 ');
    const call = vi.mocked(fetch).mock.calls[0];
    expect(call[0]).toBe('/api/auth/login');
    expect(JSON.parse(String((call[1] as RequestInit).body))).toEqual({ username: 'oradee.k', password: 'Gtg@2026' });
    expect(r).toEqual({ ok: true, token: 't', user: { id: 'a.b', name: 'A B' } });
  });

  it('รหัสผิด → ส่งข้อความจากเซิร์ฟเวอร์กลับมา ไม่มี token', async () => {
    stub({ ok: false, body: { error: 'Invalid username or password' } });
    expect(await requestLogin('x', 'y')).toEqual({ ok: false, error: 'Invalid username or password' });
  });

  it('เซิร์ฟเวอร์ตอบ 200 แต่ไม่มี token/user ไม่ถือว่าล็อกอินสำเร็จ', async () => {
    stub({ ok: true, body: {} });
    expect((await requestLogin('x', 'y')).ok).toBe(false);
  });

  it('เครือข่ายล่ม → แจ้ง Network error', async () => {
    stub(new Error('offline'));
    expect(await requestLogin('x', 'y')).toEqual({ ok: false, error: 'Network error. Please try again.' });
  });
});
