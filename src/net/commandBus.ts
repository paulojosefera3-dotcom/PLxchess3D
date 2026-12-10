import type { MultiplayerRequest } from './types';

type Listener = (request: MultiplayerRequest) => void;
const listeners = new Set<Listener>();

export function requestMultiplayerAction(request: MultiplayerRequest): void {
  listeners.forEach((listener) => listener(request));
}

export function subscribeMultiplayerActions(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
