import type { PieceType } from '../chess/types';

export type VfxKind = 'slash' | 'charge' | 'shockwave' | 'arcane' | 'combo' | 'royal';
export interface CombatArchetype {
  title: string;
  durationMs: number;
  introMs: number;
  clips: readonly ['idle', 'move', 'attack', 'hit', 'defeat'];
  motion: 'thrust' | 'dash' | 'heavy' | 'cast' | 'combo' | 'smash';
  vfx: VfxKind;
  camera: { distance: number; height: number; yaw: number };
  shake: number;
  impactMs: number;
  impactMarkersMs?: readonly number[];
  hitstopMs: number;
  weapon: string;
}

export const COMBAT_ARCHETYPES: Record<PieceType, CombatArchetype> = {
  p: { title: 'Soldado / Escudeiro', durationMs: 1060, introMs: 590, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'thrust', vfx: 'slash', camera: { distance: 5.3, height: 1.95, yaw: 0.1 }, shake: 0.2, impactMs: 680, hitstopMs: 145, weapon: 'Lança curta' },
  n: { title: 'Cavaleiro', durationMs: 1080, introMs: 620, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'dash', vfx: 'slash', camera: { distance: 5.05, height: 1.72, yaw: 0.06 }, shake: 0.26, impactMs: 700, hitstopMs: 160, weapon: 'Espada montante' },
  r: { title: 'Guardião Pesado', durationMs: 1320, introMs: 700, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'heavy', vfx: 'shockwave', camera: { distance: 5.8, height: 1.68, yaw: 0.08 }, shake: 0.36, impactMs: 940, hitstopMs: 205, weapon: 'Martelo de guerra' },
  b: { title: 'Clérigo de Batalha', durationMs: 1260, introMs: 640, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'cast', vfx: 'arcane', camera: { distance: 5.9, height: 2.45, yaw: 0.16 }, shake: 0.2, impactMs: 880, hitstopMs: 145, weapon: 'Orbe arcano' },
  q: { title: 'Espadachim Real', durationMs: 1400, introMs: 600, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'combo', vfx: 'combo', camera: { distance: 4.9, height: 1.82, yaw: 0.04 }, shake: 0.28, impactMs: 1010, impactMarkersMs: [570, 1010], hitstopMs: 165, weapon: 'Lâmina real' },
  k: { title: 'Soberano', durationMs: 1460, introMs: 760, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'smash', vfx: 'royal', camera: { distance: 5.85, height: 1.78, yaw: 0.1 }, shake: 0.42, impactMs: 1080, hitstopMs: 235, weapon: 'Lâmina régia' },
};
