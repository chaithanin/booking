import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { useT } from '../i18n';
import { AvatarError, fileToAvatar } from '../lib/avatar';
import { UserAvatar } from './UserAvatar';

/**
 * เลือก/เปลี่ยน/ลบรูปโปรไฟล์ — ย่อรูปในเบราว์เซอร์แล้วเรียก onSave(dataUri | null) ทันทีที่เลือกไฟล์
 * (ใช้ทั้งในหน้าโปรไฟล์ของตัวเองและแท็บ Account ของผู้ดูแล)
 */
export const AvatarEditor: React.FC<{
  user: { id?: string; name?: string; avatar?: string | null };
  onSave: (avatar: string | null) => Promise<void>;
  size?: number;
}> = ({ user, onSave, size = 88 }) => {
  const { bi } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (make: () => Promise<string | null>) => {
    setBusy(true);
    setError('');
    try { await onSave(await make()); }
    catch (e) {
      const m = e instanceof Error ? e.message : '';
      setError(e instanceof AvatarError ? m : m || bi('บันทึกรูปไม่สำเร็จ', 'Could not save the picture'));
    } finally { setBusy(false); }
  };

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // เลือกไฟล์เดิมซ้ำได้
    if (file) void run(() => fileToAvatar(file));
  };

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        <UserAvatar user={user} size={size} className="ring-2 ring-white shadow" />
        {busy && <span className="absolute inset-0 rounded-full bg-white/70 flex items-center justify-center"><Loader2 size={20} className="animate-spin text-slate-600" /></span>}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => input.current?.click()}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-50">
            <Camera size={14} /> {user.avatar ? bi('เปลี่ยนรูป', 'Change photo') : bi('อัปโหลดรูป', 'Upload photo')}
          </button>
          {user.avatar && (
            <button type="button" disabled={busy} onClick={() => void run(async () => null)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-50">
              <Trash2 size={14} /> {bi('ลบรูป', 'Remove')}
            </button>
          )}
        </div>
        <p className="text-[11px] text-slate-500 mt-1.5">{bi('JPG / PNG / WebP — ระบบครอปเป็นสี่เหลี่ยมจัตุรัสและย่อให้อัตโนมัติ', 'JPG / PNG / WebP — cropped to a square and resized automatically')}</p>
        {error && <p role="alert" className="text-xs text-red-600 font-semibold mt-1">{error}</p>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/*" className="hidden" onChange={pick} aria-label={bi('เลือกรูปโปรไฟล์', 'Choose profile picture')} />
    </div>
  );
};
