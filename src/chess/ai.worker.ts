import { chooseAiMove } from './ai';
import type { Difficulty } from './ai';
import type { ChessMove, Position } from './types';

interface AiRequest { id: number; position: Position; difficulty: Difficulty }
interface AiResponse { id: number; move: ChessMove | null }

self.addEventListener('message', (event: MessageEvent<AiRequest>) => {
  const { id, position, difficulty } = event.data;
  const response: AiResponse = { id, move: chooseAiMove(position, difficulty) };
  self.postMessage(response);
});
