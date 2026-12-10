import { create } from 'zustand';
import { createInitialPosition, getGameStatus, getLegalMoves, makeMove, squareToIndex } from '../chess/engine';
import { fromFen } from '../chess/fen';
import type { Difficulty } from '../chess/ai';
import type { ChessMove, Color, Position, PromotionPiece, Square } from '../chess/types';
import { COMBAT_ARCHETYPES } from '../combat/archetypes';
import { combatReducer, initialCombatState } from '../combat/stateMachine';
import type { CombatState } from '../combat/types';
import { requestMultiplayerAction } from '../net/commandBus';
import { NO_TIME_CONTROL, type TimeControlSettings } from '../chess/timeControls';

export type PlayMode = 'local' | 'ai' | 'online';
interface GameStore {
  position: Position;
  combat: CombatState;
  selected: Square | null;
  targets: Square[];
  pendingPromotion: ChessMove[] | null;
  pendingMove: ChessMove | null;
  pendingAuthoritativePosition: Position | null;
  mode: PlayMode;
  onlineColor: Color | null;
  onlineReady: boolean;
  onlineConnected: boolean;
  onlineMovePending: boolean;
  onlineDrawOfferBy: Color | null;
  difficulty: Difficulty;
  timeControl: TimeControlSettings;
  clockActiveColor: Color | null;
  autoInvertCamera: boolean;
  clocks: Record<Color, number>;
  drawOffered: boolean;
  resultText: string | null;
  selectSquare: (square: Square) => void;
  performMove: (move: ChessMove) => void;
  choosePromotion: (piece: PromotionPiece) => void;
  advanceCombat: (event: Parameters<typeof combatReducer>[1]) => void;
  toggleSkipFight: () => void;
  setMode: (mode: PlayMode) => void;
  setDifficulty: (difficulty: Difficulty) => void;
  setTimeControl: (control: TimeControlSettings) => void;
  setOnlineClockState: (clocks: Record<Color, number>, activeColor: Color | null) => void;
  toggleAutoInvertCamera: () => void;
  tickClock: (elapsedMs: number) => void;
  resign: () => void;
  offerOrAcceptDraw: () => void;
  claimDraw: (kind: 'threefold' | 'fifty') => void;
  loadFen: (fen: string) => void;
  resetGame: () => void;
  setOnlineSession: (color: Color, ready: boolean, connected: boolean, timeControl?: TimeControlSettings) => void;
  setOnlineConnection: (connected: boolean) => void;
  setOnlineReady: (ready: boolean) => void;
  setOnlineMovePending: (pending: boolean) => void;
  setOnlineDrawOffer: (color: Color | null) => void;
  applyOnlineSnapshot: (position: Position) => void;
  playAuthoritativeMove: (move: ChessMove, position: Position) => void;
  finishOnlineGame: (reason: string, winner: Color | null) => void;
  clearOnlineSession: () => void;
}

const initialClocks = (control: TimeControlSettings): Record<Color, number> => ({ w: control.initialMs, b: control.initialMs });
const isEpCapture = (position: Position, move: ChessMove) => position.board[squareToIndex(move.from)]?.type === 'p' && position.enPassant === move.to && move.from[0] !== move.to[0];

export const useGameStore = create<GameStore>((set, get) => {
  let moveSequence = 0;
  const isCurrentSequence = (sequence: number) => sequence === moveSequence;
  const commitPending = (sequence: number) => {
    if (!isCurrentSequence(sequence)) return;
    const state = get(); const move = state.pendingMove;
    if (!move) return;
    const mover = state.position.turn;
    const position = state.pendingAuthoritativePosition ?? makeMove(state.position, move);
    const clocks = { ...state.clocks };
    if (state.mode !== 'online') clocks[mover] += state.timeControl.incrementMs;
    set({ position, clocks, pendingMove: null, pendingAuthoritativePosition: null, pendingPromotion: null, selected: null, targets: [], drawOffered: false, onlineDrawOfferBy: null, onlineMovePending: false });
  };
  const endTurn = (sequence: number) => {
    if (!isCurrentSequence(sequence)) return;
    const status = getGameStatus(get().position);
    const gameOver = Boolean(status.result) || Boolean(get().resultText);
    set((state) => ({ combat: combatReducer(state.combat, { type: 'TURN_DONE', gameOver }) }));
  };
  const enterResolution = (sequence: number) => {
    if (!isCurrentSequence(sequence)) return;
    commitPending(sequence);
    setTimeout(() => {
      if (!isCurrentSequence(sequence)) return;
      set((state) => ({ combat: combatReducer(state.combat, { type: 'RESOLVED' }) }));
      endTurn(sequence);
    }, 760);
  };
  const startMove = (move: ChessMove, authoritativePosition: Position | null = null) => {
    const state = get();
    if (state.combat.stage !== 'IDLE_SELECTION' || state.pendingMove || state.resultText || getGameStatus(state.position).result) return;
    const legal = getLegalMoves(state.position).find((candidate) => candidate.from === move.from && candidate.to === move.to && candidate.promotion === move.promotion);
    if (!legal) return;
    const fromIndex = squareToIndex(move.from); const toIndex = squareToIndex(move.to);
    const attacker = state.position.board[fromIndex]; if (!attacker) return;
    const sequence = ++moveSequence;
    let defender = state.position.board[toIndex];
    if (!defender && isEpCapture(state.position, move)) defender = state.position.board[toIndex + (attacker.color === 'w' ? -8 : 8)] ?? null;
    set((current) => ({
      pendingMove: legal, pendingAuthoritativePosition: authoritativePosition,
      combat: combatReducer(current.combat, { type: 'MOVE', move: legal, attacker, defender }),
      selected: null, targets: [], pendingPromotion: null,
    }));
    const capture = Boolean(defender);
    setTimeout(() => {
      if (!isCurrentSequence(sequence)) return;
      set((current) => ({ combat: combatReducer(current.combat, { type: 'MOVE_DONE', capture }) }));
      const afterMove = get();
      if (afterMove.combat.stage === 'COMBAT_INTRO') {
        const introMs = COMBAT_ARCHETYPES[attacker.type].introMs;
        setTimeout(() => {
          if (!isCurrentSequence(sequence)) return;
          set((current) => ({ combat: combatReducer(current.combat, { type: 'INTRO_DONE' }) }));
          setTimeout(() => {
            if (isCurrentSequence(sequence) && get().combat.stage === 'COMBAT_CLASH') {
              set((current) => ({ combat: combatReducer(current.combat, { type: 'CLASH_DONE' }) }));
              if (get().combat.stage === 'COMBAT_RESOLUTION') enterResolution(sequence);
            }
          }, COMBAT_ARCHETYPES[attacker.type].durationMs + COMBAT_ARCHETYPES[attacker.type].hitstopMs * (COMBAT_ARCHETYPES[attacker.type].impactMarkersMs?.length ?? 1));
        }, introMs);
      } else if (afterMove.combat.stage === 'COMBAT_RESOLUTION') enterResolution(sequence);
      else {
        commitPending(sequence);
        setTimeout(() => endTurn(sequence), 180);
      }
    }, 320);
  };
  const runMove = (move: ChessMove) => {
    const state = get();
    if (state.mode !== 'online') { startMove(move); return; }
    if (!state.onlineReady || !state.onlineConnected || state.onlineMovePending || state.onlineColor !== state.position.turn) return;
    const legal = getLegalMoves(state.position).find((candidate) => candidate.from === move.from && candidate.to === move.to && candidate.promotion === move.promotion);
    if (!legal || state.combat.stage !== 'IDLE_SELECTION' || state.pendingMove) return;
    set({ onlineMovePending: true, pendingPromotion: null, selected: null, targets: [] });
    requestMultiplayerAction({ type: 'move', move: legal });
  };

  return {
    position: createInitialPosition(), combat: initialCombatState, selected: null, targets: [], pendingPromotion: null, pendingMove: null, pendingAuthoritativePosition: null,
    mode: 'local', onlineColor: null, onlineReady: false, onlineConnected: false, onlineMovePending: false, onlineDrawOfferBy: null,
    difficulty: 'medium', timeControl: NO_TIME_CONTROL, clockActiveColor: null, autoInvertCamera: false, clocks: initialClocks(NO_TIME_CONTROL), drawOffered: false, resultText: null,
    selectSquare: (square) => {
      const state = get();
      if (state.combat.stage !== 'IDLE_SELECTION' || state.pendingPromotion || state.pendingMove || state.resultText || state.onlineMovePending || getGameStatus(state.position).result) return;
      if (state.mode === 'ai' && state.position.turn === 'b') return;
      if (state.mode === 'online' && (!state.onlineReady || !state.onlineConnected || state.onlineColor !== state.position.turn)) return;
      const legal = getLegalMoves(state.position);
      if (state.selected && state.targets.includes(square)) {
        const moves = legal.filter((move) => move.from === state.selected && move.to === square);
        if (moves.some((move) => move.promotion)) set({ pendingPromotion: moves });
        else if (moves[0]) runMove(moves[0]);
        return;
      }
      const piece = state.position.board[squareToIndex(square)];
      if (piece?.color === state.position.turn) {
        set({ selected: square, targets: legal.filter((move) => move.from === square).map((move) => move.to) });
      } else set({ selected: null, targets: [] });
    },
    performMove: runMove,
    choosePromotion: (piece) => { const move = get().pendingPromotion?.find((candidate) => candidate.promotion === piece); if (move) runMove(move); },
    playAuthoritativeMove: (move, position) => {
      set({ onlineMovePending: false });
      startMove(move, position);
    },
    advanceCombat: (event) => {
      const before = get().combat.stage;
      set((state) => ({ combat: combatReducer(state.combat, event) }));
      if (event.type === 'SKIP' && (before === 'COMBAT_CLASH' || before === 'COMBAT_INTRO')) enterResolution(moveSequence);
    },
    toggleSkipFight: () => {
      const state = get(); const enabled = !state.combat.skipFight;
      set({ combat: { ...state.combat, skipFight: enabled } });
      if (enabled && (state.combat.stage === 'COMBAT_INTRO' || state.combat.stage === 'COMBAT_CLASH')) get().advanceCombat({ type: 'SKIP' });
    },
    setMode: (mode) => set({ mode, selected: null, targets: [] }),
    setDifficulty: (difficulty) => set({ difficulty }),
    setTimeControl: (timeControl) => {
      if (get().mode === 'online') return;
      set({ timeControl, clocks: initialClocks(timeControl) });
    },
    setOnlineClockState: (clocks, clockActiveColor) => set({ clocks, clockActiveColor }),
    toggleAutoInvertCamera: () => set((state) => ({ autoInvertCamera: !state.autoInvertCamera })),
    tickClock: (elapsedMs) => {
      const state = get();
      if (state.timeControl.initialMs === 0 || state.resultText || state.combat.stage === 'GAME_OVER' || state.combat.stage.startsWith('COMBAT_')) return;
      const color = state.mode === 'online' ? state.clockActiveColor : state.position.turn;
      if (!color) return;
      const value = Math.max(0, state.clocks[color] - elapsedMs);
      if (value === 0) {
        if (state.mode === 'online') { set({ clocks: { ...state.clocks, [color]: 0 } }); return; }
        const winner = color === 'w' ? 'pretas' : 'brancas';
        set({ clocks: { ...state.clocks, [color]: 0 }, resultText: `Tempo esgotado. Vitória das ${winner}.`, pendingMove: null, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) });
      } else set({ clocks: { ...state.clocks, [color]: value } });
    },
    resign: () => {
      if (get().mode === 'online') { requestMultiplayerAction({ type: 'resign' }); return; }
      const winner = get().position.turn === 'w' ? 'pretas' : 'brancas';
      set((state) => ({ resultText: `Desistência. Vitória das ${winner}.`, pendingMove: null, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) }));
    },
    offerOrAcceptDraw: () => {
      if (get().mode === 'online') {
        const state = get();
        requestMultiplayerAction({ type: state.onlineDrawOfferBy && state.onlineDrawOfferBy !== state.onlineColor ? 'accept-draw' : 'offer-draw' });
        return;
      }
      if (get().drawOffered) set((state) => ({ resultText: 'Empate por acordo mútuo.', pendingMove: null, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) }));
      else set({ drawOffered: true });
    },
    claimDraw: (kind) => {
      const status = getGameStatus(get().position);
      if (get().mode === 'online') {
        const canClaim = kind === 'threefold' ? status.canClaimThreefold : status.canClaimFiftyMoves;
        if (canClaim) requestMultiplayerAction({ type: 'claim-draw', claim: kind });
        return;
      }
      if (kind === 'threefold' && status.canClaimThreefold) set((state) => ({ resultText: 'Empate reivindicado por repetição tripla.', pendingMove: null, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) }));
      if (kind === 'fifty' && status.canClaimFiftyMoves) set((state) => ({ resultText: 'Empate reivindicado pela regra dos 50 lances.', pendingMove: null, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) }));
    },
    loadFen: (fen) => {
      if (get().mode === 'online') return;
      const position = fromFen(fen);
      const skipFight = get().combat.skipFight;
      const status = getGameStatus(position);
      moveSequence += 1;
      set({ position, combat: combatReducer({ ...initialCombatState, skipFight }, { type: status.result ? 'GAME_OVER' : 'RESET' }), selected: null, targets: [], pendingPromotion: null, pendingMove: null, pendingAuthoritativePosition: null, clocks: initialClocks(get().timeControl), drawOffered: false, resultText: null });
    },
    resetGame: () => { if (get().mode === 'online') return; moveSequence += 1; set((state) => ({ position: createInitialPosition(), combat: { ...initialCombatState, skipFight: state.combat.skipFight }, selected: null, targets: [], pendingPromotion: null, pendingMove: null, pendingAuthoritativePosition: null, clocks: initialClocks(state.timeControl), drawOffered: false, resultText: null })); },
    setOnlineSession: (onlineColor, onlineReady, onlineConnected, timeControl = NO_TIME_CONTROL) => set({ mode: 'online', onlineColor, onlineReady, onlineConnected, onlineMovePending: false, onlineDrawOfferBy: null, timeControl, clockActiveColor: null, clocks: initialClocks(timeControl), selected: null, targets: [], pendingPromotion: null }),
    setOnlineConnection: (onlineConnected) => set({ onlineConnected }),
    setOnlineReady: (onlineReady) => set({ onlineReady }),
    setOnlineMovePending: (onlineMovePending) => set({ onlineMovePending }),
    setOnlineDrawOffer: (onlineDrawOfferBy) => set({ onlineDrawOfferBy, drawOffered: onlineDrawOfferBy !== null }),
    applyOnlineSnapshot: (position) => { moveSequence += 1; set((state) => ({ position, combat: { ...initialCombatState, skipFight: state.combat.skipFight }, selected: null, targets: [], pendingPromotion: null, pendingMove: null, pendingAuthoritativePosition: null, onlineMovePending: false, onlineDrawOfferBy: null, drawOffered: false, resultText: null })); },
    finishOnlineGame: (reason, winner) => {
      const results: Record<string, string> = {
        checkmate: 'Xeque-mate', stalemate: 'Afogamento', fivefold: 'Repetição quíntupla', seventyFiveMoves: 'Regra dos 75 lances', timeout: 'Tempo esgotado',
        insufficientMaterial: 'Material insuficiente', threefold: 'Empate reivindicado por repetição tripla.', fifty: 'Empate reivindicado pela regra dos 50 lances.',
        agreement: 'Empate por acordo mútuo.', resignation: 'Desistência.', disconnect: 'Desconexão do adversário.', 'opponent-left': 'O adversário saiu da sala.',
      };
      const reasonText = results[reason] ?? reason;
      const resultText = winner ? `${reasonText}. Vitória das ${winner === 'w' ? 'brancas' : 'pretas'}.` : `${reasonText}. Empate.`;
      set((state) => ({ resultText, pendingMove: null, onlineMovePending: false, combat: combatReducer(state.combat, { type: 'GAME_OVER' }) }));
    },
    clearOnlineSession: () => { moveSequence += 1; set((state) => ({ mode: 'local', onlineColor: null, onlineReady: false, onlineConnected: false, onlineMovePending: false, onlineDrawOfferBy: null, pendingMove: null, pendingAuthoritativePosition: null, selected: null, targets: [], pendingPromotion: null, combat: { ...initialCombatState, skipFight: state.combat.skipFight }, position: createInitialPosition(), clockActiveColor: null, timeControl: NO_TIME_CONTROL, clocks: initialClocks(NO_TIME_CONTROL), drawOffered: false, resultText: null })); },
  };
});

