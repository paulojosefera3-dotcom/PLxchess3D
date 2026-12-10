import { create } from 'zustand';
import type { Color } from '../chess/types';
import type { PlayerProfile } from '../auth/types';
import type { FriendChallengeInvite, FriendSummary, OutgoingFriendChallenge } from './types';

export type MultiplayerStatus = 'disconnected' | 'connecting' | 'connected' | 'waiting' | 'queued' | 'playing' | 'reconnecting';
interface MultiplayerState {
  status: MultiplayerStatus;
  roomCode: string | null;
  color: Color | null;
  opponentConnected: boolean;
  players: Record<Color, PlayerProfile | null>;
  friends: FriendSummary[];
  incomingFriendRequests: FriendSummary[];
  outgoingFriendRequests: FriendSummary[];
  incomingChallenges: FriendChallengeInvite[];
  outgoingChallenges: OutgoingFriendChallenge[];
  friendNotice: string;
  message: string;
  error: string | null;
  update: (patch: Partial<Omit<MultiplayerState, 'update'>>) => void;
  reset: () => void;
}

const baseState = { status: 'disconnected' as MultiplayerStatus, roomCode: null, color: null, opponentConnected: false, players: { w: null, b: null }, friends: [], incomingFriendRequests: [], outgoingFriendRequests: [], incomingChallenges: [], outgoingChallenges: [], friendNotice: '', message: '', error: null };
export const useMultiplayerStore = create<MultiplayerState>((set) => ({
  ...baseState,
  update: (patch) => set(patch),
  reset: () => set(baseState),
}));
