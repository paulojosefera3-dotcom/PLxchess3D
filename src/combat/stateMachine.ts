import type { CombatEvent, CombatStage, CombatState } from './types';

export const initialCombatState: CombatState = { stage: 'IDLE_SELECTION', move: null, attacker: null, defender: null, skipFight: false };

export function combatReducer(state: CombatState, event: CombatEvent): CombatState {
  switch (event.type) {
    case 'MOVE':
      if (state.stage !== 'IDLE_SELECTION') return state;
      return { ...state, stage: 'MOVING_PIECE', move: event.move, attacker: event.attacker, defender: event.defender };
    case 'MOVE_DONE':
      if (state.stage !== 'MOVING_PIECE') return state;
      return { ...state, stage: event.capture && !state.skipFight ? 'COMBAT_INTRO' : event.capture ? 'COMBAT_RESOLUTION' : 'TURN_END' };
    case 'INTRO_DONE': return state.stage === 'COMBAT_INTRO' ? { ...state, stage: 'COMBAT_CLASH' } : state;
    case 'CLASH_DONE': return state.stage === 'COMBAT_CLASH' ? { ...state, stage: 'COMBAT_RESOLUTION' } : state;
    case 'SKIP': return state.stage === 'COMBAT_INTRO' || state.stage === 'COMBAT_CLASH' ? { ...state, stage: 'COMBAT_RESOLUTION' } : state;
    case 'RESOLVED': return state.stage === 'COMBAT_RESOLUTION' ? { ...state, stage: 'TURN_END' } : state;
    case 'TURN_DONE': return state.stage === 'TURN_END' ? { ...state, stage: event.gameOver ? 'GAME_OVER' : 'IDLE_SELECTION', move: null, attacker: null, defender: null } : state;
    case 'GAME_OVER': return { ...state, stage: 'GAME_OVER' };
    case 'RESET': return { ...initialCombatState, skipFight: state.skipFight };
  }
}

export const isCombatCutscene = (stage: CombatStage): boolean => stage === 'COMBAT_INTRO' || stage === 'COMBAT_CLASH' || stage === 'COMBAT_RESOLUTION';
