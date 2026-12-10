import type { Square } from '../chess/types';

export const boardDrag = {
  active: false,
  from: null as Square | null,
  originX: 0,
  originZ: 0,
  x: 0,
  y: 0,
  z: 0,
};

export function clearBoardDrag(): void {
  boardDrag.active = false;
  boardDrag.from = null;
}
