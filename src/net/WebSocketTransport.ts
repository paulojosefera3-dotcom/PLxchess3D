import type { ClientMessage, ServerMessage, TransportEvent } from './types';
import type { CreateAccountPayload, EditablePlayerProfile } from '../auth/types';
import type { MultiplayerTransport } from './MultiplayerTransport';
import { NO_TIME_CONTROL, type TimeControlSettings } from '../chess/timeControls';
import type { ChallengeColorPreference } from './types';

const CLIENT_ID_KEY = 'chessbound.clientId';
const ROOM_CODE_KEY = 'chessbound.roomCode';
const AUTH_TOKEN_KEY = 'chessbound.sessionToken';
const getStorage = (): Storage | null => {
  try { return typeof window === 'undefined' ? null : window.localStorage; }
  catch { return null; }
};
const getOrCreateClientId = (): string => {
  const storage = getStorage();
  const existing = storage?.getItem(CLIENT_ID_KEY);
  if (existing) return existing;
  const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `cb-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  storage?.setItem(CLIENT_ID_KEY, id);
  return id;
};

const serverMessageTypes = new Set<ServerMessage['type']>([
  'auth-ok', 'auth-error', 'profile-saved', 'logged-out', 'room-ready', 'snapshot', 'queued', 'move', 'draw-offer', 'opponent-profile', 'opponent-disconnected',
  'opponent-reconnected', 'game-over', 'room-left', 'friends-data', 'friend-notice', 'friend-challenge', 'friend-challenge-status', 'clock-state', 'rejected', 'error',
]);

function decodeServerMessage(data: unknown): ServerMessage | null {
  try {
    const parsed: unknown = JSON.parse(String(data));
    if (!parsed || typeof parsed !== 'object' || !('type' in parsed) || typeof parsed.type !== 'string') return null;
    return serverMessageTypes.has(parsed.type as ServerMessage['type']) ? parsed as ServerMessage : null;
  } catch { return null; }
}

export class WebSocketTransport implements MultiplayerTransport {
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<(event: TransportEvent) => void>();
  private readonly clientId = getOrCreateClientId();
  private readonly pending: ClientMessage[] = [];
  private roomCode = getStorage()?.getItem(ROOM_CODE_KEY) ?? null;
  private authToken = getStorage()?.getItem(AUTH_TOKEN_KEY) ?? null;
  private retryTimer: number | null = null;
  private retryCount = 0;
  private manualClose = false;

  subscribe(listener: (event: TransportEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connect(): void {
    this.manualClose = false;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) return;
    this.emit({ type: 'connection', status: this.retryCount > 0 ? 'reconnecting' : 'connecting' });
    const env = (import.meta as ImportMeta & { env?: { VITE_MULTIPLAYER_URL?: string; DEV?: boolean } }).env;
    const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const endpoint = env?.VITE_MULTIPLAYER_URL || (env?.DEV ? `${scheme}//${window.location.hostname}:8787` : `${scheme}//${window.location.host}`);
    try { this.socket = new WebSocket(endpoint); }
    catch { this.scheduleReconnect(); return; }
    this.socket.onopen = () => {
      this.retryCount = 0;
      this.emit({ type: 'connection', status: 'connected' });
      if (this.authToken) this.sendRaw({ type: 'resume-auth', token: this.authToken });
      const actions = this.pending.splice(0);
      actions.forEach((action) => this.sendRaw(action));
      const hasRoomIntent = actions.some((action) => action.type === 'matchmake' || (action.type === 'friend-challenge-response' && action.accept));
      if (!hasRoomIntent && this.roomCode) this.sendRaw({ type: 'resume', clientId: this.clientId, code: this.roomCode });
    };
    this.socket.onmessage = (message) => {
      const event = decodeServerMessage(message.data);
      if (!event) return;
      if (event.type === 'auth-ok') { this.authToken = event.token; getStorage()?.setItem(AUTH_TOKEN_KEY, event.token); }
      if (event.type === 'auth-error' && event.clearToken) { this.authToken = null; getStorage()?.removeItem(AUTH_TOKEN_KEY); }
      if (event.type === 'logged-out') { this.authToken = null; getStorage()?.removeItem(AUTH_TOKEN_KEY); }
      if (event.type === 'room-ready' || event.type === 'snapshot') this.rememberRoom(event.code);
      if (event.type === 'room-left') this.rememberRoom(null);
      this.emit(event);
    };
    this.socket.onclose = () => {
      this.socket = null;
      this.emit({ type: 'connection', status: this.manualClose ? 'disconnected' : 'reconnecting' });
      if (!this.manualClose) this.scheduleReconnect();
    };
    this.socket.onerror = () => this.socket?.close();
  }

  challengeFriend(username: string, timeControl: TimeControlSettings, colorPreference: ChallengeColorPreference): void {
    this.command({ type: 'friend-challenge', username, clientId: this.clientId, timeControl, colorPreference });
  }
  respondToFriendChallenge(challengeId: string, accept: boolean): void {
    this.command({ type: 'friend-challenge-response', challengeId, accept, clientId: this.clientId });
  }
  cancelFriendChallenge(challengeId: string): void { this.command({ type: 'friend-challenge-cancel', challengeId }); }
  matchmaking(timeControl: TimeControlSettings = NO_TIME_CONTROL): void { this.command({ type: 'matchmake', clientId: this.clientId, timeControl }); }
  leaveRoom(): void { this.command({ type: 'leave-room' }); this.rememberRoom(null); }
  send(message: Exclude<ClientMessage, { type: 'friend-challenge' | 'friend-challenge-response' | 'friend-challenge-cancel' | 'matchmake' | 'resume' }>): void { this.command(message); }
  register(account: CreateAccountPayload): void { this.command({ type: 'register', account }); }
  login(username: string, password: string): void { this.command({ type: 'login', username, password }); }
  updateProfile(profile: EditablePlayerProfile): void { this.command({ type: 'profile-update', profile }); }
  logout(): void { this.command({ type: 'logout' }); this.authToken = null; getStorage()?.removeItem(AUTH_TOKEN_KEY); }

  close(): void {
    this.manualClose = true;
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.pending.length = 0;
    this.socket?.close();
    this.socket = null;
    this.emit({ type: 'connection', status: 'disconnected' });
  }

  private command(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.sendRaw(message);
    else { this.pending.push(message); this.connect(); }
  }

  private sendRaw(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private scheduleReconnect(): void {
    if (this.manualClose || this.retryTimer !== null) return;
    const delay = Math.min(8000, 500 * 2 ** Math.min(this.retryCount, 4));
    this.retryCount += 1;
    this.retryTimer = window.setTimeout(() => { this.retryTimer = null; this.connect(); }, delay);
  }

  private rememberRoom(code: string | null): void {
    this.roomCode = code;
    if (code) getStorage()?.setItem(ROOM_CODE_KEY, code); else getStorage()?.removeItem(ROOM_CODE_KEY);
  }

  private emit(event: TransportEvent): void { this.listeners.forEach((listener) => listener(event)); }
}

export const multiplayerTransport = new WebSocketTransport();
