import type { CSSProperties } from 'react';
import { PRESET_AVATARS } from '../auth/types';
import type { PlayerProfile } from '../auth/types';

interface PlayerAvatarProps { profile?: PlayerProfile | null; avatar?: string; size?: 'small' | 'large' | 'hero' }

export function PlayerAvatar({ profile, avatar: avatarOverride, size = 'small' }: PlayerAvatarProps) {
  const avatar = avatarOverride ?? profile?.avatar ?? 'preset:pawn';
  const id = avatar.startsWith('preset:') ? avatar.slice(7) : 'pawn';
  const preset = PRESET_AVATARS.find((item) => item.id === id) ?? PRESET_AVATARS[5];
  const uploaded = avatar.startsWith('data:image/') ? avatar : null;
  return <span className={`player-avatar avatar-${size}`} style={{ '--avatar-hue': preset.hue } as CSSProperties} aria-hidden="true">
    {uploaded ? <img src={uploaded} alt="" /> : <span>{preset.glyph}</span>}
  </span>;
}
