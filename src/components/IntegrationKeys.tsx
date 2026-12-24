import React, { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, Plus, RefreshCw, ShieldOff, Check, PlayCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import { useT } from '../i18n';
import { apiFetch } from '../lib/apiClient';
import { Field, Modal, btnDanger, btnGhost, btnPrimary, inputCls, useToast, Toast } from './projects/ui';

/**
 * Integrations — จัดการ API key ให้ระบบภายนอก (Agency Care ฯลฯ) ดึงข้อมูลจาก Booking ผ่าน /api/integration/v1/*
 * ฝั่ง Booking เท่านั้น: ไม่แตะระบบปลายทาง ผู้ดูแลนำคีย์ไปตั้งค่าในระบบปลายทางเอง
 */
interface KeyRow { id: string; name: string; prefix: string; scopes: string[]; enabled: boolean; lastUsedAt: string | null; useCount: number; createdBy: string; createdAt: string; revokedAt: string | null }
interface ScopeDef { id: string; label: string }

const ENDPOINTS: { method: string; path: string; scope: string; desc: string; descEn: string }[] = [
  { method: 'GET', path: '/api/integration/v1/me', scope: 'read:projects', desc: 'ตรวจคีย์ + scope ที่ใช้ได้', descEn: 'Check the key and its usable scopes' },
  { method: 'GET', path: '/api/integration/v1/projects', scope: 'read:projects', desc: 'โครงการ + จำนวนห้องตามสถานะกลาง', descEn: 'Projects + room counts by canonical status' },
  { method: 'GET', path: '/api/integration/v1/units?project=&status=&statusCode=&quota=&agency=&updatedSince=&page=&limit=', scope: 'read:units', desc: 'ห้อง/ยูนิต (สถานะ ราคา โควตา เอเจนซี่ เซลส์) — ข้อมูลลูกค้าเฉพาะ read:units:pii', descEn: 'Rooms/units (status, price, quota, agency, sales) — customer data only with read:units:pii' },
  { method: 'GET', path: '/api/integration/v1/units/{project}/{unit}', scope: 'read:units', desc: 'ห้องเดียว', descEn: 'A single unit' },
  { method: 'GET', path: '/api/integration/v1/events?since=&cursor=&limit=', scope: 'read:events', desc: 'เหตุการณ์เปลี่ยนสถานะ (ใช้ซิงก์ยอดขายเอเจนซี่, sale_effect ±1)', descEn: 'Status-change events (used to sync agency sales, sale_effect ±1)' },
  { method: 'GET', path: '/api/integration/v1/agencies/sales?since=&project=', scope: 'read:agencies', desc: 'ยอดขายสรุปต่อเอเจนซี่', descEn: 'Sales summary per agency' },
  { method: 'GET', path: '/api/integration/v1/quotations?since=&agency=', scope: 'read:quotations', desc: 'ใบเสนอราคาที่ออกแล้ว', descEn: 'Quotations already issued' },
];

export const IntegrationKeys: React.FC = () => {
  const { lang } = useT();
  const { toast, ok, err } = useToast();
  const [rows, setRows] = useState<KeyRow[] | null>(null);
  const [scopes, setScopes] = useState<ScopeDef[]>([]);
  const [create, setCreate] = useState(false);
  const [name, setName] = useState('Agency Care');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState<{ key: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [test, setTest] = useState<{ key: string; result: string } | null>(null);

  const load = useCallback(async () => {
    try { const r = await apiFetch<{ data: KeyRow[]; scopes: ScopeDef[] }>('/api/admin/integration-keys'); setRows(r.data); setScopes(r.scopes); setPicked((p) => (p.length ? p : r.scopes.map((s) => s.id).filter((s) => s !== 'read:units:pii'))); } catch (e) { err(e); }
  }, [err]);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    setBusy(true);
    try { const r = await apiFetch<{ key: string; data: KeyRow }>('/api/admin/integration-keys', { method: 'POST', body: JSON.stringify({ name, scopes: picked }) }); setNewKey({ key: r.key, name: r.data.name }); setCreate(false); load(); } catch (e) { err(e); } finally { setBusy(false); }
  };
  const revoke = async (k: KeyRow) => {
    if (!window.confirm(`Revoke key "${k.name}" (${k.prefix}…)? The external system using it will stop working immediately.`)) return;
    try { await apiFetch(`/api/admin/integration-keys/${k.id}`, { method: 'DELETE' }); ok('Key revoked'); load(); } catch (e) { err(e); }
  };
  const toggle = async (k: KeyRow) => { try { await apiFetch(`/api/admin/integration-keys/${k.id}`, { method: 'PATCH', body: JSON.stringify({ enabled: !k.enabled }) }); load(); } catch (e) { err(e); } };
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { /* ignore */ } };
  const runTest = async () => {
    if (!test) return;
    try {
      const res = await fetch('/api/integration/v1/me', { headers: { Authorization: `Bearer ${test.key.trim()}` } });
      setTest({ ...test, result: `${res.status} ${JSON.stringify(await res.json())}` });
    } catch (e) { setTest({ ...test, result: String(e) }); }
  };
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://booking.chaithanin.com';

  return (
    <div className="h-full flex flex-col bg-slate-50">
      <Toast toast={toast} />
      <div className="bg-white border-b border-slate-200 px-4 py-3 flex flex-wrap items-center gap-3">
        <div>
          <h2 className="font-display font-black text-lg text-slate-900 leading-tight flex items-center gap-2"><KeyRound size={18} className="text-[#c9a84c]" /> Integrations · API keys</h2>
          <p className="text-[11px] text-slate-500">External systems (Agency Care, Deal D, CollectPro) read Booking data through <code className="bg-slate-100 px-1 rounded">{origin}/api/integration/v1/*</code> with <code className="bg-slate-100 px-1 rounded">Authorization: Bearer bk_live_…</code>. Nothing is changed on the other system.</p>
        </div>
        <div className="ml-auto flex gap-2">
          <button onClick={load} className={btnGhost}><RefreshCw size={13} /></button>
          <button onClick={() => setCreate(true)} className={btnPrimary}><Plus size={14} /> New API key</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-[9px] uppercase text-slate-500 font-black"><tr>{['Name', 'Key', 'Scopes', 'Last used', 'Requests', 'Created', 'Status', ''].map((h) => <th key={h} className="px-3 py-2 text-left border-b border-slate-200">{h}</th>)}</tr></thead>
            <tbody>
              {rows === null && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">Loading…</td></tr>}
              {rows?.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">No API keys yet. Create one and paste it into the external system.</td></tr>}
              {rows?.map((k) => (
                <tr key={k.id} className={cn('border-b border-slate-100', !k.enabled && 'opacity-60')}>
                  <td className="px-3 py-2 font-bold">{k.name}<div className="text-[10px] text-slate-400 font-normal">by {k.createdBy || '-'}</div></td>
                  <td className="px-3 py-2 font-mono">{k.prefix}…</td>
                  <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{k.scopes.map((s) => <span key={s} className={cn('px-1.5 py-0.5 rounded text-[9px] font-bold', s === 'read:units:pii' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600')}>{s}</span>)}</div></td>
                  <td className="px-3 py-2 text-slate-500">{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : 'never'}</td>
                  <td className="px-3 py-2 text-right">{k.useCount}</td>
                  <td className="px-3 py-2 text-slate-500">{new Date(k.createdAt).toLocaleDateString()}</td>
                  <td className="px-3 py-2">{k.revokedAt ? <span className="text-rose-600 font-bold">Revoked</span> : k.enabled ? <span className="text-emerald-600 font-bold">Active</span> : <span className="text-amber-600 font-bold">Disabled</span>}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {!k.revokedAt && <button onClick={() => toggle(k)} className={btnGhost}>{k.enabled ? 'Disable' : 'Enable'}</button>}
                    {!k.revokedAt && <button onClick={() => revoke(k)} className={cn(btnGhost, 'ml-1 text-rose-600 border-rose-200')}><ShieldOff size={12} /> Revoke</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-display font-black text-slate-900 mb-1">Endpoints (read-only)</h3>
          <p className="text-[11px] text-slate-500 mb-3">Full reference with field descriptions and Agency Care setup steps: <code className="bg-slate-100 px-1 rounded">docs/integration-api.md</code></p>
          <table className="w-full text-xs">
            <tbody>
              {ENDPOINTS.map((e) => (
                <tr key={e.path} className="border-t border-slate-100"><td className="py-1.5 pr-2 font-black text-emerald-700 w-10">{e.method}</td><td className="py-1.5 pr-3 font-mono text-[11px] break-all">{e.path}</td><td className="py-1.5 pr-3 text-[10px] text-slate-400 whitespace-nowrap">{e.scope}</td><td className="py-1.5 text-slate-600">{lang === 'th' ? e.desc : e.descEn}</td></tr>
              ))}
            </tbody>
          </table>
          <pre className="mt-3 bg-slate-900 text-slate-100 rounded-xl p-3 text-[11px] overflow-x-auto">{`curl -H "Authorization: Bearer bk_live_XXXX" \\
  "${origin}/api/integration/v1/events?since=2026-01-01T00:00:00Z&limit=200"`}</pre>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input className={cn(inputCls, 'flex-1 min-w-[240px] font-mono text-xs')} placeholder="Paste a key to test it (bk_live_…)" value={test?.key ?? ''} onChange={(e) => setTest({ key: e.target.value, result: '' })} />
            <button onClick={runTest} disabled={!test?.key} className={btnGhost}><PlayCircle size={13} /> Test /me</button>
            {test?.result && <code className="text-[11px] break-all">{test.result}</code>}
          </div>
        </div>
      </div>

      {create && (
        <Modal title="New API key" onClose={() => setCreate(false)} width="max-w-lg" footer={<><button onClick={() => setCreate(false)} className={btnGhost}>Cancel</button><button onClick={submit} disabled={busy || !name.trim() || !picked.length} className={btnPrimary}>{busy ? 'Creating…' : 'Create key'}</button></>}>
          <Field label="Name" required hint="Which system will use it"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
          <div className="text-[11px] font-black uppercase tracking-wide text-slate-500 mt-3 mb-1">Scopes</div>
          <div className="space-y-1">
            {scopes.map((s) => (
              <label key={s.id} className={cn('flex items-start gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer', picked.includes(s.id) ? 'border-[#c9a84c] bg-amber-50' : 'border-slate-200', s.id === 'read:units:pii' && 'border-rose-200')}>
                <input type="checkbox" checked={picked.includes(s.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, s.id] : picked.filter((x) => x !== s.id))} className="mt-0.5" />
                <span><b className="font-mono">{s.id}</b><br /><span className="text-slate-500">{s.label}</span></span>
              </label>
            ))}
          </div>
        </Modal>
      )}
      {newKey && (
        <Modal title={`API key for ${newKey.name}`} onClose={() => setNewKey(null)} width="max-w-lg" footer={<button onClick={() => setNewKey(null)} className={btnPrimary}>Done</button>}>
          <p className="text-sm text-slate-700 mb-2">Copy this key now. It is shown <b>only once</b> and cannot be recovered later.</p>
          <div className="flex gap-2">
            <code className="flex-1 bg-slate-900 text-emerald-300 rounded-xl p-3 text-xs break-all" data-testid="new-api-key">{newKey.key}</code>
            <button onClick={() => copy(newKey.key)} className={btnGhost}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
          </div>
          <p className="text-[11px] text-slate-500 mt-3">Put it in the external system's configuration as <code className="bg-slate-100 px-1 rounded">Authorization: Bearer &lt;key&gt;</code>. Revoke it here if it ever leaks.</p>
        </Modal>
      )}
      <div className="hidden"><KeyRound /><ShieldOff /><Copy /></div>
    </div>
  );
};
