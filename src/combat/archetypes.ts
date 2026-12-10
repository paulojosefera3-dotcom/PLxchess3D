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
  p: { title: 'Soldado / Escudeiro', durationMs: 1650, introMs: 680, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'thrust', vfx: 'slash', camera: { distance: 6.2, height: 3.2, yaw: 0.18 }, shake: 0.14, impactMs: 325, hitstopMs: 105, weapon: 'Lança curta' },
  n: { title: 'Cavaleiro', durationMs: 1850, introMs: 720, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'dash', vfx: 'slash', camera: { distance: 5.7, height: 2.55, yaw: 0.56 }, shake: 0.2, impactMs: 275, hitstopMs: 125, weapon: 'Espada montante' },
  r: { title: 'Guardião Pesado', durationMs: 2150, introMs: 830, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'heavy', vfx: 'shockwave', camera: { distance: 6.8, height: 2.35, yaw: 0.12 }, shake: 0.29, impactMs: 760, hitstopMs: 190, weapon: 'Martelo de guerra' },
  b: { title: 'Clérigo de Batalha', durationMs: 1950, introMs: 770, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'cast', vfx: 'arcane', camera: { distance: 7.1, height: 4.15, yaw: 0.78 }, shake: 0.17, impactMs: 640, hitstopMs: 120, weapon: 'Orbe arcano' },
  q: { title: 'Espadachim Real', durationMs: 2300, introMs: 660, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'combo', vfx: 'combo', camera: { distance: 5.5, height: 2.8, yaw: 0.4 }, shake: 0.22, impactMs: 620, impactMarkersMs: [280, 620], hitstopMs: 145, weapon: 'Lâmina real' },
  k: { title: 'Soberano', durationMs: 2500, introMs: 920, clips: ['idle', 'move', 'attack', 'hit', 'defeat'], motion: 'smash', vfx: 'royal', camera: { distance: 7.4, height: 2.65, yaw: 0.24 }, shake: 0.36, impactMs: 930, hitstopMs: 220, weapon: 'Lâmina régia' },
};
