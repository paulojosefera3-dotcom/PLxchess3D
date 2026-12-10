import type { ChessMove, Color, GameStatus, Piece, PieceType, Position, PromotionPiece, Square } from './types';
import { STANDARD_INITIAL_FEN, toFen } from './fen';

const FILES = 'abcdefgh';
const PROMOTIONS: PromotionPiece[] = ['q', 'r', 'b', 'n'];
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const;
const KING_STEPS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const;
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
const ORTHOGONALS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

export const squareToIndex = (square: Square | string): number => FILES.indexOf(square[0] ?? '') + (Number(square[1]) - 1) * 8;
export const indexToSquare = (index: number): Square => `${FILES[index % 8]}${Math.floor(index / 8) + 1}` as Square;
const inBounds = (file: number, rank: number): boolean => file >= 0 && file < 8 && rank >= 0 && rank < 8;
const pieceAt = (position: Position, file: number, rank: number): Piece | null => inBounds(file, rank) ? position.board[rank * 8 + file] ?? null : null;
const opposite = (color: Color): Color => color === 'w' ? 'b' : 'w';

export function createInitialPosition(): Position {
  const board: Array<Piece | null> = Array.from({ length: 64 }, () => null);
  const back: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let file = 0; file < 8; file += 1) {
    board[file] = { type: back[file]!, color: 'w' };
    board[8 + file] = { type: 'p', color: 'w' };
    board[48 + file] = { type: 'p', color: 'b' };
    board[56 + file] = { type: back[file]!, color: 'b' };
  }
  const position: Position = { board, initialFen: STANDARD_INITIAL_FEN, turn: 'w', castling: 'KQkq', enPassant: null, halfmoveClock: 0, fullmoveNumber: 1, history: [], repetitions: {} };
  position.repetitions[positionKey(position)] = 1;
  return position;
}

export function findKing(position: Position, color: Color): number {
  return position.board.findIndex((piece) => piece?.type === 'k' && piece.color === color);
}

export function isSquareAttacked(position: Position, target: Square | number, by: Color): boolean {
  const index = typeof target === 'number' ? target : squareToIndex(target);
  const file = index % 8; const rank = Math.floor(index / 8);
  const pawnSourceRank = rank + (by === 'w' ? -1 : 1);
  for (const df of [-1, 1]) if (pieceAt(position, file + df, pawnSourceRank)?.type === 'p' && pieceAt(position, file + df, pawnSourceRank)?.color === by) return true;
  for (const [df, dr] of KNIGHT_STEPS) { const p = pieceAt(position, file + df, rank + dr); if (p?.type === 'n' && p.color === by) return true; }
  for (const [df, dr] of KING_STEPS) { const p = pieceAt(position, file + df, rank + dr); if (p?.type === 'k' && p.color === by) return true; }
  for (const [directions, types] of [[DIAGONALS, ['b', 'q']], [ORTHOGONALS, ['r', 'q']]] as const) {
    const rayTypes: readonly PieceType[] = types;
    for (const [df, dr] of directions) {
      let f = file + df; let r = rank + dr;
      while (inBounds(f, r)) {
        const p = pieceAt(position, f, r);
        if (p) { if (p.color === by && rayTypes.includes(p.type)) return true; break; }
        f += df; r += dr;
      }
    }
  }
  return false;
}

export function isInCheck(position: Position, color: Color = position.turn): boolean {
  const king = findKing(position, color);
  return king >= 0 && isSquareAttacked(position, king, opposite(color));
}

function addPawnMove(moves: ChessMove[], from: number, to: number, color: Color): void {
  if (Math.floor(to / 8) === (color === 'w' ? 7 : 0)) for (const promotion of PROMOTIONS) moves.push({ from: indexToSquare(from), to: indexToSquare(to), promotion });
  else moves.push({ from: indexToSquare(from), to: indexToSquare(to) });
}

function pseudoLegalMoves(position: Position, color: Color): ChessMove[] {
  const moves: ChessMove[] = [];
  const add = (from: number, to: number) => moves.push({ from: indexToSquare(from), to: indexToSquare(to) });
  for (let from = 0; from < 64; from += 1) {
    const piece = position.board[from];
    if (!piece || piece.color !== color) continue;
    const file = from % 8; const rank = Math.floor(from / 8);
    if (piece.type === 'p') {
      const step = color === 'w' ? 1 : -1; const nextRank = rank + step;
      if (inBounds(file, nextRank) && !pieceAt(position, file, nextRank)) {
        addPawnMove(moves, from, nextRank * 8 + file, color);
        const home = color === 'w' ? 1 : 6; const doubleRank = rank + step * 2;
        if (rank === home && !pieceAt(position, file, doubleRank)) add(from, doubleRank * 8 + file);
      }
      for (const df of [-1, 1]) {
        const f = file + df; const r = rank + step; if (!inBounds(f, r)) continue;
        const to = r * 8 + f; const target = position.board[to];
        if ((target && target.color !== color && target.type !== 'k') || (position.enPassant && squareToIndex(position.enPassant) === to)) addPawnMove(moves, from, to, color);
      }
      continue;
    }
    const directions = piece.type === 'n' ? KNIGHT_STEPS : piece.type === 'k' ? KING_STEPS : piece.type === 'b' ? DIAGONALS : piece.type === 'r' ? ORTHOGONALS : [...DIAGONALS, ...ORTHOGONALS];
    const sliding = piece.type === 'b' || piece.type === 'r' || piece.type === 'q';
    for (const [df, dr] of directions) {
      let f = file + df; let r = rank + dr;
      while (inBounds(f, r)) {
        const target = pieceAt(position, f, r);
        if (!target) add(from, r * 8 + f);
        else { if (target.color !== color && target.type !== 'k') add(from, r * 8 + f); break; }
        if (!sliding) break;
        f += df; r += dr;
      }
    }
    if (piece.type === 'k' && !isInCheck(position, color)) {
      const homeRank = color === 'w' ? 0 : 7;
      if (from === homeRank * 8 + 4) {
        const kingRight = color === 'w' ? 'K' : 'k'; const queenRight = color === 'w' ? 'Q' : 'q';
        const rookKing = position.board[homeRank * 8 + 7];
        if (position.castling.includes(kingRight) && rookKing?.type === 'r' && rookKing.color === color && !position.board[homeRank * 8 + 5] && !position.board[homeRank * 8 + 6] && !isSquareAttacked(position, homeRank * 8 + 5, opposite(color)) && !isSquareAttacked(position, homeRank * 8 + 6, opposite(color))) add(from, homeRank * 8 + 6);
        const rookQueen = position.board[homeRank * 8];
        if (position.castling.includes(queenRight) && rookQueen?.type === 'r' && rookQueen.color === color && !position.board[homeRank * 8 + 1] && !position.board[homeRank * 8 + 2] && !position.board[homeRank * 8 + 3] && !isSquareAttacked(position, homeRank * 8 + 3, opposite(color)) && !isSquareAttacked(position, homeRank * 8 + 2, opposite(color))) add(from, homeRank * 8 + 2);
      }
    }
  }
  return moves;
}

function applyUnchecked(position: Position, move: ChessMove): Position {
  const board = [...position.board]; const from = squareToIndex(move.from); const to = squareToIndex(move.to);
  const piece = board[from]; if (!piece) return position;
  let captured = board[to]; board[from] = null;
  if (piece.type === 'p' && position.enPassant && move.to === position.enPassant && from % 8 !== to % 8 && !captured) {
    const capturedIndex = to + (piece.color === 'w' ? -8 : 8); captured = board[capturedIndex]; board[capturedIndex] = null;
  }
  if (piece.type === 'k' && Math.abs(to - from) === 2) {
    const rookFrom = to > from ? Math.floor(from / 8) * 8 + 7 : Math.floor(from / 8) * 8;
    const rookTo = to > from ? to - 1 : to + 1; board[rookTo] = board[rookFrom]; board[rookFrom] = null;
  }
  board[to] = { type: move.promotion ?? piece.type, color: piece.color };
  let castling = position.castling;
  const remove = (rights: string) => { for (const right of rights) castling = castling.replace(right, ''); };
  if (piece.type === 'k') remove(piece.color === 'w' ? 'KQ' : 'kq');
  if (from === 0 || to === 0) remove('Q'); if (from === 7 || to === 7) remove('K');
  if (from === 56 || to === 56) remove('q'); if (from === 63 || to === 63) remove('k');
  const enPassant = piece.type === 'p' && Math.abs(to - from) === 16 ? indexToSquare((to + from) / 2) : null;
  return {
    ...position, board, turn: opposite(piece.color), castling: castling || '-', enPassant,
    halfmoveClock: piece.type === 'p' || captured ? 0 : position.halfmoveClock + 1,
    fullmoveNumber: position.fullmoveNumber + (piece.color === 'b' ? 1 : 0),
  };
}

/** Fast position transition for search; only call with a move from getLegalMoves. */
export function applyMoveForAnalysis(position: Position, move: ChessMove): Position {
  return applyUnchecked(position, move);
}

export function getLegalMoves(position: Position, from?: Square): ChessMove[] {
  return pseudoLegalMoves(position, position.turn).filter((move) => (!from || move.from === from) && !isInCheck(applyUnchecked(position, move), position.turn));
}

function sameMove(a: ChessMove, b: ChessMove): boolean { return a.from === b.from && a.to === b.to && a.promotion === b.promotion; }

export function positionKey(position: Position): string {
  const pieces = position.board.map((piece) => piece ? `${piece.color}${piece.type}` : '..').join('');
  let ep = '-';
  if (position.enPassant) {
    const candidates = getLegalMoves(position).some((move) => move.to === position.enPassant && position.board[squareToIndex(move.from)]?.type === 'p');
    if (candidates) ep = position.enPassant;
  }
  return `${pieces} ${position.turn} ${position.castling} ${ep}`;
}

function formatSan(position: Position, move: ChessMove): string {
  const fromIndex = squareToIndex(move.from); const toIndex = squareToIndex(move.to); const piece = position.board[fromIndex];
  if (!piece) return '';
  const isEp = piece.type === 'p' && position.enPassant === move.to && fromIndex % 8 !== toIndex % 8;
  const capture = Boolean(position.board[toIndex]) || isEp;
  let san = '';
  if (piece.type === 'k' && Math.abs(toIndex - fromIndex) === 2) san = toIndex > fromIndex ? 'O-O' : 'O-O-O';
  else {
    const letter: Record<PieceType, string> = { p: '', n: 'N', b: 'B', r: 'R', q: 'Q', k: 'K' };
    san = letter[piece.type];
    if (piece.type === 'p' && capture) san += move.from[0];
    if (piece.type !== 'p') {
      const competitors = getLegalMoves(position).filter((other) => other.to === move.to && other.from !== move.from && position.board[squareToIndex(other.from)]?.type === piece.type);
      if (competitors.length) {
        const sameFile = competitors.some((other) => other.from[0] === move.from[0]);
        const sameRank = competitors.some((other) => other.from[1] === move.from[1]);
        san += !sameFile ? move.from[0] : !sameRank ? move.from[1] : `${move.from[0]}${move.from[1]}`;
      }
    }
    if (capture) san += 'x';
    san += move.to;
    if (move.promotion) san += `=${letter[move.promotion]}`;
  }
  const next = applyUnchecked(position, move);
  if (isInCheck(next, next.turn)) san += getLegalMoves(next).length === 0 ? '#' : '+';
  return san;
}

export function makeMove(position: Position, move: ChessMove): Position {
  const legal = getLegalMoves(position).find((candidate) => sameMove(candidate, move));
  if (!legal) throw new Error(`Lance ilegal: ${move.from}-${move.to}`);
  const san = formatSan(position, legal);
  const next = applyUnchecked(position, legal);
  const key = positionKey(next);
  const repetitions = { ...position.repetitions, [key]: (position.repetitions[key] ?? 0) + 1 };
  const record = { move: legal, san, fen: toFen(next) };
  return { ...next, history: [...position.history, record], repetitions };
}

export function isInsufficientMaterial(position: Position): boolean {
  const minors: Array<{ type: PieceType; color: Color; squareColor: number }> = [];
  for (let i = 0; i < 64; i += 1) {
    const piece = position.board[i];
    if (!piece || piece.type === 'k') continue;
    if (piece.type === 'p' || piece.type === 'r' || piece.type === 'q') return false;
    minors.push({ type: piece.type, color: piece.color, squareColor: ((i % 8) + Math.floor(i / 8)) % 2 });
  }
  if (minors.length <= 1) return true;
  return minors.length === 2 && minors.every((piece) => piece.type === 'b') && minors[0]!.squareColor === minors[1]!.squareColor;
}

export function getGameStatus(position: Position): GameStatus {
  const check = isInCheck(position);
  const legal = getLegalMoves(position);
  const currentKey = positionKey(position);
  let result: GameStatus['result'] = null; let winner: Color | null = null;
  if (!legal.length) { result = check ? 'checkmate' : 'stalemate'; if (check) winner = opposite(position.turn); }
  else if ((position.repetitions[currentKey] ?? 0) >= 5) result = 'fivefold';
  else if (position.halfmoveClock >= 150) result = 'seventyFiveMoves';
  else if (isInsufficientMaterial(position)) result = 'insufficientMaterial';
  return { check, result, winner, canClaimThreefold: (position.repetitions[currentKey] ?? 0) >= 3, canClaimFiftyMoves: position.halfmoveClock >= 100 };
}

export function exportPgn(position: Position, result = '*'): string {
  const status = getGameStatus(position);
  const end = result !== '*' ? result : status.result === 'checkmate' ? (status.winner === 'w' ? '1-0' : '0-1') : status.result ? '1/2-1/2' : '*';
  const moves: string[] = [];
  position.history.forEach((entry, index) => {
    if (index % 2 === 0) moves.push(`${Math.floor(index / 2) + 1}. ${entry.san}`);
    else moves[moves.length - 1] += ` ${entry.san}`;
  });
  const setup = position.initialFen === STANDARD_INITIAL_FEN ? '' : `[SetUp "1"]\n[FEN "${position.initialFen}"]\n`;
  return `[Event "PLxchess3D Arena"]\n[Site "Local"]\n[Date "${new Date().toISOString().slice(0, 10).replaceAll('-', '.')}"]\n${setup}[Result "${end}"]\n\n${moves.join(' ')}${moves.length ? ' ' : ''}${end}`;
}
