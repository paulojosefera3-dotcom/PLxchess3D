import type { ChessMove, Square } from '../chess/types';
import type { CreateAccountPayload } from '../auth/types';
import type { ClientMessage, DrawClaim } from './types';
import { NO_TIME_CONTROL, parseTimeControl } from '../chess/timeControls';
import { isChessExperienceLevel } from '../auth/experience';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isClientId = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const isCode = (value: unknown): value is string => typeof value === 'string' && /^[A-Z0-9]{4,8}$/i.test(value);
const isChallengeId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(value);

export function parseClientMessage(value: unknown): ClientMessage | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null;
  switch (value.type) {
    case 'register': {
      if (!isRecord(value.account)) return null;
      const { username, password, displayName, bio, avatar, sharePublicProfile, experienceLevel } = value.account;
      return [username, password, displayName, bio, avatar].every((field) => typeof field === 'string') && isChessExperienceLevel(experienceLevel)
        ? { type: 'register', account: { username, password, displayName, bio, avatar, sharePublicProfile: sharePublicProfile === true, experienceLevel } as CreateAccountPayload } : null;
    }
    case 'experience-assessment': return isChessExperienceLevel(value.experienceLevel)
      ? { type: 'experience-assessment', experienceLevel: value.experienceLevel } : null;
    case 'login': return typeof value.username === 'string' && typeof value.password === 'string' ? { type: 'login', username: value.username, password: value.password } : null;
    case 'resume-auth': return typeof value.token === 'string' ? { type: 'resume-auth', token: value.token } : null;
    case 'profile-update': {
      if (!isRecord(value.profile) || typeof value.profile.displayName !== 'string' || typeof value.profile.bio !== 'string' || typeof value.profile.avatar !== 'string') return null;
      return { type: 'profile-update', profile: { displayName: value.profile.displayName, bio: value.profile.bio, avatar: value.profile.avatar, sharePublicProfile: value.profile.sharePublicProfile === true } };
    }
    case 'logout': return { type: 'logout' };
    case 'friends-list': return { type: 'friends-list' };
    case 'friend-request': return typeof value.username === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(value.username)
      ? { type: 'friend-request', username: value.username } : null;
    case 'friend-response': return typeof value.username === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(value.username) && typeof value.accept === 'boolean'
      ? { type: 'friend-response', username: value.username, accept: value.accept } : null;
    case 'friend-remove': return typeof value.username === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(value.username)
      ? { type: 'friend-remove', username: value.username } : null;
    case 'friend-challenge': {
      const timeControl = parseTimeControl(value.timeControl);
      const colorPreference = value.colorPreference;
      return typeof value.username === 'string' && /^[A-Za-z0-9_]{3,20}$/.test(value.username) && isClientId(value.clientId)
        && timeControl && (colorPreference === 'white' || colorPreference === 'black' || colorPreference === 'random')
        ? { type: 'friend-challenge', username: value.username, clientId: value.clientId, timeControl, colorPreference } : null;
    }
    case 'friend-challenge-response': return isChallengeId(value.challengeId) && typeof value.accept === 'boolean' && isClientId(value.clientId)
      ? { type: 'friend-challenge-response', challengeId: value.challengeId, accept: value.accept, clientId: value.clientId } : null;
    case 'friend-challenge-cancel': return isChallengeId(value.challengeId)
      ? { type: 'friend-challenge-cancel', challengeId: value.challengeId } : null;
    case 'matchmake': {
      const timeControl = value.timeControl === undefined ? NO_TIME_CONTROL : parseTimeControl(value.timeControl);
      return isClientId(value.clientId) && timeControl ? { type: 'matchmake', clientId: value.clientId, timeControl } : null;
    }
    case 'turn-animation-done': return { type: 'turn-animation-done' };
    case 'resume': return isClientId(value.clientId) && isCode(value.code) ? { type: 'resume', clientId: value.clientId, code: value.code.toUpperCase() } : null;
    case 'leave-room': return { type: 'leave-room' };
    case 'move': {
      if (!isRecord(value.move)) return null;
      const { from, to, promotion } = value.move;
      if (typeof from !== 'string' || !/^[a-h][1-8]$/.test(from) || typeof to !== 'string' || !/^[a-h][1-8]$/.test(to)) return null;
      if (promotion !== undefined && !['q', 'r', 'b', 'n'].includes(String(promotion))) return null;
      return { type: 'move', move: { from: from as Square, to: to as Square, ...(promotion ? { promotion: promotion as ChessMove['promotion'] } : {}) } };
    }
    case 'resign': case 'offer-draw': case 'accept-draw': return { type: value.type };
    case 'claim-draw': return value.claim === 'threefold' || value.claim === 'fifty' ? { type: 'claim-draw', claim: value.claim as DrawClaim } : null;
    default: return null;
  }
}
