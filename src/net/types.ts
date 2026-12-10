import type { ChessMove, Color, Position } from '../chess/types';
import type { CreateAccountPayload, EditablePlayerProfile, PlayerProfile } from '../auth/types';
import type { TimeControlSettings } from '../chess/timeControls';
import type { ChessExperienceLevel } from '../auth/experience';

export type DrawClaim = 'threefold' | 'fifty';
export interface FriendSummary { username: string; displayName: string; avatar: string; online: boolean }
export interface FriendInvite extends FriendSummary { code: string }

export type ClientMessage =
  | { type: 'register'; account: CreateAccountPayload }
  | { type: 'login'; username: string; password: string }
  | { type: 'resume-auth'; token: string }
  | { type: 'profile-update'; profile: EditablePlayerProfile }
  | { type: 'experience-assessment'; experienceLevel: ChessExperienceLevel }
  | { type: 'logout' }
  | { type: 'friends-list' }
  | { type: 'friend-request'; username: string }
  | { type: 'friend-response'; username: string; accept: boolean }
  | { type: 'friend-remove'; username: string }
  | { type: 'friend-invite'; username: string; code: string }
  | { type: 'turn-animation-done' }
  | { type: 'create-room'; clientId: string; timeControl?: TimeControlSettings }
  | { type: 'join-room'; clientId: string; code: string }
  | { type: 'matchmake'; clientId: string; timeControl?: TimeControlSettings }
  | { type: 'resume'; clientId: string; code: string }
  | { type: 'leave-room' }
  | { type: 'move'; move: ChessMove }
  | { type: 'resign' }
  | { type: 'offer-draw' }
  | { type: 'accept-draw' }
  | { type: 'claim-draw'; claim: DrawClaim };

export type ServerMessage =
  | { type: 'auth-ok'; profile: PlayerProfile; token: string }
  | { type: 'auth-error'; message: string; clearToken?: boolean }
  | { type: 'profile-saved'; profile: PlayerProfile }
  | { type: 'logged-out' }
  | { type: 'friends-data'; friends: FriendSummary[]; incomingRequests: FriendSummary[]; outgoingRequests: FriendSummary[] }
  | { type: 'friend-notice'; message: string }
  | { type: 'friend-invite'; invite: FriendInvite }
  | { type: 'room-created'; code: string; color: Color; timeControl: TimeControlSettings }
  | { type: 'room-ready'; code: string; color: Color; position: Position; players: Record<Color, PlayerProfile | null>; timeControl: TimeControlSettings }
  | { type: 'snapshot'; code: string; color: Color; position: Position; players: Record<Color, PlayerProfile | null>; opponentConnected: boolean; timeControl: TimeControlSettings }
  | { type: 'clock-state'; clocks: Record<Color, number>; activeColor: Color | null }
  | { type: 'queued' }
  | { type: 'move'; move: ChessMove; color: Color; position: Position; fen: string }
  | { type: 'draw-offer'; color: Color }
  | { type: 'opponent-profile'; color: Color; profile: PlayerProfile }
  | { type: 'opponent-disconnected'; color: Color }
  | { type: 'opponent-reconnected'; color: Color }
  | { type: 'game-over'; reason: string; winner: Color | null; profiles: Record<Color, PlayerProfile | null> }
  | { type: 'room-left' }
  | { type: 'rejected'; reason: string }
  | { type: 'error'; message: string };

export type TransportStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type TransportEvent = ServerMessage | { type: 'connection'; status: TransportStatus };

export interface MultiplayerTransport {
  subscribe(listener: (event: TransportEvent) => void): () => void;
  connect(): void;
  createRoom(timeControl?: TimeControlSettings): void;
  joinRoom(code: string): void;
  matchmaking(timeControl?: TimeControlSettings): void;
  leaveRoom(): void;
  send(message: Exclude<ClientMessage, { type: 'create-room' | 'join-room' | 'matchmake' | 'resume' }>): void;
  register(account: CreateAccountPayload): void;
  login(username: string, password: string): void;
  updateProfile(profile: EditablePlayerProfile): void;
  logout(): void;
  close(): void;
}

export interface MultiplayerRequest {
  type: 'create-room' | 'join-room' | 'matchmake' | 'leave-room' | 'move' | 'resign' | 'offer-draw' | 'accept-draw' | 'claim-draw';
  code?: string;
  move?: ChessMove;
  claim?: DrawClaim;
}

