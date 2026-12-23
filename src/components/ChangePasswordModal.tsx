import React, { useState } from 'react';
import { motion } from 'motion/react';
import { X, KeyRound, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { useT } from '../i18n';
import { cn } from '../lib/utils';

/** ผู้ใช้เปลี่ยนรหัสผ่านของตัวเอง (POST /api/auth/change-password) */
export const ChangePasswordModal: React.FC<{
  onClose: () => void;
  onChanged?: () => void;
  /** บังคับเปลี่ยน (ล็อกอินครั้งแรกด้วยรหัสเริ่มต้น): ปิดไม่ได้ ไม่มีปุ่มยกเลิก มีแต่ออกจากระบบ */
  forced?: boolean;
  onLogout?: () => void;
}> = ({ onClose, onChanged, forced = false, onLogout }) => {
  const { t } = useT();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (next.length < 8) { setError(t('At least 8 characters')); return; }
    if (next !== confirm) { setError(t('Passwords do not match')); return; }
    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: current, newPassword: next }) });
      setDone(true);
      onChanged?.();
      // โหมดบังคับ: ผู้เรียกปิดหน้านี้เองใน onChanged (ธงถูกล้างแล้ว) ไม่ต้องรอ timer
      if (!forced) window.setTimeout(onClose, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full h-11 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-900 outline-none focus:border-[#c9a84c] focus:ring-1 focus:ring-[#c9a84c]';

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={forced ? undefined : onClose}>
      <motion.div initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-3xl overflow-hidden shadow-2xl relative" role="dialog" aria-label={t('Change Password')}>
        {!forced && <button onClick={onClose} className="absolute top-4 right-4 p-2 hover:bg-slate-100 rounded-full text-slate-400" aria-label={t('Close')}><X size={20} /></button>}
        <div className="p-8">
          <div className="flex flex-col items-center mb-6">
            <div className="w-14 h-14 bg-slate-50 rounded-2xl flex items-center justify-center border border-slate-100 mb-3 shadow-sm"><KeyRound size={28} className="text-[#c9a84c]" /></div>
            <h2 className="text-lg font-display font-black text-slate-900 uppercase">{t('Change Password')}</h2>
            <p className="text-[10px] font-bold text-slate-400 mt-1 uppercase tracking-widest">{t('At least 8 characters')}</p>
            {forced && <p className="mt-3 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-center" role="status">ครั้งแรกที่เข้าระบบ กรุณาตั้งรหัสผ่านใหม่ของคุณเอง (ใส่รหัสผ่านเริ่มต้นที่ได้รับในช่อง Current password)</p>}
          </div>
          {done ? (
            <div className="text-center text-emerald-600 font-black text-sm py-6">{t('Password changed successfully')}</div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <label className="block">
                <span className="block text-[10px] font-black text-slate-400 uppercase mb-1.5 ml-1">{t('Current password')}</span>
                <input type={show ? 'text' : 'password'} value={current} onChange={(e) => setCurrent(e.target.value)} className={input} name="currentPassword" autoComplete="current-password" required />
              </label>
              <label className="block">
                <span className="block text-[10px] font-black text-slate-400 uppercase mb-1.5 ml-1">{t('New password')}</span>
                <input type={show ? 'text' : 'password'} value={next} onChange={(e) => setNext(e.target.value)} className={input} name="newPassword" autoComplete="new-password" required />
              </label>
              <label className="block">
                <span className="block text-[10px] font-black text-slate-400 uppercase mb-1.5 ml-1">{t('Confirm new password')}</span>
                <input type={show ? 'text' : 'password'} value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} name="confirmPassword" autoComplete="new-password" required />
              </label>
              <button type="button" onClick={() => setShow((s) => !s)} className="text-[11px] font-bold text-slate-500 flex items-center gap-1 ml-1">
                {show ? <EyeOff size={13} /> : <Eye size={13} />} {show ? 'Hide' : 'Show'}
              </button>
              {error && <p className="text-xs font-bold text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2" role="alert">{error}</p>}
              <div className="flex gap-2 pt-2">
                {forced
                  ? <button type="button" onClick={onLogout} className="flex-1 h-11 rounded-xl border border-slate-200 text-slate-600 font-black text-xs uppercase">{t('Logout')}</button>
                  : <button type="button" onClick={onClose} className="flex-1 h-11 rounded-xl border border-slate-200 text-slate-600 font-black text-xs uppercase">{t('Cancel')}</button>}
                <button type="submit" disabled={saving} className={cn('flex-1 h-11 rounded-xl bg-slate-900 text-white font-black text-xs uppercase', saving && 'opacity-60')}>{saving ? t('Saving…') : t('Save')}</button>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};
