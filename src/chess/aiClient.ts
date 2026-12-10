import { chooseAiMove, type Difficulty } from './ai';
import type { ChessMove, Position } from './types';

interface PendingRequest { resolve: (move: ChessMove | null) => void; reject: (error: Error) => void; fallback: () => ChessMove | null }
interface AiResponse { id: number; move: ChessMove | null }

let worker: Worker | null = null;
let nextRequestId = 0;
const pending = new Map<number, PendingRequest>();

function useWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module', name: 'plxchess3d-ai' });
    worker.addEventListener('message', (event: MessageEvent<AiResponse>) => {
      const request = pending.get(event.data.id);
      if (!request) return;
      pending.delete(event.data.id);
      request.resolve(event.data.move);
    });
    worker.addEventListener('error', () => {
      worker?.terminate();
      worker = null;
      for (const request of pending.values()) {
        try { request.resolve(request.fallback()); }
        catch (error) { request.reject(error instanceof Error ? error : new Error('O cálculo da IA foi interrompido.')); }
      }
      pending.clear();
    });
    return worker;
  } catch {
    return null;
  }
}

export function requestAiMove(position: Position, difficulty: Difficulty): Promise<ChessMove | null> {
  const aiWorker = useWorker();
  if (!aiWorker) return Promise.resolve(chooseAiMove(position, difficulty));
  const id = ++nextRequestId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, fallback: () => chooseAiMove(position, difficulty) });
    try { aiWorker.postMessage({ id, position, difficulty }); }
    catch { pending.delete(id); resolve(chooseAiMove(position, difficulty)); }
  });
}
