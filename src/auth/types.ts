import type { Color } from '../chess/types';
import type { ChessExperienceLevel } from './experience';

export interface PlayerStats { wins: number; losses: number; draws: number; rating: number }
export interface MatchHistoryEntry {
  id: string;
  date: string;
  result: 'win' | 'loss' | 'draw';
  opponent: string;
  ratingBefore: number;
  ratingAfter: number;
  reason: string;
}
export interface PlayerProfile {
  username: string;
  displayName: string;
  bio: string;
  avatar: string;
  /** Missing on accounts created before experience-based starting ratings. */
  experienceLevel?: ChessExperienceLevel;
  /** Opt-in: only display name and avatar may be shown to opponents. */
  sharePublicProfile?: boolean;
  stats: PlayerStats;
  history: MatchHistoryEntry[];
}
export type EditablePlayerProfile = Pick<PlayerProfile, 'displayName' | 'bio' | 'avatar'> & { sharePublicProfile: boolean };
export interface CreateAccountPayload extends EditablePlayerProfile { username: string; password: string; experienceLevel: ChessExperienceLevel }
export interface AuthResult { profile: PlayerProfile; token: string }
export interface OnlinePlayerProfiles { w: PlayerProfile | null; b: PlayerProfile | null }
export interface GameOutcome { reason: string; winner: Color | null }

export const PRESET_AVATARS = [
  { id: 'knight', label: 'Cavaleiro', glyph: '♞', hue: '#a7c3d6' },
  { id: 'queen', label: 'Rainha', glyph: '♛', hue: '#d8b378' },
  { id: 'king', label: 'Rei', glyph: '♚', hue: '#cda56a' },
  { id: 'rook', label: 'Torre', glyph: '♜', hue: '#a4b0aa' },
  { id: 'bishop', label: 'Bispo', glyph: '♝', hue: '#9cb6a3' },
  { id: 'pawn', label: 'Peão', glyph: '♟', hue: '#c7aa8f' },
] as const;

export const presetAvatar = (id: string): string => `preset:${id}`;

