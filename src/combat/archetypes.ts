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
  p: { title: 'Soldado / Escudeiro', durationMs: 2050, introMs: 680, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'thrust', vfx: 'slash', camera: { distance: 5.6, height: 2.15, yaw: 0.42 }, shake: 0.2, impactMs: 325, hitstopMs: 135, weapon: 'Lança curta' },
  n: { title: 'Cavaleiro', durationMs: 2250, introMs: 720, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'dash', vfx: 'slash', camera: { distance: 5.3, height: 1.85, yaw: 0.7 }, shake: 0.26, impactMs: 275, hitstopMs: 150, weapon: 'Espada montante' },
  r: { title: 'Guardião Pesado', durationMs: 2600, introMs: 830, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'heavy', vfx: 'shockwave', camera: { distance: 6.2, height: 1.75, yaw: 0.32 }, shake: 0.38, impactMs: 860, hitstopMs: 205, weapon: 'Martelo de guerra' },
  b: { title: 'Clérigo de Batalha', durationMs: 2350, introMs: 770, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'cast', vfx: 'arcane', camera: { distance: 6.3, height: 2.7, yaw: 0.78 }, shake: 0.22, impactMs: 720, hitstopMs: 145, weapon: 'Orbe arcano' },
  q: { title: 'Espadachim Real', durationMs: 2750, introMs: 660, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'combo', vfx: 'combo', camera: { distance: 5.1, height: 1.95, yaw: 0.55 }, shake: 0.3, impactMs: 620, impactMarkersMs: [280, 620], hitstopMs: 165, weapon: 'Lâmina real' },
  k: { title: 'Soberano', durationMs: 2950, introMs: 920, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'smash', vfx: 'royal', camera: { distance: 6.4, height: 1.9, yaw: 0.38 }, shake: 0.44, impactMs: 930, hitstopMs: 235, weapon: 'Lâmina régia' },
};
