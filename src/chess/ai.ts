import { applyMoveForAnalysis, getGameStatus, getLegalMoves, isInCheck, isInsufficientMaterial, squareToIndex } from './engine';
import type { ChessMove, Color, PieceType, Position } from './types';

export type Difficulty = 'easy' | 'medium' | 'hard';
const VALUES: Record<PieceType, number> = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20_000 };
const CENTER = [3.5, 3.5];

function positionalValue(type: PieceType, file: number, rank: number, color: Color): number {
  const forwardRank = color === 'w' ? rank : 7 - rank;
  const centerDistance = Math.abs(file - CENTER[0]) + Math.abs(rank - CENTER[1]);
  switch (type) {
    case 'p': return forwardRank * 8 - Math.abs(3.5 - file) * 2;
    case 'n': return 24 - centerDistance * 7;
    case 'b': return 16 - centerDistance * 3;
    case 'r': return forwardRank === 6 ? 18 : forwardRank * 1.5;
    case 'q': return 10 - centerDistance * 2;
    case 'k': return forwardRank < 2 ? 14 - centerDistance * 2 : centerDistance * 5;
  }
}

function evaluate(position: Position, perspective: Color): number {
  let score = 0;
  for (let index = 0; index < 64; index += 1) {
    const piece = position.board[index]; if (!piece) continue;
    const file = index % 8; const rank = Math.floor(index / 8);
    const value = VALUES[piece.type] + positionalValue(piece.type, file, rank, piece.color);
    score += piece.color === perspective ? value : -value;
  }
  const status = getGameStatus(position);
  if (status.result === 'checkmate') return status.winner === perspective ? 100_000 : -100_000;
  if (status.result || isInsufficientMaterial(position)) return 0;
  if (isInCheck(position)) score += position.turn === perspective ? -22 : 22;
  return score;
}

function moveOrder(position: Position, move: ChessMove): number {
  const target = position.board[squareToIndex(move.to)];
  const attacker = position.board[squareToIndex(move.from)];
  return (target ? 10_000 + VALUES[target.type] - (attacker ? VALUES[attacker.type] / 10 : 0) : 0) + (move.promotion ? VALUES[move.promotion] : 0);
}

function search(position: Position, depth: number, alpha: number, beta: number, perspective: Color): number {
  const status = getGameStatus(position);
  if (depth === 0 || status.result) return evaluate(position, perspective);
  const moves = getLegalMoves(position).sort((a, b) => moveOrder(position, b) - moveOrder(position, a));
  if (position.turn === perspective) {
    let best = -Infinity;
    for (const move of moves) { best = Math.max(best, search(applyMoveForAnalysis(position, move), depth - 1, alpha, beta, perspective)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const move of moves) { best = Math.min(best, search(applyMoveForAnalysis(position, move), depth - 1, alpha, beta, perspective)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}

export function chooseAiMove(position: Position, difficulty: Difficulty): ChessMove | null {
  const moves = getLegalMoves(position);
  if (!moves.length) return null;
  const depth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 2 : 3;
  const perspective = position.turn;
  let bestScore = -Infinity; let bestMoves: ChessMove[] = [];
  for (const move of moves.sort((a, b) => moveOrder(position, b) - moveOrder(position, a))) {
    const score = search(applyMoveForAnalysis(position, move), depth - 1, -Infinity, Infinity, perspective);
    if (score > bestScore) { bestScore = score; bestMoves = [move]; }
    else if (score === bestScore) bestMoves.push(move);
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0] ?? null;
}
