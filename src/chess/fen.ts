import type { Color, Piece, PieceType, Position, Square } from './types';
import { positionKey } from './engine';

const VALID_PIECES = new Set('pnbrqkPNBRQK');
export const STANDARD_INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function toFen(position: Position): string {
  const ranks: string[] = [];
  for (let rank = 7; rank >= 0; rank -= 1) {
    let line = ''; let empty = 0;
    for (let file = 0; file < 8; file += 1) {
      const piece = position.board[rank * 8 + file];
      if (!piece) { empty += 1; continue; }
      if (empty) { line += empty; empty = 0; }
      line += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
    }
    if (empty) line += empty;
    ranks.push(line);
  }
  return `${ranks.join('/')} ${position.turn} ${position.castling || '-'} ${position.enPassant ?? '-'} ${position.halfmoveClock} ${position.fullmoveNumber}`;
}

export function fromFen(fen: string): Position {
  const fields = fen.trim().split(/\s+/);
  if (fields.length !== 6) throw new Error('FEN deve conter seis campos.');
  const [layout, active, castlingField, epField, halfmoveField, fullmoveField] = fields as [string, string, string, string, string, string];
  const rankFields = layout.split('/');
  if (rankFields.length !== 8) throw new Error('O tabuleiro FEN deve conter oito fileiras.');
  const board: Array<Piece | null> = Array.from({ length: 64 }, () => null);
  rankFields.forEach((row, rowIndex) => {
    let file = 0; const rank = 7 - rowIndex;
    for (const char of row) {
      if (/^[1-8]$/.test(char)) {
        file += Number(char);
        if (file > 8) throw new Error(`A fileira ${8 - rowIndex} possui mais de oito casas.`);
        continue;
      }
      if (!VALID_PIECES.has(char) || file >= 8) throw new Error(`Peça ou fileira inválida no FEN: ${char}`);
      const color: Color = char === char.toUpperCase() ? 'w' : 'b';
      board[rank * 8 + file] = { type: char.toLowerCase() as PieceType, color };
      file += 1;
    }
    if (file !== 8) throw new Error(`A fileira ${8 - rowIndex} não possui oito casas.`);
  });
  if (active !== 'w' && active !== 'b') throw new Error('Cor ativa inválida no FEN.');
  if (castlingField !== '-' && (!/^[KQkq]+$/.test(castlingField) || new Set(castlingField).size !== castlingField.length)) throw new Error('Direitos de roque inválidos no FEN.');
  const castlingOrder = 'KQkq';
  const castling = castlingField === '-' ? '-' : [...castlingOrder].filter((right) => castlingField.includes(right)).join('') || '-';
  if (castling.includes('K') && (board[4]?.type !== 'k' || board[4]?.color !== 'w' || board[7]?.type !== 'r' || board[7]?.color !== 'w')) throw new Error('O roque curto das brancas não corresponde ao tabuleiro.');
  if (castling.includes('Q') && (board[4]?.type !== 'k' || board[4]?.color !== 'w' || board[0]?.type !== 'r' || board[0]?.color !== 'w')) throw new Error('O roque longo das brancas não corresponde ao tabuleiro.');
  if (castling.includes('k') && (board[60]?.type !== 'k' || board[60]?.color !== 'b' || board[63]?.type !== 'r' || board[63]?.color !== 'b')) throw new Error('O roque curto das pretas não corresponde ao tabuleiro.');
  if (castling.includes('q') && (board[60]?.type !== 'k' || board[60]?.color !== 'b' || board[56]?.type !== 'r' || board[56]?.color !== 'b')) throw new Error('O roque longo das pretas não corresponde ao tabuleiro.');
  const ep = epField === '-' ? null : epField;
  if (ep && !/^[a-h][36]$/.test(ep)) throw new Error('Casa en passant inválida no FEN.');
  if (ep && ep[1] !== (active === 'w' ? '6' : '3')) throw new Error('A casa en passant não corresponde ao lado ativo no FEN.');
  if (ep) {
    const targetIndex = (Number(ep[1]) - 1) * 8 + 'abcdefgh'.indexOf(ep[0]!);
    const pawnIndex = targetIndex + (active === 'w' ? -8 : 8);
    const originIndex = targetIndex + (active === 'w' ? 8 : -8);
    const movedPawnColor: Color = active === 'w' ? 'b' : 'w';
    if (board[targetIndex] || board[pawnIndex]?.type !== 'p' || board[pawnIndex]?.color !== movedPawnColor || board[originIndex]) throw new Error('A casa en passant não corresponde a um avanço duplo recente.');
  }
  if (!/^\d+$/.test(halfmoveField) || !/^\d+$/.test(fullmoveField)) throw new Error('Contadores FEN inválidos.');
  const halfmoveClock = Number(halfmoveField); const fullmoveNumber = Number(fullmoveField);
  if (!Number.isSafeInteger(halfmoveClock) || halfmoveClock < 0 || !Number.isSafeInteger(fullmoveNumber) || fullmoveNumber < 1) throw new Error('Contadores FEN inválidos.');
  if (board.filter((piece) => piece?.type === 'k' && piece.color === 'w').length !== 1 || board.filter((piece) => piece?.type === 'k' && piece.color === 'b').length !== 1) throw new Error('A posição deve conter exatamente um rei de cada cor.');
  if (board.some((piece, index) => piece?.type === 'p' && (index < 8 || index >= 56))) throw new Error('Um peão não pode estar na primeira ou na última fileira.');
  const whiteKing = board.findIndex((piece) => piece?.type === 'k' && piece.color === 'w');
  const blackKing = board.findIndex((piece) => piece?.type === 'k' && piece.color === 'b');
  if (Math.abs(whiteKing % 8 - blackKing % 8) <= 1 && Math.abs(Math.floor(whiteKing / 8) - Math.floor(blackKing / 8)) <= 1) throw new Error('Os reis não podem ocupar casas adjacentes.');
  const position: Position = { board, initialFen: '', turn: active, castling, enPassant: ep as Square | null, halfmoveClock, fullmoveNumber, history: [], repetitions: {} };
  position.initialFen = toFen(position);
  position.repetitions[positionKey(position)] = 1;
  return position;
}
