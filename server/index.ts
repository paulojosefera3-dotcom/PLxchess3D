import { createServer } from 'node:http';
import { loadEnvFile } from 'node:process';
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { createInitialPosition, getGameStatus, makeMove, squareToIndex } from '../src/chess/engine';
import { toFen } from '../src/chess/fen';
import type { Color, Position } from '../src/chess/types';
import { authorizeMove } from '../src/net/authority';
import { parseClientMessage } from '../src/net/protocol';
import type { ClientMessage, FriendSummary, ServerMessage } from '../src/net/types';
import type { EditablePlayerProfile, PlayerProfile } from '../src/auth/types';
import { NO_TIME_CONTROL, type TimeControlSettings } from '../src/chess/timeControls';

try { loadEnvFile('.env'); } catch { /* Local server configuration is optional during development. */ }

interface Player { clientId: string; username: string; color: Color; socket: WebSocket | null }
interface AccountRecord { username: string; salt: string; passwordHash: string; sessionHashes: string[]; profile: PlayerProfile; friends?: string[]; incomingRequests?: string[]; outgoingRequests?: string[] }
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

const httpServer = createServer();
const webSocketServer = new WebSocketServer({ server: httpServer });
const rooms = new Map<string, Room>();
const socketPlayers = new Map<WebSocket, SocketPlayer>();
const matchmakingQueue = new Map<WebSocket, { clientId: string; timeControl: TimeControlSettings }>();
const authenticatedUsers = new Map<WebSocket, string>();
const socketSessionHashes = new Map<WebSocket, string>();
const accounts = new Map<string, AccountRecord>();
const sessionOwners = new Map<string, string>();
const accountFile = join(process.env.CHESSBOUND_DATA_DIR ?? join(process.cwd(), 'server', 'data'), 'players.json');

function persistAccounts(): void {
  mkdirSync(dirname(accountFile), { recursive: true });
  writeFileSync(accountFile, JSON.stringify([...accounts.values()], null, 2), 'utf8');
}

try {
  const saved = JSON.parse(readFileSync(accountFile, 'utf8')) as AccountRecord[];
  for (const account of saved) {
    if (account && typeof account.username === 'string' && typeof account.passwordHash === 'string' && account.profile?.username) {
      const key = account.username.toLowerCase();
      account.friends = Array.isArray(account.friends) ? account.friends : [];
      account.incomingRequests = Array.isArray(account.incomingRequests) ? account.incomingRequests : [];
      account.outgoingRequests = Array.isArray(account.outgoingRequests) ? account.outgoingRequests : [];
      accounts.set(key, account);
      (account.sessionHashes ?? []).forEach((tokenHash) => { if (tokenHash) sessionOwners.set(tokenHash, key); });
    }
  }
} catch { /* First run starts with an empty local account database. */ }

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

function issueSession(socket: WebSocket, account: AccountRecord): void {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashToken(token);
  account.sessionHashes = [...account.sessionHashes.filter((hash) => hash !== tokenHash), tokenHash].slice(-8);
  sessionOwners.set(tokenHash, account.username.toLowerCase());
  socketSessionHashes.set(socket, tokenHash);
  authenticatedUsers.set(socket, account.username.toLowerCase());
  persistAccounts();
  send(socket, { type: 'auth-ok', token, profile: account.profile });
  sendFriendsData(socket);
  refreshFriendNetwork(account.username.toLowerCase());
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
  for (const color of ['w', 'b'] as const) {
    const player = room.players[color];
    const opponent = room.players[color === 'w' ? 'b' : 'w'];
    if (!player) continue;
    const account = accounts.get(player.username);
    if (!account) continue;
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
  persistAccounts();
}

function handleAuthentication(socket: WebSocket, message: Extract<ClientMessage, { type: 'register' | 'login' | 'resume-auth' }>): void {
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
      sharePublicProfile: accountInput.sharePublicProfile,
      stats: { wins: 0, losses: 0, draws: 0, rating: 1200 }, history: [],
    };
    const account: AccountRecord = { username, salt, passwordHash: hashPassword(accountInput.password, salt).toString('hex'), sessionHashes: [], profile, friends: [], incomingRequests: [], outgoingRequests: [] };
    accounts.set(key, account);
    issueSession(socket, account);
    return;
  }
  if (message.type === 'login') {
    const account = accounts.get(message.username.trim().toLowerCase());
    if (!account || message.password.length > 128) { send(socket, { type: 'auth-error', message: 'Usuário ou senha incorretos.' }); return; }
    const supplied = hashPassword(message.password, account.salt);
    const saved = Buffer.from(account.passwordHash, 'hex');
    if (supplied.length !== saved.length || !timingSafeEqual(supplied, saved)) { send(socket, { type: 'auth-error', message: 'Usuário ou senha incorretos.' }); return; }
    issueSession(socket, account);
    return;
  }
  const tokenHash = hashToken(message.token);
  const key = sessionOwners.get(tokenHash);
  const account = key ? accounts.get(key) : undefined;
  if (!account) { send(socket, { type: 'auth-error', message: 'A sessão expirou. Entre novamente.', clearToken: true }); return; }
  authenticatedUsers.set(socket, key as string);
  socketSessionHashes.set(socket, tokenHash);
  send(socket, { type: 'auth-ok', token: message.token, profile: account.profile });
  sendFriendsData(socket);
  refreshFriendNetwork(key as string);
}

function updateProfile(socket: WebSocket, fields: EditablePlayerProfile): void {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'auth-error', message: 'Entre na sua conta antes de editar o perfil.' }); return; }
  if (!validProfileFields(fields)) { send(socket, { type: 'auth-error', message: 'Confira o apelido, a bio e a imagem de avatar.' }); return; }
  account.profile = { ...account.profile, displayName: fields.displayName.trim(), bio: fields.bio.trim(), avatar: fields.avatar, sharePublicProfile: fields.sharePublicProfile };
  persistAccounts();
  updateRoomProfiles(account.username.toLowerCase());
  send(socket, { type: 'profile-saved', profile: account.profile });
  refreshFriendNetwork(account.username.toLowerCase());
}

function requestFriend(socket: WebSocket, requestedUsername: string): void {
  const senderKey = authenticatedUsers.get(socket);
  const targetKey = requestedUsername.trim().toLowerCase();
  const sender = senderKey ? accounts.get(senderKey) : undefined;
  const target = accounts.get(targetKey);
  if (!senderKey || !sender) { send(socket, { type: 'friend-notice', message: 'Entre na sua conta para adicionar amigos.' }); return; }
  if (!target || targetKey === senderKey) { send(socket, { type: 'friend-notice', message: 'Confira o nome de usuário informado.' }); return; }
  if ((sender.friends ?? []).includes(targetKey)) { send(socket, { type: 'friend-notice', message: 'Esse jogador já está na sua lista de amigos.' }); return; }
  if ((sender.outgoingRequests ?? []).includes(targetKey)) { send(socket, { type: 'friend-notice', message: 'O pedido já foi enviado.' }); return; }
  if ((target.incomingRequests ?? []).length >= 200) { send(socket, { type: 'friend-notice', message: 'Esse jogador está com muitos pedidos pendentes.' }); return; }
  sender.outgoingRequests = [...(sender.outgoingRequests ?? []), targetKey];
  target.incomingRequests = [...(target.incomingRequests ?? []), senderKey];
  persistAccounts();
  refreshFriendNetwork(senderKey);
  refreshFriendNetwork(targetKey);
  sendToAccount(targetKey, { type: 'friend-notice', message: 'Você recebeu um pedido de amizade.' });
}

function respondFriend(socket: WebSocket, requestedUsername: string, accept: boolean): void {
  const recipientKey = authenticatedUsers.get(socket);
  const senderKey = requestedUsername.trim().toLowerCase();
  const recipient = recipientKey ? accounts.get(recipientKey) : undefined;
  const sender = accounts.get(senderKey);
  if (!recipientKey || !recipient || !sender || !(recipient.incomingRequests ?? []).includes(senderKey)) {
    send(socket, { type: 'friend-notice', message: 'Esse pedido não está mais disponível.' });
    return;
  }
  recipient.incomingRequests = (recipient.incomingRequests ?? []).filter((username) => username !== senderKey);
  sender.outgoingRequests = (sender.outgoingRequests ?? []).filter((username) => username !== recipientKey);
  if (accept) {
    recipient.friends = [...new Set([...(recipient.friends ?? []), senderKey])];
    sender.friends = [...new Set([...(sender.friends ?? []), recipientKey])];
  }
  persistAccounts();
  refreshFriendNetwork(recipientKey);
  refreshFriendNetwork(senderKey);
  sendToAccount(senderKey, { type: 'friend-notice', message: accept ? 'Seu pedido de amizade foi aceito.' : 'Seu pedido de amizade foi recusado.' });
}

function removeFriend(socket: WebSocket, requestedUsername: string): void {
  const username = authenticatedUsers.get(socket);
  const key = requestedUsername.trim().toLowerCase();
  const account = username ? accounts.get(username) : undefined;
  const other = accounts.get(key);
  if (!username || !account || !other || !(account.friends ?? []).includes(key)) {
    send(socket, { type: 'friend-notice', message: 'Esse jogador não está na sua lista.' });
    return;
  }
  account.friends = (account.friends ?? []).filter((friend) => friend !== key);
  other.friends = (other.friends ?? []).filter((friend) => friend !== username);
  persistAccounts();
  refreshFriendNetwork(username);
  refreshFriendNetwork(key);
  send(socket, { type: 'friend-notice', message: 'Amigo removido da sua lista.' });
}

function inviteFriend(socket: WebSocket, requestedUsername: string, code: string): void {
  const username = authenticatedUsers.get(socket);
  const key = requestedUsername.trim().toLowerCase();
  const account = username ? accounts.get(username) : undefined;
  const target = accounts.get(key);
  const entry = socketPlayers.get(socket);
  const room = entry ? rooms.get(entry.roomCode) : undefined;
  if (!username || !account || !(account.friends ?? []).includes(key)) { send(socket, { type: 'friend-notice', message: 'Adicione esse jogador como amigo antes do convite.' }); return; }
  if (!entry || !room || room.code !== code || room.ready || room.players[entry.color]?.socket !== socket) {
    send(socket, { type: 'friend-notice', message: 'Crie uma nova sala antes de convidar um amigo.' });
    return;
  }
  if (!target || !isOnline(key)) { send(socket, { type: 'friend-notice', message: 'Esse amigo está offline agora.' }); return; }
  const inviter = friendSummary(username, true);
  if (!inviter) return;
  sendToAccount(key, { type: 'friend-invite', invite: { ...inviter, code } });
  send(socket, { type: 'friend-notice', message: 'Convite enviado para ' + target.profile.displayName + '.' });
}

function logout(socket: WebSocket): void {
  const tokenHash = socketSessionHashes.get(socket);
  const key = authenticatedUsers.get(socket);
  if (tokenHash) {
    sessionOwners.delete(tokenHash);
    const account = key ? accounts.get(key) : undefined;
    if (account) account.sessionHashes = account.sessionHashes.filter((hash) => hash !== tokenHash);
  }
  socketSessionHashes.delete(socket);
  authenticatedUsers.delete(socket);
  if (key && accounts.has(key)) persistAccounts();
  send(socket, { type: 'logged-out' });
  if (key) refreshFriendNetwork(key);
}

function send(socket: WebSocket | null, message: ServerMessage): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function broadcast(room: Room, message: (color: Color) => ServerMessage): void {
  (['w', 'b'] as const).forEach((color) => send(room.players[color]?.socket ?? null, message(color)));
}

function roomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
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

function createRoom(whiteSocket: WebSocket, whiteClientId: string, timeControl: TimeControlSettings = NO_TIME_CONTROL, blackSocket?: WebSocket, blackClientId?: string): Room {
  const code = roomCode();
  const whiteAccount = accountForSocket(whiteSocket);
  const blackAccount = blackSocket ? accountForSocket(blackSocket) : undefined;
  const room: Room = {
    code, position: createInitialPosition(), players: { w: { clientId: whiteClientId, username: whiteAccount?.username.toLowerCase() ?? '', color: 'w', socket: whiteSocket }, b: null },
    ready: false, drawOfferBy: null, ended: false, disconnectTimers: {}, timeControl: { ...timeControl },
    clocks: { w: timeControl.initialMs, b: timeControl.initialMs }, clockActiveColor: null, clockStartedAt: null,
    clockLastBroadcastAt: 0, clockAnimationAcks: new Set(), clockResumeTimer: null,
  };
  socketPlayers.set(whiteSocket, { roomCode: code, color: 'w' });
  rooms.set(code, room);
  if (blackSocket && blackClientId) {
    room.players.b = { clientId: blackClientId, username: blackAccount?.username.toLowerCase() ?? '', color: 'b', socket: blackSocket };
    socketPlayers.set(blackSocket, { roomCode: code, color: 'b' });
    notifyReady(room);
  } else send(whiteSocket, { type: 'room-created', code, color: 'w', timeControl: room.timeControl });
  return room;
}

function joinRoom(socket: WebSocket, clientId: string, rawCode: string): void {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'error', message: 'Entre na sua conta para entrar em uma sala.' }); return; }
  const code = rawCode.toUpperCase();
  const room = rooms.get(code);
  if (!room) { send(socket, { type: 'error', message: 'Sala não encontrada ou já encerrada.' }); return; }
  const existing = room.players.w?.clientId === clientId ? room.players.w : room.players.b?.clientId === clientId ? room.players.b : null;
  if (existing) {
    if (existing.username !== account.username.toLowerCase()) { send(socket, { type: 'error', message: 'Entre com a conta que criou essa sessão.' }); return; }
    bindPlayer(room, existing, socket);
    send(socket, { type: 'snapshot', code, color: existing.color, position: room.position, players: profilesForRoom(room, existing.color), opponentConnected: Boolean(room.players[existing.color === 'w' ? 'b' : 'w']?.socket), timeControl: room.timeControl });
    send(socket, { type: 'clock-state', clocks: { ...room.clocks }, activeColor: room.clockActiveColor });
    const opponent = room.players[existing.color === 'w' ? 'b' : 'w'];
    send(opponent?.socket ?? null, { type: 'opponent-reconnected', color: existing.color });
    return;
  }
  if (room.ready || room.players.b) { send(socket, { type: 'error', message: 'Esta sala já está completa.' }); return; }
  room.players.b = { clientId, username: account.username.toLowerCase(), color: 'b', socket };
  socketPlayers.set(socket, { roomCode: code, color: 'b' });
  notifyReady(room);
}

function resumeRoom(socket: WebSocket, clientId: string, code: string): void {
  const account = accountForSocket(socket);
  if (!account) { send(socket, { type: 'error', message: 'Entre na sua conta para retomar a sala.' }); return; }
  const room = rooms.get(code.toUpperCase());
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
}

function handleRoomMessage(socket: WebSocket, message: Exclude<ClientMessage, { type: 'register' | 'login' | 'resume-auth' | 'profile-update' | 'logout' | 'create-room' | 'join-room' | 'matchmake' | 'resume' }>): void {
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

function handleMessage(socket: WebSocket, raw: unknown): void {
  let decoded: unknown;
  try { decoded = JSON.parse(Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw)); }
  catch { send(socket, { type: 'error', message: 'Mensagem JSON inválida.' }); return; }
  const message = parseClientMessage(decoded);
  if (!message) { send(socket, { type: 'error', message: 'Mensagem ou parâmetros inválidos.' }); return; }
  if (message.type === 'register' || message.type === 'login' || message.type === 'resume-auth') { handleAuthentication(socket, message); return; }
  if (message.type === 'profile-update') { updateProfile(socket, message.profile); return; }
  if (message.type === 'logout') { if (socketPlayers.has(socket)) leaveRoom(socket); logout(socket); return; }
  if (message.type === 'friends-list') { sendFriendsData(socket); return; }
  if (message.type === 'friend-request') { requestFriend(socket, message.username); return; }
  if (message.type === 'friend-response') { respondFriend(socket, message.username, message.accept); return; }
  if (message.type === 'friend-remove') { removeFriend(socket, message.username); return; }
  if (message.type === 'friend-invite') { inviteFriend(socket, message.username, message.code); return; }
  matchmakingQueue.delete(socket);
  if (message.type === 'leave-room') { leaveRoom(socket); return; }
  if (!accountForSocket(socket) && (message.type === 'create-room' || message.type === 'join-room' || message.type === 'matchmake' || message.type === 'resume')) {
    send(socket, { type: 'error', message: 'Entre na sua conta antes de jogar online.' });
    return;
  }
  switch (message.type) {
    case 'create-room': createRoom(socket, message.clientId, message.timeControl ?? NO_TIME_CONTROL); return;
    case 'join-room': joinRoom(socket, message.clientId, message.code); return;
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

webSocketServer.on('connection', (socket) => {
  socket.on('message', (raw) => handleMessage(socket, raw));
  socket.on('close', () => {
    matchmakingQueue.delete(socket);
    const accountUsername = authenticatedUsers.get(socket);
    const entry = socketPlayers.get(socket);
    socketPlayers.delete(socket);
    authenticatedUsers.delete(socket);
    socketSessionHashes.delete(socket);
    if (accountUsername) refreshFriendNetwork(accountUsername);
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
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  });
  if (request.method === 'HEAD') response.end();
  else createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
  return true;
}

async function handleHttpRequest(request: import('node:http').IncomingMessage, response: import('node:http').ServerResponse): Promise<void> {
  const requestUrl = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }

  if (requestUrl.pathname === '/api/health' && request.method === 'GET') {
    jsonResponse(response, 200, { ok: true, service: 'plxchess3d' });
    return;
  }
  if (!requestUrl.pathname.startsWith('/api/') && serveFrontend(request, response, requestUrl.pathname)) return;
  jsonResponse(response, 404, { error: 'Rota não encontrada.' });
}

httpServer.on('request', (request, response) => { void handleHttpRequest(request, response); });

const clockHeartbeat = setInterval(() => {
  const now = Date.now();
  rooms.forEach((room) => { if (room.timeControl.initialMs > 0) tickRoomClock(room, now); });
}, 200);
clockHeartbeat.unref();

const port = Number(process.env.PORT ?? process.env.WS_PORT ?? 8787);
httpServer.listen(port, '0.0.0.0', () => console.info(`PLxchess3D server listening on :${port}`));
