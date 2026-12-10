import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGameStore } from './useGameStore';

describe('ciclo de jogada da partida', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGameStore.getState().setMode('local');
    useGameStore.getState().resetGame();
  });

  afterEach(() => {
    useGameStore.getState().resetGame();
    vi.useRealTimers();
  });

  it('descarta callbacks de animação de uma partida reiniciada', () => {
    useGameStore.getState().performMove({ from: 'e2', to: 'e4' });
    vi.advanceTimersByTime(100);

    useGameStore.getState().resetGame();
    useGameStore.getState().performMove({ from: 'd2', to: 'd4' });
    vi.advanceTimersByTime(220);

    const midway = useGameStore.getState();
    expect(midway.position.history).toHaveLength(0);
    expect(midway.pendingMove?.to).toBe('d4');
    expect(midway.combat.stage).toBe('MOVING_PIECE');

    vi.advanceTimersByTime(100);
    const completed = useGameStore.getState();
    expect(completed.position.history.map((record) => record.san)).toEqual(['d4']);
    expect(completed.combat.stage).toBe('TURN_END');
  });

  it('encerra automaticamente uma posição FEN empatada por 75 lances', () => {
    useGameStore.getState().loadFen('7k/8/8/8/8/8/8/R3K3 w - - 150 76');
    useGameStore.getState().performMove({ from: 'a1', to: 'a2' });

    const state = useGameStore.getState();
    expect(state.combat.stage).toBe('GAME_OVER');
    expect(state.pendingMove).toBeNull();
    expect(state.position.history).toHaveLength(0);
  });
});
