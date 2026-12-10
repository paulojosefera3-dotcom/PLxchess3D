import type { ChessMove, Piece } from '../chess/types';

export type CombatStage = 'IDLE_SELECTION' | 'MOVING_PIECE' | 'COMBAT_INTRO' | 'COMBAT_CLASH' | 'COMBAT_RESOLUTION' | 'TURN_END' | 'GAME_OVER';
export interface CombatState { stage: CombatStage; move: ChessMove | null; attacker: Piece | null; defender: Piece | null; skipFight: boolean }
export type CombatEvent =
  | { type: 'MOVE'; move: ChessMove; attacker: Piece; defender: Piece | null }
  | { type: 'MOVE_DONE'; capture: boolean }
  | { type: 'INTRO_DONE' }
  | { type: 'CLASH_DONE' }
  | { type: 'SKIP' }
  | { type: 'RESOLVED' }
  | { type: 'TURN_DONE'; gameOver: boolean }
  | { type: 'GAME_OVER' }
  | { type: 'RESET' };

