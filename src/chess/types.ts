export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type Square = `${'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'}${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

export interface Piece { type: PieceType; color: Color }
export interface ChessMove { from: Square; to: Square; promotion?: PromotionPiece }
export interface MoveRecord { move: ChessMove; san: string; fen: string }
export interface Position {
  board: Array<Piece | null>;
  initialFen: string;
  turn: Color;
  castling: string;
  enPassant: Square | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  history: MoveRecord[];
  repetitions: Record<string, number>;
}
export type GameResult = 'checkmate' | 'stalemate' | 'fivefold' | 'seventyFiveMoves' | 'insufficientMaterial' | null;
export interface GameStatus {
  check: boolean;
  result: GameResult;
  winner: Color | null;
  canClaimThreefold: boolean;
  canClaimFiftyMoves: boolean;
}
