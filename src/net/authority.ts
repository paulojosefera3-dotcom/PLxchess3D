import { getLegalMoves } from '../chess/engine';
import type { ChessMove, Color, Position } from '../chess/types';

export function authorizeMove(position: Position, player: Color, requested: ChessMove): ChessMove | null {
  if (position.turn !== player) return null;
  return getLegalMoves(position).find((move) => move.from === requested.from
    && move.to === requested.to
    && move.promotion === requested.promotion) ?? null;
}
