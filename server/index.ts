import { createServer } from 'node:http';
import { loadEnvFile } from 'node:process';
import { createHash, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { createInitialPosition, getGameStatus, makeMove, squareToIndex } from '../src/chess/engine';
import { toFen } from '../src/chess/fen';
import type { Color, Position } from '../src/chess/types';
import { authorizeMove } from '../src/net/authority';
import { parseClientMessage } from '../src/net/protocol';
import type { ChallengeColorPreference, ClientMessage, FriendSummary, ServerMessage } from '../src/net/types';
import type { ChessExperienceLevel } from '../src/auth/experience';
import { isChessExperienceLevel, startingRatingForExperience } from '../src/auth/experience';
import type { EditablePlayerProfile, PlayerProfile } from '../src/auth/types';
import { NO_TIME_CONTROL, type TimeControlSettings } from '../src/chess/timeControls';

try { loadEnvFile('.env'); } catch { /* Local server configuration is optional during development. */ }

interface Player { clientId: string; username: string; color: Color; socket: WebSocket | null }
interface AccountRecord { username: string; salt: string; passwordHash: string; sessionHashes: string[]; sessionCreatedAt?: Record<string, number>; profile: PlayerProfile; friends?: string[]; incomingRequests?: string[]; outgoingRequests?: string[] }
interface Room {
  code: string;
  position: Position;
  players: Record<Color, Player | null>;
  ready: boolean;
  drawOfferBy: Color | null;
  ended: boolean;
  disconnectTimers: Partial<Record<Color, ReturnType<typeof setTimeout>>>;
  timeControl: TimeControlSettings;
  clocks: Record<Color, number>;
  clockActiveColor: Color | null;
  clockStartedAt: number | null;
  clockLastBroadcastAt: number;
  clockAnimationAcks: Set<Color>;
  clockResumeTimer: ReturnType<typeof setTimeout> | null;
}
interface SocketPlayer { roomCode: string; color: Color }
interface PendingFriendChallenge {
  challengeId: string;
  fromUsername: string;
  toUsername: string;
  fromSocket: WebSocket;
  fromClientId: string;
  timeControl: TimeControlSettings;
  colorPreference: ChallengeColorPreference;
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
}

const maxConnections = Number(process.env.MAX_WEBSOCKET_CONNECTIONS ?? 250);
if (!Number.isInteger(maxConnections) || maxConnections < 10 || maxConnections > 2_000) throw new Error('MAX_WEBSOCKET_CONNECTIONS deve ser um inteiro entre 10 e 2000.');
const httpServer = createServer();
const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: false });
const rooms = new Map<string, Room>();
const socketPlayers = new Map<WebSocket, SocketPlayer>();
const matchmakingQueue = new Map<WebSocket, { clientId: string; timeControl: TimeControlSettings }>();
const authenticatedUsers = new Map<WebSocket, string>();
const socketSessionHashes = new Map<WebSocket, string>();
const pendingFriendChallenges = new Map<string, PendingFriendChallenge>();
const accounts = new Map<string, AccountRecord>();
const sessionOwners = new Map<string, string>();
const accountFile = join(process.env.CHESSBOUND_DATA_DIR ?? join(process.cwd(), 'server', 'data'), 'players.json');
const supabaseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (Boolean(supabaseUrl) !== Boolean(supabaseServiceKey)) throw new Error('Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY juntos.');
const usesSupabase = Boolean(supabaseUrl && supabaseServiceKey);
let accountStorageReady = true;
let accountStorageCorrupt = false;
let accountWriteQueue = Promise.resolve();
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;

function restoreAccounts(saved: unknown): void {
  if (!Array.isArray(saved)) throw new Error('O armazenamento de contas não retornou uma lista válida.');
  for (const value of saved) {
    if (!value || typeof value !== 'object') continue;
    const account = value as AccountRecord;
    if (typeof account.username !== 'string' || typeof account.passwordHash !== 'string' || !account.profile?.username) continue;
    const key = account.username.toLowerCase();
    account.sessionHashes = Array.isArray(account.sessionHashes) ? account.sessionHashes.filter((hash) => /^[a-f0-9]{64}$/.test(hash)) : [];
    account.sessionCreatedAt = account.sessionCreatedAt && typeof account.sessionCreatedAt === 'object' ? account.sessionCreatedAt : {};
    account.friends = Array.isArray(account.friends) ? account.friends : [];
    account.incomingRequests = Array.isArray(account.incomingRequests) ? account.incomingRequests : [];
    account.outgoingRequests = Array.isArray(account.outgoingRequests) ? account.outgoingRequests : [];
    account.sessionHashes = account.sessionHashes.filter((tokenHash) => {
      const createdAt = account.sessionCreatedAt?.[tokenHash] ?? Date.now();
      account.sessionCreatedAt![tokenHash] = createdAt;
      if (Date.now() - createdAt > sessionLifetimeMs) return false;
      sessionOwners.set(tokenHash, key);
      return true;
    });
    accounts.set(key, account);
  }
}

async function updateUnplayedInitialRatings(): Promise<void> {
  const changed: AccountRecord[] = [];
  for (const account of accounts.values()) {
    const profile = account.profile;
    if (!isChessExperienceLevel(profile.experienceLevel)) continue;
    const stats = profile.stats;
    const recordedGames = (Array.isArray(profile.history) ? profile.history.length : 0)
      + (stats?.wins ?? 0) + (stats?.losses ?? 0) + (stats?.draws ?? 0);
    if (recordedGames > 0) continue;
    const expectedRating = startingRatingForExperience(profile.experienceLevel);
    if (stats.rating === expectedRating) continue;
    account.profile = { ...profile, stats: { ...stats, rating: expectedRating } };
    changed.push(account);
  }
  if (changed.length && !(await persistAccounts(changed))) {
    throw new Error('Não foi possível salvar a atualização de ratings iniciais.');
  }
  if (changed.length) console.info(`Updated starting ratings for ${changed.length} unplayed accounts`);
}

async function initializeAccountStore(): Promise<void> {
  if (usesSupabase) {
    const savedRecords: unknown[] = [];
    const pageSize = 100;
    for (let offset = 0; ; offset += pageSize) {
      const response = await fetch(`${supabaseUrl}/rest/v1/chessbound_accounts?select=username,record&order=username.asc&limit=${pageSize}&offset=${offset}`, {
        headers: { apikey: supabaseServiceKey!, Authorization: `Bearer ${supabaseServiceKey}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`Supabase indisponível (${response.status}); inicialização interrompida para proteger os dados.`);
      const rows = await response.json() as Array<{ record?: unknown }>;
      if (!Array.isArray(rows)) throw new Error('Supabase retornou um formato de contas inválido.');
      savedRecords.push(...rows.map((row) => row.record));
      if (rows.length < pageSize) break;
    }
    restoreAccounts(savedRecords);
    await updateUnplayedInitialRatings();
    console.info(`Account store ready: Supabase (${accounts.size} accounts loaded)`);
    return;
  }
  if (!existsSync(accountFile)) {
    console.warn('Account store uses a local file. Configure Supabase for durable hosted accounts.');
    return;
  }
  try {
    restoreAccounts(JSON.parse(readFileSync(accountFile, 'utf8')));
  } catch (error) {
    accountStorageReady = false;
    accountStorageCorrupt = true;
    console.error('Account file is unreadable; account changes are disabled to avoid overwriting existing data.', error);
    return;
  }
  await updateUnplayedInitialRatings();
  console.info(`Account store ready: local file (${accounts.size} accounts loaded)`);
}

function persistAccounts(changedAccounts?: readonly AccountRecord[]): Promise<boolean> {
  if (accountStorageCorrupt) return Promise.resolve(false);
  const snapshot = (usesSupabase ? changedAccounts ?? [...accounts.values()] : [...accounts.values()]).map((account) => structuredClone(account));
  const save = accountWriteQueue.then(async () => {
    try {
      if (usesSupabase) {
        if (!snapshot.length) return true;
        const response = await fetch(`${supabaseUrl}/rest/v1/chessbound_accounts?on_conflict=username`, {
          method: 'POST',
          headers: {
            apikey: supabaseServiceKey!, Authorization: `Bearer ${supabaseServiceKey}`,
            'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(snapshot.map((record) => ({ username: record.username.toLowerCase(), record }))),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`Supabase rejected a save (${response.status})`);
      } else {
        mkdirSync(dirname(accountFile), { recursive: true });
        const temporaryFile = `${accountFile}.${randomBytes(6).toString('hex')}.tmp`;
        try {
          writeFileSync(temporaryFile, JSON.stringify(snapshot, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
          renameSync(temporaryFile, accountFile);
        } catch (error) {
          try { unlinkSync(temporaryFile); } catch { /* The temporary file may not have been created. */ }
          throw error;
        }
      }
      accountStorageReady = true;
      return true;
    } catch (error) {
      accountStorageReady = false;
      console.error('Account data could not be saved. Check storage configuration and provider availability.', error);
      return false;
    }
  });
  accountWriteQueue = save.then(() => undefined);
  return save;
}

const HASH_BYTES = 64;
const hashPassword = (password: string, salt: string): Buffer => scryptSync(password, salt, HASH_BYTES);
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');
const accountForSocket = (socket: WebSocket): AccountRecord | undefined => {
  const username = authenticatedUsers.get(socket);
  return username ? accounts.get(username) : undefined;
};
const profileForPlayer = (player: Player | null): PlayerProfile | null => player ? accounts.get(player.username)?.profile ?? null : null;
function publicProfileForPlayer(player: Player | null, viewerUsername?: string): PlayerProfile | null {
  const profile = profileForPlayer(player);
  if (!profile) return null;
  const owner = player ? accounts.get(player.username) : undefined;
  const visibleToFriend = Boolean(viewerUsername && owner?.friends?.includes(viewerUsername));
  const shared = profile.sharePublicProfile === true || visibleToFriend;
  return {
    username: '',
    displayName: shared ? profile.displayName : 'Enxadrista',
    bio: '',
    avatar: shared ? profile.avatar : 'preset:knight',
    sharePublicProfile: false,
    stats: { wins: 0, losses: 0, draws: 0, rating: 1200 },
    history: [],
  };
}
function profilesForRoom(room: Room, viewer?: Color): Record<Color, PlayerProfile | null> {
  const viewerUsername = viewer ? room.players[viewer]?.username : undefined;
  return {
    w: viewer === 'w' ? profileForPlayer(room.players.w) : publicProfileForPlayer(room.players.w, viewerUsername),
    b: viewer === 'b' ? profileForPlayer(room.players.b) : publicProfileForPlayer(room.players.b, viewerUsername),
  };
}

const isOnline = (username: string): boolean => [...authenticatedUsers.values()].includes(username);
function friendSummary(username: string, visibleToFriend = false): FriendSummary | null {
  const account = accounts.get(username);
  if (!account) return null;
  const shared = account.profile.sharePublicProfile === true || visibleToFriend;
  return {
    username: account.username,
    displayName: shared ? account.profile.displayName : 'Enxadrista',
    avatar: shared ? account.profile.avatar : 'preset:knight',
    online: isOnline(username),
  };
}
function sendToAccount(username: string, message: ServerMessage): void {
  for (const [socket, owner] of authenticatedUsers) if (owner === username) send(socket, message);
}
function accountIsBusy(username: string): boolean {
  for (const [socket, owner] of authenticatedUsers) {
    if (owner === username && (socketPlayers.has(socket) || matchmakingQueue.has(socket))) return true;
  }
  return false;
}
function availableSocketForAccount(username: string, preferred?: WebSocket): WebSocket | null {
  if (accountIsBusy(username)) return null;
  if (preferred && authenticatedUsers.get(preferred) === username && preferred.readyState === WebSocket.OPEN) return preferred;
  for (const [socket, owner] of authenticatedUsers) {
    if (owner === username && socket.readyState === WebSocket.OPEN) return socket;
  }
  return null;
}
function notifyFriendChallenge(challenge: PendingFriendChallenge, status: Extract<ServerMessage, { type: 'friend-challenge-status' }>['status']): void {
  const fromFriend = friendSummary(challenge.toUsername, true) ?? { username: challenge.toUsername, displayName: 'Enxadrista', avatar: 'preset:knight', online: isOnline(challenge.toUsername) };
  const toFriend = friendSummary(challenge.fromUsername, true) ?? { username: challenge.fromUsername, displayName: 'Enxadrista', avatar: 'preset:knight', online: isOnline(challenge.fromUsername) };
  const base = { type: 'friend-challenge-status' as const, challengeId: challenge.challengeId, status, expiresAt: challenge.expiresAt };
  sendToAccount(challenge.fromUsername, { ...base, friend: fromFriend });
  sendToAccount(challenge.toUsername, { ...base, friend: toFriend });
}
function finishFriendChallenge(challengeId: string, status: Extract<ServerMessage, { type: 'friend-challenge-status' }>['status']): void {
  const challenge = pendingFriendChallenges.get(challengeId);
  if (!challenge) return;
  pendingFriendChallenges.delete(challengeId);
  clearTimeout(challenge.timer);
  notifyFriendChallenge(challenge, status);
}
function cancelFriendChallengesForAccount(username: string, status: 'cancelled' | 'unavailable' = 'cancelled'): void {
  for (const challenge of [...pendingFriendChallenges.values()]) {
    if (challenge.fromUsername === username || challenge.toUsername === username) finishFriendChallenge(challenge.challengeId, status);
  }
}
function cancelFriendChallengesBetween(first: string, second: string): void {
  for (const challenge of [...pendingFriendChallenges.values()]) {
    if ((challenge.fromUsername === first && challenge.toUsername === second) || (challenge.fromUsername === second && challenge.toUsername === first)) {
      finishFriendChallenge(challenge.challengeId, 'cancelled');
    }
  }
}
function challengeFriend(socket: WebSocket, message: Extract<ClientMessage, { type: 'friend-challenge' }>): void {
  const fromUsername = authenticatedUsers.get(socket);
  const fromAccount = accountForSocket(socket);
  const toUsername = message.username.toLowerCase();
  const toAccount = accounts.get(toUsername);
  if (!fromUsername || !fromAccount) { send(socket, { type: 'friend-notice', message: 'Entre na sua conta para desafiar um amigo.' }); return; }
  if (!toAccount || toUsername === fromUsername || !(fromAccount.friends ?? []).includes(toUsername) || !(toAccount.friends ?? []).includes(fromUsername)) {
    send(socket, { type: 'friend-notice', message: 'Desafios diretos estão disponíveis apenas entre amigos.' }); return;
  }
  if (availableSocketForAccount(fromUsername, socket) !== socket) {
    send(socket, { type: 'friend-notice', message: 'Saia da partida ou da fila atual antes de enviar outro desafio.' }); return;
  }
  if (!isOnline(toUsername)) { send(socket, { type: 'friend-notice', message: 'Esse amigo está offline agora.' }); return; }
  if (!availableSocketForAccount(toUsername)) { send(socket, { type: 'friend-notice', message: 'Esse amigo já está em uma partida ou procurando adversário.' }); return; }
  if ([...pendingFriendChallenges.values()].some((challenge) => challenge.fromUsername === fromUsername && challenge.toUsername === toUsername)) {
    send(socket, { type: 'friend-notice', message: 'Você já enviou um desafio para esse amigo.' }); return;
  }
  if (pendingFriendChallenges.size >= 1_000) { send(socket, { type: 'friend-notice', message: 'Há muitos desafios pendentes. Tente novamente em instantes.' }); return; }

  const challengeId = randomBytes(18).toString('base64url');
  const expiresAt = Date.now() + 60_000;
  const challenge = {
    challengeId, fromUsername, toUsername, fromSocket: socket, fromClientId: message.clientId,
    timeControl: message.timeControl, colorPreference: message.colorPreference, expiresAt,
    timer: setTimeout(() => finishFriendChallenge(challengeId, 'expired'), 60_000),
  } satisfies PendingFriendChallenge;
  challenge.timer.unref();
  pendingFriendChallenges.set(challengeId, challenge);
  const challenger = friendSummary(fromUsername, true);
  if (!challenger) { finishFriendChallenge(challengeId, 'unavailable'); return; }
  sendToAccount(toUsername, { type: 'friend-challenge', invite: { challengeId, challenger, timeControl: challenge.timeControl, colorPreference: challenge.colorPreference, expiresAt } });
  send(socket, { type: 'friend-challenge-status', challengeId, status: 'sent', friend: friendSummary(toUsername, true) ?? { username: toUsername, displayName: 'Enxadrista', avatar: 'preset:knight', online: true }, expiresAt });
}
function respondToFriendChallenge(socket: WebSocket, message: Extract<ClientMessage, { type: 'friend-challenge-response' }>): void {
  const challenge = pendingFriendChallenges.get(message.challengeId);
  const username = authenticatedUsers.get(socket);
  if (!challenge || !username || challenge.toUsername !== username) { send(socket, { type: 'friend-notice', message: 'Esse desafio não está mais disponível.' }); return; }
  if (Date.now() >= challenge.expiresAt) { finishFriendChallenge(challenge.challengeId, 'expired'); return; }
  if (!message.accept) { finishFriendChallenge(challenge.challengeId, 'declined'); return; }
  const fromSocket = availableSocketForAccount(challenge.fromUsername, challenge.fromSocket);
  const toSocket = availableSocketForAccount(challenge.toUsername, socket);
  if (!fromSocket || !toSocket || !(accounts.get(challenge.fromUsername)?.friends ?? []).includes(challenge.toUsername)) {
    finishFriendChallenge(challenge.challengeId, 'unavailable');
    send(socket, { type: 'friend-notice', message: 'Um dos jogadores não está mais disponível para a partida.' });
    return;
  }

  pendingFriendChallenges.delete(challenge.challengeId);
  clearTimeout(challenge.timer);
  let inviterColor: Color = challenge.colorPreference === 'white' ? 'w' : challenge.colorPreference === 'black' ? 'b' : randomInt(0, 2) === 0 ? 'w' : 'b';
  const whiteSocket = inviterColor === 'w' ? fromSocket : toSocket;
  const whiteClientId = inviterColor === 'w' ? challenge.fromClientId : message.clientId;
  const blackSocket = inviterColor === 'w' ? toSocket : fromSocket;
  const blackClientId = inviterColor === 'w' ? message.clientId : challenge.fromClientId;
  const room = createRoom(whiteSocket, whiteClientId, challenge.timeControl, blackSocket, blackClientId);
  notifyFriendChallenge(challenge, room ? 'accepted' : 'unavailable');
}
function cancelFriendChallenge(socket: WebSocket, challengeId: string): void {
  const challenge = pendingFriendChallenges.get(challengeId);
  if (!challenge || authenticatedUsers.get(socket) !== challenge.fromUsername) { send(socket, { type: 'friend-notice', message: 'Esse desafio não pode mais ser cancelado.' }); return; }
  finishFriendChallenge(challengeId, 'cancelled');
}
function friendsData(username: string): Extract<ServerMessage, { type: 'friends-data' }> {
  const account = accounts.get(username)!;
  const summaries = (values: string[] | undefined, visibleToFriend = false) => (values ?? []).map((friend) => friendSummary(friend, visibleToFriend)).filter((value): value is FriendSummary => value !== null);
  return {
    type: 'friends-data',
    friends: summaries(account.friends, true).sort((first, second) => Number(second.online) - Number(first.online) || first.displayName.localeCompare(second.displayName)),
    incomingRequests: summaries(account.incomingRequests),
    outgoingRequests: summaries(account.outgoingRequests),
  };
}
function sendFriendsData(socket: WebSocket): void {
  const username = authenticatedUsers.get(socket);
  if (username && accounts.has(username)) send(socket, friendsData(username));
}
function refreshFriendNetwork(username: string): void {
  const account = accounts.get(username);
  if (!account) return;
  const recipients = new Set([username, ...(account.friends ?? []), ...(account.incomingRequests ?? []), ...(account.outgoingRequests ?? [])]);
  for (const recipient of recipients) if (accounts.has(recipient)) sendToAccount(recipient, friendsData(recipient));
}

function validProfileFields(profile: EditablePlayerProfile): boolean {
  const avatarOkay = /^preset:(knight|queen|king|rook|bishop|pawn)$/.test(profile.avatar)
    || /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(profile.avatar);
  return typeof profile.displayName === 'string' && profile.displayName.trim().length >= 2 && profile.displayName.trim().length <= 28
    && typeof profile.bio === 'string' && profile.bio.trim().length <= 160
    && typeof profile.avatar === 'string' && profile.avatar.length <= 220_000 && avatarOkay
    && typeof profile.sharePublicProfile === 'boolean';
}

async function issueSession(socket: WebSocket, account: AccountRecord): Promise<boolean> {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  const oldHashes = [...account.sessionHashes];
  const oldCreatedAt = { ...account.sessionCreatedAt };
  const now = Date.now();
  account.sessionHashes = [...account.sessionHashes.filter((hash) => now - (account.sessionCreatedAt?.[hash] ?? 0) <= sessionLifetimeMs && hash !== tokenHash), tokenHash].slice(-8);
  account.sessionCreatedAt = Object.fromEntries(account.sessionHashes.map((hash) => [hash, hash === tokenHash ? now : account.sessionCreatedAt?.[hash] ?? now]));
  if (!(await persistAccounts([account]))) {
    account.sessionHashes = oldHashes;
    account.sessionCreatedAt = oldCreatedAt;
    send(socket, { type: 'auth-error', message: 'Não foi possível salvar sua sessão. Tente novamente.' });
    return false;
  }
  oldHashes.filter((hash) => !account.sessionHashes.includes(hash)).forEach((hash) => sessionOwners.delete(hash));
  sessionOwners.set(tokenHash, account.username.toLowerCase());
  socketSessionHashes.set(socket, tokenHash);
  authenticatedUsers.set(socket, account.username.toLowerCase());
  send(socket, { type: 'auth-ok', token, profile: account.profile });
  sendFriendsData(socket);
  refreshFriendNetwork(account.username.toLowerCase());
  return true;
}

function updateRoomProfiles(username: string): void {
  const account = accounts.get(username);
  if (!account) return;
  for (const room of rooms.values()) {
    for (const color of ['w', 'b'] as const) {
      const player = room.players[color];
      if (player?.username === username) {
        const opponent = room.players[color === 'w' ? 'b' : 'w'];
        send(opponent?.socket ?? null, { type: 'opponent-profile', color, profile: publicProfileForPlayer(player, opponent?.username)! });
      }
    }
  }
}

function recordMatch(room: Room, reason: string, winner: Color | null): void {
  const changedAccounts: AccountRecord[] = [];
  for (const color of ['w', 'b'] as const) {
    const player = room.players[color];
    const opponent = room.players[color === 'w' ? 'b' : 'w'];
    if (!player) continue;
    const account = accounts.get(player.username);
    if (!account) continue;
    changedAccounts.push(account);
    const result = winner === null ? 'draw' : winner === color ? 'win' : 'loss';
    const before = account.profile.stats.rating;
    const opponentRating = accounts.get(opponent?.username ?? '')?.profile.stats.rating ?? 1200;
    const actual = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
    const expected = 1 / (1 + 10 ** ((opponentRating - before) / 400));
    const after = Math.max(100, Math.round(before + 32 * (actual - expected)));
    account.profile.stats.rating = after;
    if (result === 'win') account.profile.stats.wins += 1;
    else if (result === 'loss') account.profile.stats.losses += 1;
    else account.profile.stats.draws += 1;
    account.profile.history.unshift({
      id: randomBytes(8).toString('hex'), date: new Date().toISOString(), result,
      opponent: accounts.get(opponent?.username ?? '')?.profile.displayName ?? opponent?.username ?? 'Adversário',
      ratingBefore: before, ratingAfter: after, reason,
    });
    account.profile.history = account.profile.history.slice(0, 100);
  }
  void persistAccounts(changedAccounts);
}

function consumeRateLimit(buckets: Map<WebSocket, { startedAt: number; count: number }>, socket: WebSocket, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = buckets.get(socket);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    buckets.set(socket, { startedAt: now, count: 1 });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

const authenticationAttempts = new Map<WebSocket, { startedAt: number; count: number }>();

async function handleAuthentication(socket: WebSocket, message: Extract<ClientMessage, { type: 'register' | 'login' | 'resume-auth' }>): Promise<void> {
  if (!accountStorageReady) { send(socket, { type: 'auth-error', message: 'O armazenamento de contas está indisponível. Tente novamente mais tarde.' }); return; }
  if (!consumeRateLimit(authenticationAttempts, socket, 5, 10 * 60 * 1000)) {
    send(socket, { type: 'auth-error', message: 'Muitas tentativas nesta conexão. Reconecte e tente novamente mais tarde.' });
    return;
  }
  if (message.type === 'register') {
    const accountInput = message.account;
    const username = accountInput.username.trim();
    const key = username.toLowerCase();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) { send(socket, { type: 'auth-error', message: 'O nome de usuário deve ter 3–20 letras, números ou _.' }); return; }
    if (accountInput.password.length < 8 || accountInput.password.length > 128) { send(socket, { type: 'auth-error', message: 'A senha deve ter entre 8 e 128 caracteres.' }); return; }
    if (!validProfileFields(accountInput)) { send(socket, { type: 'auth-error', message: 'Confira o apelido, a bio e a imagem de avatar.' }); return; }
    if (accounts.has(key)) { send(socket, { type: 'auth-error', message: 'Esse nome de usuário já está em uso.' }); return; }
    const salt = randomBytes(16).toString('hex');
    const profile: PlayerProfile = {
      username, displayName: accountInput.displayName.trim(), bio: accountInput.bio.trim(), avatar: accountInput.avatar,
      experienceLevel: accountInput.experienceLevel,
      sharePublicProfile: accountInput.sharePublicProfile,
      stats: { wins: 0, losses: 0, draws: 0, rating: startingRatingForExperience(accountInput.experienceLevel) }, history: [],
    };
    const account: AccountRecord = { username, salt, passwordHash: hashPassword(accountInput.password, salt).toString('hex'), sessionHashes: [], profile, friends: [], incomingRequests: [], outgoingRequests: [] };
    accounts.set(key, account);
    if (!(await issueSession(socket, account))) accounts.delete(key);
    return;
  }
  if (message.type === 'login') {
    const account = accounts.get(message.username.trim().toLowerCase());
    if (!account || message.password.length > 128) { send(socket, { type: 'auth-error', message: 'Usuário ou senha incorretos.' }); return; }
    const supplied = hashPassword(message.password, account.salt);
    const saved = Buffer.from(account.passwordHash, 'hex');
    if (supplied.length !== saved.length || !timingSafeEqual(supplied, saved)) { send(socket, { type: 'auth-error', message: 'Usuário ou senha incorretos.' }); return; }
    await issueSession(socket, account);
    return;
  }
  const tokenHash = hashToken(message.token);
  const key = sessionOwners.get(tokenHash);
  const account = key ? accounts.get(key) : undefined;
  if (!account || !account.sessionHashes.includes(tokenHash)) { send(socket, { type: 'auth-error', message: 'A sessão expirou. Entre novamente.', clearToken: true }); return; }
  const createdAt = account.sessionCreatedAt?.[tokenHash] ?? 0;
  if (Date.now() - createdAt > sessionLifetimeMs) {
    account.sessionHashes = account.sessionHashes.filter((hash) => hash !== tokenHash);
    delete account.sessionCreatedAt?.[tokenHash];
    sessionOwners.delete(tokenHash);
    void persistAccounts([account]);
    send(socket, { type: 'auth-error', message: 'A sessão expirou. Entre novamente.', clearToken: true });
    return;
  }
  account.sessionCreatedAt![tokenHash] = Date.now();
  if (!(await persistAccounts([account]))) { send(socket, { type: 'auth-error', message: 'Não foi possível validar sua sessão. Tente novamente.', clearToken: true }); return; }
  authenticatedUsers.set(socket, key as string);
  socketSessionHashes.set(socket, tokenHash);
  send(socket, { type: 'auth-ok', token: message.token, profile: account.profile });
  sendFriendsData(socket);
  refreshFriendNetwork(key as string);
}

async function updateProfile(socket: WebSocket, fields: EditablePlayerProfile): Promise<void> {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'auth-error', message: 'Entre na sua conta antes de editar o perfil.' }); return; }
  if (!validProfileFields(fields)) { send(socket, { type: 'auth-error', message: 'Confira o apelido, a bio e a imagem de avatar.' }); return; }
  const previous = account.profile;
  account.profile = { ...previous, displayName: fields.displayName.trim(), bio: fields.bio.trim(), avatar: fields.avatar, sharePublicProfile: fields.sharePublicProfile };
  if (!(await persistAccounts([account]))) { account.profile = previous; send(socket, { type: 'error', message: 'Não foi possível salvar seu perfil. Tente novamente.' }); return; }
  updateRoomProfiles(account.username.toLowerCase());
  send(socket, { type: 'profile-saved', profile: account.profile });
  refreshFriendNetwork(account.username.toLowerCase());
}

async function setExperienceAssessment(socket: WebSocket, level: ChessExperienceLevel): Promise<void> {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'auth-error', message: 'Entre na sua conta para ajustar seu rating inicial.' }); return; }
  if (account.profile.experienceLevel) { send(socket, { type: 'profile-saved', profile: account.profile }); return; }
  if (!isChessExperienceLevel(level)) { send(socket, { type: 'error', message: 'Escolha uma opção de experiência válida.' }); return; }
  const stats = account.profile.stats;
  const alreadyPlayed = account.profile.history.length > 0 || stats.wins + stats.losses + stats.draws > 0;
  if (alreadyPlayed) { send(socket, { type: 'error', message: 'Seu rating atual foi preservado porque seu histórico já contém partidas.' }); return; }

  const previous = account.profile;
  account.profile = {
    ...previous,
    experienceLevel: level,
    stats: { ...previous.stats, rating: startingRatingForExperience(level) },
  };
  if (!(await persistAccounts([account]))) {
    account.profile = previous;
    send(socket, { type: 'error', message: 'Não foi possível salvar seu nível agora. Tente novamente.' });
    return;
  }
  send(socket, { type: 'profile-saved', profile: account.profile });
}

async function requestFriend(socket: WebSocket, requestedUsername: string): Promise<void> {
  const senderKey = authenticatedUsers.get(socket);
  const targetKey = requestedUsername.trim().toLowerCase();
  const sender = senderKey ? accounts.get(senderKey) : undefined;
  const target = accounts.get(targetKey);
  if (!senderKey || !sender) { send(socket, { type: 'friend-notice', message: 'Entre na sua conta para adicionar amigos.' }); return; }
  if (!target || targetKey === senderKey) { send(socket, { type: 'friend-notice', message: 'Confira o nome de usuário informado.' }); return; }
  if ((sender.friends ?? []).includes(targetKey)) { send(socket, { type: 'friend-notice', message: 'Esse jogador já está na sua lista de amigos.' }); return; }
  if ((sender.outgoingRequests ?? []).includes(targetKey)) { send(socket, { type: 'friend-notice', message: 'O pedido já foi enviado.' }); return; }
  if ((target.incomingRequests ?? []).length >= 200) { send(socket, { type: 'friend-notice', message: 'Esse jogador está com muitos pedidos pendentes.' }); return; }
  const previousOutgoing = sender.outgoingRequests;
  const previousIncoming = target.incomingRequests;
  sender.outgoingRequests = [...(previousOutgoing ?? []), targetKey];
  target.incomingRequests = [...(previousIncoming ?? []), senderKey];
  if (!(await persistAccounts([sender, target]))) { sender.outgoingRequests = previousOutgoing; target.incomingRequests = previousIncoming; send(socket, { type: 'friend-notice', message: 'Não foi possível salvar o pedido. Tente novamente.' }); return; }
  refreshFriendNetwork(senderKey);
  refreshFriendNetwork(targetKey);
  sendToAccount(targetKey, { type: 'friend-notice', message: 'Você recebeu um pedido de amizade.' });
}

async function respondFriend(socket: WebSocket, requestedUsername: string, accept: boolean): Promise<void> {
  const recipientKey = authenticatedUsers.get(socket);
  const senderKey = requestedUsername.trim().toLowerCase();
  const recipient = recipientKey ? accounts.get(recipientKey) : undefined;
  const sender = accounts.get(senderKey);
  if (!recipientKey || !recipient || !sender || !(recipient.incomingRequests ?? []).includes(senderKey)) {
    send(socket, { type: 'friend-notice', message: 'Esse pedido não está mais disponível.' });
    return;
  }
  const beforeRecipient = { incomingRequests: recipient.incomingRequests, friends: recipient.friends };
  const beforeSender = { outgoingRequests: sender.outgoingRequests, friends: sender.friends };
  recipient.incomingRequests = (recipient.incomingRequests ?? []).filter((username) => username !== senderKey);
  sender.outgoingRequests = (sender.outgoingRequests ?? []).filter((username) => username !== recipientKey);
  if (accept) {
    recipient.friends = [...new Set([...(recipient.friends ?? []), senderKey])];
    sender.friends = [...new Set([...(sender.friends ?? []), recipientKey])];
  }
  if (!(await persistAccounts([recipient, sender]))) {
    recipient.incomingRequests = beforeRecipient.incomingRequests; recipient.friends = beforeRecipient.friends;
    sender.outgoingRequests = beforeSender.outgoingRequests; sender.friends = beforeSender.friends;
    send(socket, { type: 'friend-notice', message: 'Não foi possível salvar a resposta. Tente novamente.' }); return;
  }
  refreshFriendNetwork(recipientKey);
  refreshFriendNetwork(senderKey);
  sendToAccount(senderKey, { type: 'friend-notice', message: accept ? 'Seu pedido de amizade foi aceito.' : 'Seu pedido de amizade foi recusado.' });
}

async function removeFriend(socket: WebSocket, requestedUsername: string): Promise<void> {
  const username = authenticatedUsers.get(socket);
  const key = requestedUsername.trim().toLowerCase();
  const account = username ? accounts.get(username) : undefined;
  const other = accounts.get(key);
  if (!username || !account || !other || !(account.friends ?? []).includes(key)) {
    send(socket, { type: 'friend-notice', message: 'Esse jogador não está na sua lista.' });
    return;
  }
  const previousAccountFriends = account.friends;
  const previousOtherFriends = other.friends;
  account.friends = (previousAccountFriends ?? []).filter((friend) => friend !== key);
  other.friends = (other.friends ?? []).filter((friend) => friend !== username);
  if (!(await persistAccounts([account, other]))) { account.friends = previousAccountFriends; other.friends = previousOtherFriends; send(socket, { type: 'friend-notice', message: 'Não foi possível remover o amigo. Tente novamente.' }); return; }
  cancelFriendChallengesBetween(username, key);
  refreshFriendNetwork(username);
  refreshFriendNetwork(key);
  send(socket, { type: 'friend-notice', message: 'Amigo removido da sua lista.' });
}

async function logout(socket: WebSocket): Promise<void> {
  const tokenHash = socketSessionHashes.get(socket);
  const key = authenticatedUsers.get(socket);
  const account = key ? accounts.get(key) : undefined;
  if (key) cancelFriendChallengesForAccount(key);
  if (tokenHash) {
    sessionOwners.delete(tokenHash);
    if (account) {
      account.sessionHashes = account.sessionHashes.filter((hash) => hash !== tokenHash);
      if (account.sessionCreatedAt) delete account.sessionCreatedAt[tokenHash];
    }
  }
  socketSessionHashes.delete(socket);
  authenticatedUsers.delete(socket);
  if (account) await persistAccounts([account]);
  send(socket, { type: 'logged-out' });
  if (key) refreshFriendNetwork(key);
}

function send(socket: WebSocket | null, message: ServerMessage): void {
  if (socket?.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 1_048_576) { socket.close(1013, 'Slow client'); return; }
  socket.send(JSON.stringify(message));
}

function broadcast(room: Room, message: (color: Color) => ServerMessage): void {
  (['w', 'b'] as const).forEach((color) => send(room.players[color]?.socket ?? null, message(color)));
}

function roomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function clearDisconnectTimer(room: Room, color: Color): void {
  const timer = room.disconnectTimers[color];
  if (timer) clearTimeout(timer);
  delete room.disconnectTimers[color];
}

function bindPlayer(room: Room, player: Player, socket: WebSocket): void {
  if (player.socket && player.socket !== socket) {
    socketPlayers.delete(player.socket);
    player.socket.close(4001, 'Session resumed in another tab');
  }
  player.socket = socket;
  socketPlayers.set(socket, { roomCode: room.code, color: player.color });
  clearDisconnectTimer(room, player.color);
}

function broadcastClockState(room: Room): void {
  if (!room.ready) return;
  broadcast(room, () => ({ type: 'clock-state', clocks: { ...room.clocks }, activeColor: room.clockActiveColor }));
}

function activateClock(room: Room, color: Color): void {
  if (room.ended || room.timeControl.initialMs === 0) return;
  const now = Date.now();
  if (room.clockResumeTimer) clearTimeout(room.clockResumeTimer);
  room.clockResumeTimer = null;
  room.clockAnimationAcks.clear();
  room.clockActiveColor = color;
  room.clockStartedAt = now;
  room.clockLastBroadcastAt = now;
  broadcastClockState(room);
}

function tickRoomClock(room: Room, now = Date.now(), forceBroadcast = false): boolean {
  const color = room.clockActiveColor;
  const startedAt = room.clockStartedAt;
  if (!color || startedAt === null || room.timeControl.initialMs === 0 || room.ended) return true;
  const remaining = Math.max(0, room.clocks[color] - Math.max(0, now - startedAt));
  if (remaining === 0) {
    room.clocks[color] = 0;
    room.clockActiveColor = null;
    room.clockStartedAt = null;
    broadcastClockState(room);
    finishGame(room, 'timeout', color === 'w' ? 'b' : 'w');
    return false;
  }
  if (forceBroadcast || now - room.clockLastBroadcastAt >= 500) {
    room.clocks[color] = remaining;
    room.clockStartedAt = now;
    room.clockLastBroadcastAt = now;
    broadcastClockState(room);
  }
  return true;
}

function acknowledgeTurnAnimation(room: Room, color: Color): void {
  if (room.ended || room.timeControl.initialMs === 0 || room.clockActiveColor !== null) return;
  room.clockAnimationAcks.add(color);
  if (room.clockAnimationAcks.has('w') && room.clockAnimationAcks.has('b')) activateClock(room, room.position.turn);
}

function isCapture(position: Position, move: import('../src/chess/types').ChessMove): boolean {
  if (position.board[squareToIndex(move.to)]) return true;
  const attacker = position.board[squareToIndex(move.from)];
  return attacker?.type === 'p' && position.enPassant === move.to && move.from[0] !== move.to[0];
}

function notifyReady(room: Room): void {
  room.ready = Boolean(room.players.w && room.players.b);
  if (!room.ready) return;
  broadcast(room, (color) => ({ type: 'room-ready', code: room.code, color, position: room.position, players: profilesForRoom(room, color), timeControl: room.timeControl }));
  activateClock(room, 'w');
}

function createRoom(whiteSocket: WebSocket, whiteClientId: string, timeControl: TimeControlSettings, blackSocket: WebSocket, blackClientId: string): Room | null {
  if (rooms.size >= 500) {
    send(whiteSocket, { type: 'error', message: 'O servidor atingiu o limite temporário de salas. Tente novamente em instantes.' });
    send(blackSocket, { type: 'error', message: 'O servidor atingiu o limite temporário de salas. Tente novamente em instantes.' });
    return null;
  }
  if (socketPlayers.has(whiteSocket) || socketPlayers.has(blackSocket)) {
    send(whiteSocket, { type: 'error', message: 'Saia da partida atual antes de criar outra sala.' });
    send(blackSocket, { type: 'error', message: 'Saia da partida atual antes de criar outra sala.' });
    return null;
  }
  const code = roomCode();
  const whiteAccount = accountForSocket(whiteSocket);
  const blackAccount = accountForSocket(blackSocket);
  const room: Room = {
    code, position: createInitialPosition(), players: { w: { clientId: whiteClientId, username: whiteAccount?.username.toLowerCase() ?? '', color: 'w', socket: whiteSocket }, b: null },
    ready: false, drawOfferBy: null, ended: false, disconnectTimers: {}, timeControl: { ...timeControl },
    clocks: { w: timeControl.initialMs, b: timeControl.initialMs }, clockActiveColor: null, clockStartedAt: null,
    clockLastBroadcastAt: 0, clockAnimationAcks: new Set(), clockResumeTimer: null,
  };
  socketPlayers.set(whiteSocket, { roomCode: code, color: 'w' });
  rooms.set(code, room);
  room.players.b = { clientId: blackClientId, username: blackAccount?.username.toLowerCase() ?? '', color: 'b', socket: blackSocket };
  socketPlayers.set(blackSocket, { roomCode: code, color: 'b' });
  notifyReady(room);
  return room;
}

function resumeRoom(socket: WebSocket, clientId: string, code: string): void {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'error', message: 'Entre na sua conta para retomar a sala.' }); return; }
  const normalizedCode = code.toUpperCase();
  const currentRoom = socketPlayers.get(socket);
  if (currentRoom && currentRoom.roomCode !== normalizedCode) { send(socket, { type: 'error', message: 'Saia da partida atual antes de retomar outra sala.' }); return; }
  const room = rooms.get(normalizedCode);
  if (!room) { send(socket, { type: 'error', message: 'A sala da sessão anterior não está mais disponível.' }); return; }
  const player = room.players.w?.clientId === clientId ? room.players.w : room.players.b?.clientId === clientId ? room.players.b : null;
  if (!player || player.username !== account.username.toLowerCase()) { send(socket, { type: 'error', message: 'Esta sessão não pertence a essa conta ou sala.' }); return; }
  const opponent = room.players[player.color === 'w' ? 'b' : 'w'];
  const wasDisconnected = !player.socket;
  bindPlayer(room, player, socket);
  send(socket, { type: 'snapshot', code: room.code, color: player.color, position: room.position, players: profilesForRoom(room, player.color), opponentConnected: Boolean(opponent?.socket), timeControl: room.timeControl });
  send(socket, { type: 'clock-state', clocks: { ...room.clocks }, activeColor: room.clockActiveColor });
  if (wasDisconnected) send(opponent?.socket ?? null, { type: 'opponent-reconnected', color: player.color });
}

function leaveRoom(socket: WebSocket): void {
  const entry = socketPlayers.get(socket);
  if (!entry) { send(socket, { type: 'room-left' }); return; }
  const room = rooms.get(entry.roomCode);
  socketPlayers.delete(socket);
  if (room) {
    const otherColor: Color = entry.color === 'w' ? 'b' : 'w';
    if (room.ready) finishGame(room, 'opponent-left', otherColor);
    clearDisconnectTimer(room, 'w'); clearDisconnectTimer(room, 'b');
    rooms.delete(room.code);
  }
  send(socket, { type: 'room-left' });
}

function finishGame(room: Room, reason: string, winner: Color | null): void {
  if (room.ended) return;
  room.ended = true;
  room.clockActiveColor = null;
  room.clockStartedAt = null;
  if (room.clockResumeTimer) clearTimeout(room.clockResumeTimer);
  room.clockResumeTimer = null;
  recordMatch(room, reason, winner);
  broadcastClockState(room);
  broadcast(room, (color) => ({ type: 'game-over', reason, winner, profiles: profilesForRoom(room, color) }));
  const cleanup = setTimeout(() => { clearDisconnectTimer(room, 'w'); clearDisconnectTimer(room, 'b'); rooms.delete(room.code); }, 10 * 60 * 1000);
  cleanup.unref();
}

function handleRoomMessage(socket: WebSocket, message: Exclude<ClientMessage, { type: 'register' | 'login' | 'resume-auth' | 'profile-update' | 'experience-assessment' | 'logout' | 'friend-challenge' | 'friend-challenge-response' | 'friend-challenge-cancel' | 'friends-list' | 'friend-request' | 'friend-response' | 'friend-remove' | 'matchmake' | 'resume' }>): void {
  const entry = socketPlayers.get(socket);
  if (!entry) { send(socket, { type: 'rejected', reason: 'Entre em uma sala antes de jogar.' }); return; }
  const room = rooms.get(entry.roomCode);
  if (!room || !room.ready) { send(socket, { type: 'rejected', reason: 'A sala ainda aguarda o segundo jogador.' }); return; }
  if (room.ended) { send(socket, { type: 'rejected', reason: 'A partida já terminou.' }); return; }
  const color = entry.color;
  switch (message.type) {
    case 'turn-animation-done': acknowledgeTurnAnimation(room, color); return;
    case 'move': {
      if (room.timeControl.initialMs > 0) {
        if (room.clockActiveColor !== color) { send(socket, { type: 'rejected', reason: 'Aguarde o relógio do seu turno.' }); return; }
        if (!tickRoomClock(room, Date.now(), true)) return;
      }
      const legal = authorizeMove(room.position, color, message.move);
      if (!legal) { send(socket, { type: 'rejected', reason: room.position.turn !== color ? 'Ainda não é seu turno.' : 'O servidor rejeitou esse lance ilegal.' }); return; }
      const capture = isCapture(room.position, legal);
      if (room.timeControl.initialMs > 0) {
        room.clocks[color] += room.timeControl.incrementMs;
        room.clockActiveColor = null;
        room.clockStartedAt = null;
        if (capture) {
          room.clockAnimationAcks.clear();
          if (room.clockResumeTimer) clearTimeout(room.clockResumeTimer);
          room.clockResumeTimer = setTimeout(() => activateClock(room, room.position.turn), 8_000);
          room.clockResumeTimer.unref();
        }
      }
      room.position = makeMove(room.position, legal);
      room.drawOfferBy = null;
      const fen = toFen(room.position);
      broadcast(room, () => ({ type: 'move', move: legal, color, position: room.position, fen }));
      const status = getGameStatus(room.position);
      if (status.result) finishGame(room, status.result, status.winner);
      else if (room.timeControl.initialMs > 0) {
        if (capture) broadcastClockState(room);
        else activateClock(room, room.position.turn);
      }
      return;
    }
    case 'resign': finishGame(room, 'resignation', color === 'w' ? 'b' : 'w'); return;
    case 'offer-draw':
      room.drawOfferBy = color;
      broadcast(room, () => ({ type: 'draw-offer', color }));
      return;
    case 'accept-draw':
      if (!room.drawOfferBy || room.drawOfferBy === color) { send(socket, { type: 'rejected', reason: 'Não há uma oferta de empate do adversário.' }); return; }
      finishGame(room, 'agreement', null);
      return;
    case 'claim-draw': {
      if (room.position.turn !== color) { send(socket, { type: 'rejected', reason: 'Só o jogador do turno pode reivindicar empate.' }); return; }
      const status = getGameStatus(room.position);
      const valid = message.claim === 'threefold' ? status.canClaimThreefold : status.canClaimFiftyMoves;
      if (!valid) { send(socket, { type: 'rejected', reason: 'A posição atual não permite essa reivindicação.' }); return; }
      finishGame(room, message.claim, null);
      return;
    }
    case 'leave-room': leaveRoom(socket); return;
    default: return;
  }
}

async function handleMessage(socket: WebSocket, raw: unknown): Promise<void> {
  if (!consumeRateLimit(messageAttempts, socket, 60, 10_000)) {
    send(socket, { type: 'error', message: 'Muitas mensagens nesta conexão. Aguarde alguns segundos.' });
    socket.close(1008, 'Rate limit exceeded');
    return;
  }
  let decoded: unknown;
  try { decoded = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)); }
  catch { send(socket, { type: 'error', message: 'Mensagem JSON inválida.' }); return; }
  const message = parseClientMessage(decoded);
  if (!message) { send(socket, { type: 'error', message: 'Mensagem ou parâmetros inválidos.' }); return; }
  if (message.type === 'register' || message.type === 'login' || message.type === 'resume-auth') { await handleAuthentication(socket, message); return; }
  if (message.type === 'profile-update') { await updateProfile(socket, message.profile); return; }
  if (message.type === 'experience-assessment') { await setExperienceAssessment(socket, message.experienceLevel); return; }
  if (message.type === 'logout') { if (socketPlayers.has(socket)) leaveRoom(socket); await logout(socket); return; }
  if (message.type === 'friends-list') { sendFriendsData(socket); return; }
  if (message.type === 'friend-request') { await requestFriend(socket, message.username); return; }
  if (message.type === 'friend-response') { await respondFriend(socket, message.username, message.accept); return; }
  if (message.type === 'friend-remove') { await removeFriend(socket, message.username); return; }
  if (message.type === 'friend-challenge') { challengeFriend(socket, message); return; }
  if (message.type === 'friend-challenge-response') { respondToFriendChallenge(socket, message); return; }
  if (message.type === 'friend-challenge-cancel') { cancelFriendChallenge(socket, message.challengeId); return; }
  matchmakingQueue.delete(socket);
  if (message.type === 'leave-room') { leaveRoom(socket); return; }
  if (!accountForSocket(socket) && (message.type === 'matchmake' || message.type === 'resume')) {
    send(socket, { type: 'error', message: 'Entre na sua conta antes de jogar online.' });
    return;
  }
  switch (message.type) {
    case 'resume': resumeRoom(socket, message.clientId, message.code); return;
    case 'matchmake': {
      const requestedTime = message.timeControl ?? NO_TIME_CONTROL;
      const waiting = [...matchmakingQueue.entries()].find(([candidate, queued]) => candidate !== socket && candidate.readyState === WebSocket.OPEN && queued.timeControl.initialMs === requestedTime.initialMs && queued.timeControl.incrementMs === requestedTime.incrementMs);
      if (!waiting) { matchmakingQueue.set(socket, { clientId: message.clientId, timeControl: requestedTime }); send(socket, { type: 'queued' }); return; }
      matchmakingQueue.delete(waiting[0]);
      createRoom(waiting[0], waiting[1].clientId, waiting[1].timeControl, socket, message.clientId);
      return;
    }
    default: handleRoomMessage(socket, message); return;
  }
}

const messageAttempts = new Map<WebSocket, { startedAt: number; count: number }>();
const socketMessageQueues = new Map<WebSocket, Promise<void>>();

function allowedWebSocketOrigin(request: import('node:http').IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return process.env.NODE_ENV !== 'production';
  let parsedOrigin: URL;
  try { parsedOrigin = new URL(origin); } catch { return false; }
  if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') return false;
  const configuredOrigins = (process.env.CHESSBOUND_ALLOWED_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  if (configuredOrigins.some((item) => { try { return new URL(item).origin === parsedOrigin.origin; } catch { return false; } })) return true;
  if (process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1'].includes(parsedOrigin.hostname)) return true;
  const forwardedHost = request.headers['x-forwarded-host'];
  const forwardedProtocol = request.headers['x-forwarded-proto'];
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost?.split(',')[0]?.trim()) || request.headers.host;
  const protocol = (Array.isArray(forwardedProtocol) ? forwardedProtocol[0] : forwardedProtocol?.split(',')[0]?.trim()) || 'http';
  if (!host || (process.env.NODE_ENV === 'production' && protocol !== 'https')) return false;
  return parsedOrigin.origin === `${protocol}://${host}`;
}

httpServer.on('upgrade', (request, socket, head) => {
  socket.on('error', () => { /* Rejected or disconnected upgrade sockets can reset during the handshake. */ });
  let pathname: string;
  try { pathname = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`).pathname; }
  catch { socket.destroy(); return; }
  if (pathname !== '/' && pathname !== '/ws') {
    socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return;
  }
  if (!allowedWebSocketOrigin(request)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    return;
  }
  if (webSocketServer.clients.size >= maxConnections) {
    socket.end('HTTP/1.1 503 Service Unavailable\r\nRetry-After: 30\r\nConnection: close\r\n\r\n');
    return;
  }
  webSocketServer.handleUpgrade(request, socket, head, (client) => webSocketServer.emit('connection', client, request));
});

webSocketServer.on('connection', (socket) => {
  socket.on('message', (raw) => {
    const previous = socketMessageQueues.get(socket) ?? Promise.resolve();
    const next = previous.then(() => handleMessage(socket, raw)).catch((error: unknown) => {
      console.error('WebSocket message handler failed.', error);
      send(socket, { type: 'error', message: 'Não foi possível processar a mensagem.' });
    });
    socketMessageQueues.set(socket, next);
    void next.then(() => { if (socketMessageQueues.get(socket) === next) socketMessageQueues.delete(socket); });
  });
  socket.on('close', () => {
    matchmakingQueue.delete(socket);
    authenticationAttempts.delete(socket);
    messageAttempts.delete(socket);
    socketMessageQueues.delete(socket);
    const accountUsername = authenticatedUsers.get(socket);
    const entry = socketPlayers.get(socket);
    socketPlayers.delete(socket);
    authenticatedUsers.delete(socket);
    socketSessionHashes.delete(socket);
    if (accountUsername) {
      for (const challenge of [...pendingFriendChallenges.values()]) {
        if (challenge.fromSocket === socket || (challenge.toUsername === accountUsername && !isOnline(accountUsername))) {
          finishFriendChallenge(challenge.challengeId, 'cancelled');
        }
      }
      refreshFriendNetwork(accountUsername);
    }
    if (!entry) return;
    const room = rooms.get(entry.roomCode);
    if (!room) return;
    const player = room.players[entry.color];
    if (!player || player.socket !== socket) return;
    player.socket = null;
    const otherColor: Color = entry.color === 'w' ? 'b' : 'w';
    const other = room.players[otherColor];
    send(other?.socket ?? null, { type: 'opponent-disconnected', color: entry.color });
    clearDisconnectTimer(room, entry.color);
    const timer = setTimeout(() => {
      if (!room.players[entry.color]?.socket && !room.ended) finishGame(room, 'disconnect', other?.socket ? otherColor : null);
    }, 120_000);
    timer.unref();
    room.disconnectTimers[entry.color] = timer;
  });
});

function jsonResponse(response: import('node:http').ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-XSS-Protection': '0',
    ...(process.env.NODE_ENV === 'production' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  });
  response.end(JSON.stringify(body));
}

const staticRoot = resolve(process.cwd(), 'dist');
const staticMimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

function serveFrontend(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse, pathname: string): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  let decodedPath: string;
  try { decodedPath = decodeURIComponent(pathname); }
  catch { jsonResponse(response, 400, { error: 'Caminho inválido.' }); return true; }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let filePath = resolve(staticRoot, relativePath);
  if (filePath !== staticRoot && !filePath.startsWith(staticRoot + sep)) {
    jsonResponse(response, 403, { error: 'Caminho inválido.' });
    return true;
  }
  if (existsSync(filePath) && statSync(filePath).isDirectory()) filePath = join(filePath, 'index.html');
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    if (extname(decodedPath)) { jsonResponse(response, 404, { error: 'Arquivo não encontrado.' }); return true; }
    filePath = join(staticRoot, 'index.html');
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    jsonResponse(response, 503, { error: 'A interface ainda não foi compilada.' });
    return true;
  }

  const fileStats = statSync(filePath);
  response.writeHead(200, {
    'Content-Type': staticMimeTypes[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': fileStats.size,
    'Cache-Control': extname(filePath).toLowerCase() === '.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'X-XSS-Protection': '0',
    ...(process.env.NODE_ENV === 'production' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {}),
  });
  if (request.method === 'HEAD') response.end();
  else createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
  return true;
}

async function handleHttpRequest(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse): Promise<void> {
  const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  if (requestUrl.pathname === '/api/health' && request.method === 'GET') {
    const ready = accountStorageReady && !accountStorageCorrupt;
    jsonResponse(response, ready ? 200 : 503, {
      ok: ready,
      service: 'plxchess3d',
      storage: { provider: usesSupabase ? 'supabase' : 'local-file', durable: usesSupabase, ready },
      activeConnections: webSocketServer.clients.size,
      uptimeSeconds: Math.floor(process.uptime()),
    });
    return;
  }
  if (!requestUrl.pathname.startsWith('/api/') && serveFrontend(request, response, requestUrl.pathname)) return;
  jsonResponse(response, 404, { error: 'Rota não encontrada.' });
}

httpServer.on('request', (request, response) => {
  void handleHttpRequest(request, response).catch((error: unknown) => {
    console.error('HTTP request handler failed.', error);
    if (!response.headersSent) jsonResponse(response, 500, { error: 'Erro interno do servidor.' });
    else response.destroy();
  });
});

const clockHeartbeat = setInterval(() => {
  const now = Date.now();
  rooms.forEach((room) => { if (room.timeControl.initialMs > 0) tickRoomClock(room, now); });
}, 200);
clockHeartbeat.unref();

const port = Number(process.env.PORT ?? process.env.WS_PORT ?? 8787);
try {
  await initializeAccountStore();
  if (process.env.REQUIRE_DURABLE_ACCOUNT_STORAGE === 'true' && !usesSupabase) throw new Error('REQUIRE_DURABLE_ACCOUNT_STORAGE exige SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  httpServer.listen(port, '0.0.0.0', () => console.info(`PLxchess3D server listening on :${port}`));
} catch (error) {
  console.error('Server startup aborted: account storage is not ready.', error);
  process.exitCode = 1;
}

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Received ${signal}; closing connections and flushing account storage.`);
  clearInterval(clockHeartbeat);
  webSocketServer.clients.forEach((socket) => socket.close(1001, 'server restart'));
  const forceClose = setTimeout(() => webSocketServer.clients.forEach((socket) => socket.terminate()), 5_000);
  httpServer.close(() => {
    clearTimeout(forceClose);
    void accountWriteQueue.then(() => process.exit(0));
  });
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
