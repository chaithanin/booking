import React from 'react';
import { avatarHue, initialsOf } from '../lib/avatar';
import { cn } from '../lib/utils';

/** รูปโปรไฟล์ผู้ใช้ — ไม่มีรูปแสดงอักษรย่อบนสีที่คงที่ตาม id */
export const UserAvatar: React.FC<{
  user: { id?: string; name?: string; avatar?: string | null } | null | undefined;
  /** ความยาวด้านเป็น px */
  size?: number;
  className?: string;
}> = ({ user, size = 32, className }) => {
  const name = user?.name || user?.id || '';
  const box = { width: size, height: size, minWidth: size };
  if (user?.avatar) {
    return <img src={user.avatar} alt={name} draggable={false} style={box} className={cn('rounded-full object-cover shrink-0 bg-slate-200', className)} />;
  }
  const hue = avatarHue(user?.id || name);
  return (
    <span
      role="img"
      aria-label={name}
      style={{ ...box, fontSize: Math.max(10, Math.round(size * 0.38)), background: `hsl(${hue} 45% 88%)`, color: `hsl(${hue} 45% 28%)` }}
      className={cn('rounded-full inline-flex items-center justify-center font-black shrink-0 select-none', className)}
    >
      {initialsOf(name)}
    </span>
  );
};
