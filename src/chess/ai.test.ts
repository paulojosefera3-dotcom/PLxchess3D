import { describe, expect, it } from 'vitest';
import { chooseAiMove } from './ai';
import { getLegalMoves, makeMove } from './engine';
import { fromFen } from './fen';

describe('oponente de IA', () => {
  it('encontra um xeque-mate em um lance nos níveis médio e difícil', () => {
    const position = fromFen('7k/8/5KQ1/8/8/8/8/8 w - - 0 1');
    for (const difficulty of ['medium', 'hard'] as const) {
      const move = chooseAiMove(position, difficulty);
      expect(move).toEqual({ from: 'g6', to: 'g7' });
      expect(makeMove(position, move!).history.at(-1)?.san).toBe('Qg7#');
    }
  });

  it('sempre retorna um movimento legal ou null para uma posição terminada', () => {
    const position = fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    const move = chooseAiMove(position, 'easy');
    expect(getLegalMoves(position)).toContainEqual(move);
    expect(chooseAiMove(fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), 'medium')).toBeNull();
  });
});
