import { applyMoveForAnalysis, getLegalMoves, isInCheck, isInsufficientMaterial, positionKey, squareToIndex } from './engine';
import type { ChessMove, Color, PieceType, Position } from './types';

export type Difficulty = 'easy' | 'medium' | 'hard';
const VALUES: Record<PieceType, number> = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20_000 };
const CENTER = [3.5, 3.5];
const MATE_SCORE = 100_000;
const MATE_THRESHOLD = MATE_SCORE - 1_000;
const MAX_TABLE_ENTRIES = 60_000;

type Bound = 'exact' | 'lower' | 'upper';
interface TableEntry { depth: number; score: number; bound: Bound; move: ChessMove | null }
type TranspositionTable = Map<string, TableEntry>;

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

function evaluateForSide(position: Position): number {
  let score = 0;
  for (let index = 0; index < 64; index += 1) {
    const piece = position.board[index];
    if (!piece) continue;
    const sign = piece.color === position.turn ? 1 : -1;
    score += sign * (VALUES[piece.type] + positionalValue(piece.type, index % 8, Math.floor(index / 8), piece.color));
  }
  if (isInCheck(position)) score -= 28;
  return score;
}

function isAutomaticDraw(position: Position): boolean {
  return position.halfmoveClock >= 150 || isInsufficientMaterial(position);
}

function orderMoves(position: Position, moves: ChessMove[], preferred: ChessMove | null = null): ChessMove[] {
  return moves.sort((a, b) => moveOrder(position, b, preferred) - moveOrder(position, a, preferred));
}

function moveOrder(position: Position, move: ChessMove, preferred: ChessMove | null): number {
  if (preferred && move.from === preferred.from && move.to === preferred.to && move.promotion === preferred.promotion) return 1_000_000;
  const target = position.board[squareToIndex(move.to)];
  const attacker = position.board[squareToIndex(move.from)];
  const captureScore = target && attacker ? 10_000 + VALUES[target.type] * 10 - VALUES[attacker.type] : 0;
  const promotionScore = move.promotion ? 8_000 + VALUES[move.promotion] : 0;
  const file = move.to.charCodeAt(0) - 97;
  const rank = Number(move.to[1]) - 1;
  const centerScore = 14 - Math.round((Math.abs(3.5 - file) + Math.abs(3.5 - rank)) * 2);
  return captureScore + promotionScore + centerScore;
}

function scoreToTable(score: number, ply: number): number {
  if (score >= MATE_THRESHOLD) return score + ply;
  if (score <= -MATE_THRESHOLD) return score - ply;
  return score;
}

function scoreFromTable(score: number, ply: number): number {
  if (score >= MATE_THRESHOLD) return score - ply;
  if (score <= -MATE_THRESHOLD) return score + ply;
  return score;
}

function quiescence(position: Position, alpha: number, beta: number, ply: number, remaining: number): number {
  const inCheck = isInCheck(position);
  const allMoves = getLegalMoves(position);
  if (!allMoves.length) return inCheck ? -MATE_SCORE + ply : 0;
  if (isAutomaticDraw(position)) return 0;

  const standPat = evaluateForSide(position);
  if (remaining <= 0) return standPat - (inCheck ? 120 : 0);
  if (!inCheck) {
    if (standPat >= beta) return beta;
    alpha = Math.max(alpha, standPat);
  }

  const moves = inCheck ? allMoves : allMoves.filter((move) => position.board[squareToIndex(move.to)] !== null || Boolean(move.promotion));
  if (!moves.length) return standPat;
  for (const move of orderMoves(position, moves)) {
    const score = -quiescence(applyMoveForAnalysis(position, move), -beta, -alpha, ply + 1, remaining - 1);
    if (score >= beta) return beta;
    alpha = Math.max(alpha, score);
  }
  return alpha;
}

function search(position: Position, depth: number, alpha: number, beta: number, ply: number, table: TranspositionTable): number {
  const alphaOriginal = alpha;
  const betaOriginal = beta;
  const legalMoves = getLegalMoves(position);
  const inCheck = isInCheck(position);
  if (!legalMoves.length) return inCheck ? -MATE_SCORE + ply : 0;
  if (isAutomaticDraw(position)) return 0;
  if (depth <= 0) return quiescence(position, alpha, beta, ply, 5);

  const key = `${positionKey(position)} ${Math.min(position.halfmoveClock, 150)}`;
  const cached = table.get(key);
  let preferred = cached?.move ?? null;
  if (cached && cached.depth >= depth) {
    const score = scoreFromTable(cached.score, ply);
    if (cached.bound === 'exact') return score;
    if (cached.bound === 'lower') alpha = Math.max(alpha, score);
    else beta = Math.min(beta, score);
    if (alpha >= beta) return score;
  }

  let bestScore = -Infinity;
  let bestMove: ChessMove | null = null;
  for (const move of orderMoves(position, legalMoves, preferred)) {
    const score = -search(applyMoveForAnalysis(position, move), depth - 1, -beta, -alpha, ply + 1, table);
    if (score > bestScore) { bestScore = score; bestMove = move; }
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }

  const bound: Bound = bestScore <= alphaOriginal ? 'upper' : bestScore >= betaOriginal ? 'lower' : 'exact';
  if (table.size >= MAX_TABLE_ENTRIES) table.clear();
  table.set(key, { depth, score: scoreToTable(bestScore, ply), bound, move: bestMove });
  return bestScore;
}

export function chooseAiMove(position: Position, difficulty: Difficulty): ChessMove | null {
  const legalMoves = getLegalMoves(position);
  if (!legalMoves.length) return null;

  const maximumDepth = difficulty === 'easy' ? 1 : difficulty === 'medium' ? 3 : 4;
  const table: TranspositionTable = new Map();
  const candidates = orderMoves(position, legalMoves);
  let bestMove = candidates[0] ?? null;

  for (let depth = 1; depth <= maximumDepth; depth += 1) {
    let bestScore = -Infinity;
    let bestAtDepth: ChessMove[] = [];
    const rootPreferred = table.get(`${positionKey(position)} ${Math.min(position.halfmoveClock, 150)}`)?.move ?? bestMove;
    for (const move of orderMoves(position, candidates, rootPreferred)) {
      const score = -search(applyMoveForAnalysis(position, move), depth - 1, -Infinity, Infinity, 1, table);
      if (score > bestScore) { bestScore = score; bestAtDepth = [move]; }
      else if (score === bestScore) bestAtDepth.push(move);
    }
    if (bestAtDepth.length) bestMove = bestAtDepth[Math.floor(Math.random() * bestAtDepth.length)] ?? bestMove;
  }

  // The easiest opponent deliberately varies its play and avoids perfect precision.
  if (difficulty === 'easy' && Math.random() < 0.18) return candidates[Math.floor(Math.random() * candidates.length)] ?? bestMove;
  return bestMove;
}
