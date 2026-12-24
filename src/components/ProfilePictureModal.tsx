import React from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { useT } from '../i18n';
import { AvatarEditor } from './AvatarEditor';
import type { SaleUser } from '../types';

/** เจ้าของบัญชีตั้ง/ลบรูปโปรไฟล์ของตัวเอง (PUT /api/auth/avatar) */
export const ProfilePictureModal: React.FC<{
  user: SaleUser;
  onClose: () => void;
  onChanged: (avatar: string | null) => void;
}> = ({ user, onClose, onChanged }) => {
  const { bi } = useT();
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm print:hidden" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
        role="dialog" aria-modal="true" aria-label={bi('รูปโปรไฟล์', 'Profile picture')}
        className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-5" onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="font-display font-black text-lg text-slate-900">{bi('รูปโปรไฟล์', 'Profile picture')}</h2>
            <p className="text-xs text-slate-500">{user.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={bi('ปิด', 'Close')} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500"><X size={18} /></button>
        </div>
        <AvatarEditor
          user={user}
          onSave={async (avatar) => {
            const r = await apiFetch<{ avatar: string | null }>('/api/auth/avatar', { method: 'PUT', body: JSON.stringify({ avatar }) });
            onChanged(r?.avatar ?? null);
          }}
        />
      </motion.div>
    </div>
  );
};
