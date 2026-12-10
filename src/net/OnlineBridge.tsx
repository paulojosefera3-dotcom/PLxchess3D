import { useEffect } from 'react';
import type { Position } from '../chess/types';
import { useProfileStore } from '../auth/profileStore';
import { useGameStore } from '../store/useGameStore';
import { multiplayerTransport } from './WebSocketTransport';
import { subscribeMultiplayerActions } from './commandBus';
import { useMultiplayerStore } from './multiplayerStore';
import type { MultiplayerRequest, ServerMessage } from './types';

const setRoomQuery = (code: string | null) => {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code); else url.searchParams.delete('room');
  window.history.replaceState({}, '', url);
};

export function OnlineBridge() {
  useEffect(() => {
    let queuedMoves: Extract<ServerMessage, { type: 'move' }>[] = [];
    let pendingSnapshot: Position | null = null;
    let pendingGameOver: Extract<ServerMessage, { type: 'game-over' }> | null = null;
    let pumping = false;
    let lastAcknowledgedHistory = useGameStore.getState().position.history.length;

    const update = useMultiplayerStore.getState().update;
    const pump = () => {
      if (pumping) return;
      pumping = true;
      try {
        const game = useGameStore.getState();
        if (game.combat.stage !== 'IDLE_SELECTION' || game.pendingMove) return;
        if (pendingSnapshot) {
          const snapshot = pendingSnapshot;
          pendingSnapshot = null;
          game.applyOnlineSnapshot(snapshot);
        }
        const next = queuedMoves.shift();
        if (next) { game.playAuthoritativeMove(next.move, next.position); return; }
        if (pendingGameOver) {
          const end = pendingGameOver;
          pendingGameOver = null;
          game.finishOnlineGame(end.reason, end.winner);
        }
      } finally {
        pumping = false;
      }
    };

    const currentUrlCode = new URLSearchParams(window.location.search).get('room');
    // A sala do link só é enviada depois da autenticação. Isso também evita que
    // o auto-resume de uma sala antiga e o convite concorram na mesma conexão.
    let inviteJoinSent = Boolean(currentUrlCode && useProfileStore.getState().profile);
    if (currentUrlCode && inviteJoinSent) multiplayerTransport.joinRoom(currentUrlCode);
    else multiplayerTransport.connect();

    const unsubscribeTransport = multiplayerTransport.subscribe((event) => {
      if (event.type === 'connection') {
        const connected = event.status === 'connected';
        useGameStore.getState().setOnlineConnection(connected);
        const current = useMultiplayerStore.getState();
        const status = event.status === 'connected'
          ? current.roomCode ? current.opponentConnected ? 'playing' : 'waiting' : 'connected'
          : event.status === 'reconnecting' ? 'reconnecting' : event.status;
        update({ status, error: null, message: event.status === 'reconnecting' ? 'Conexão perdida; tentando reconectar…' : current.message });
        return;
      }

      switch (event.type) {
        case 'auth-ok': {
          multiplayerTransport.send({ type: 'friends-list' });
          useProfileStore.getState().setProfile(event.profile);
          const ownColor = useGameStore.getState().onlineColor;
          if (ownColor) useMultiplayerStore.getState().update({ players: { ...useMultiplayerStore.getState().players, [ownColor]: event.profile } });
          update({ error: null, message: `Bem-vindo, ${event.profile.displayName}.` });
          const invite = new URLSearchParams(window.location.search).get('room');
          if (invite && !inviteJoinSent && !useMultiplayerStore.getState().roomCode) {
            inviteJoinSent = true;
            multiplayerTransport.joinRoom(invite);
          }
          break;
        }
        case 'auth-error':
          if (event.clearToken) useProfileStore.getState().clearProfile();
          update({ error: event.message, message: event.message });
          break;
        case 'profile-saved': {
          useProfileStore.getState().setProfile(event.profile);
          const ownColor = useGameStore.getState().onlineColor;
          if (ownColor) update({ players: { ...useMultiplayerStore.getState().players, [ownColor]: event.profile } });
          update({ error: null, message: 'Perfil atualizado.' });
          break;
        }
        case 'logged-out': useProfileStore.getState().clearProfile(); break;
        case 'room-created': {
          const inviteTarget = useMultiplayerStore.getState().pendingFriendInvite;
          if (inviteTarget) {
            useMultiplayerStore.getState().update({ pendingFriendInvite: null });
            multiplayerTransport.send({ type: 'friend-invite', username: inviteTarget, code: event.code });
          }
          useGameStore.getState().setOnlineSession(event.color, false, true, event.timeControl);
          setRoomQuery(event.code);
          update({ status: 'waiting', roomCode: event.code, color: event.color, players: { ...useMultiplayerStore.getState().players, [event.color]: useProfileStore.getState().profile }, opponentConnected: false, error: null, message: 'Sala criada. Compartilhe o código para iniciar.' });
          break;
        }
        case 'room-ready': case 'snapshot': {
          const ready = event.type === 'room-ready' || event.opponentConnected;
          useGameStore.getState().setOnlineSession(event.color, ready, true, event.timeControl);
          lastAcknowledgedHistory = event.position.history.length;
          queuedMoves = [];
          pendingGameOver = null;
          pendingSnapshot = event.position;
          update({ status: ready ? 'playing' : 'waiting', roomCode: event.code, color: event.color, players: event.players, opponentConnected: ready, error: null, message: ready ? 'Partida online ativa.' : 'Aguardando o adversário reconectar…' });
          setRoomQuery(event.code);
          pump();
          if (event.type === 'snapshot') multiplayerTransport.send({ type: 'turn-animation-done' });
          break;
        }
        case 'clock-state': useGameStore.getState().setOnlineClockState(event.clocks, event.activeColor); break;
        case 'queued': update({ status: 'queued', roomCode: null, color: null, opponentConnected: false, error: null, message: 'Procurando adversário…' }); break;
        case 'move':
          useGameStore.getState().setOnlineMovePending(false);
          queuedMoves.push(event);
          pump();
          break;
        case 'draw-offer': useGameStore.getState().setOnlineDrawOffer(event.color); update({ message: event.color === useGameStore.getState().onlineColor ? 'Oferta de empate enviada.' : 'O adversário ofereceu empate.' }); break;
        case 'opponent-profile': update({ players: { ...useMultiplayerStore.getState().players, [event.color]: event.profile } }); break;
        case 'friends-data': update({ friends: event.friends, incomingFriendRequests: event.incomingRequests, outgoingFriendRequests: event.outgoingRequests }); break;
        case 'friend-notice': update({ friendNotice: event.message }); break;
        case 'friend-invite': {
          const current = useMultiplayerStore.getState().friendInvites;
          update({ friendInvites: [...current.filter((invite) => invite.code !== event.invite.code), event.invite], friendNotice: event.invite.displayName + ' enviou um convite de partida.' });
          break;
        }
        case 'opponent-disconnected': update({ status: 'waiting', opponentConnected: false, message: 'O adversário desconectou. Aguardando reconexão…' }); break;
        case 'opponent-reconnected': update({ status: 'playing', opponentConnected: true, message: 'O adversário reconectou.' }); break;
        case 'game-over': {
          const ownColor = useGameStore.getState().onlineColor;
          const ownProfile = ownColor ? event.profiles[ownColor] : null;
          if (ownProfile) useProfileStore.getState().setProfile(ownProfile);
          update({ players: event.profiles });
          pendingGameOver = event; pump();
          break;
        }
        case 'room-left':
          queuedMoves = []; pendingSnapshot = null; pendingGameOver = null;
          useGameStore.getState().clearOnlineSession();
          useMultiplayerStore.getState().reset();
          setRoomQuery(null);
          break;
        case 'rejected':
          useGameStore.getState().setOnlineMovePending(false);
          update({ error: event.reason, message: event.reason });
          break;
        case 'error': update({ error: event.message, message: event.message }); break;
      }
    });

    const unsubscribeCommands = subscribeMultiplayerActions((request: MultiplayerRequest) => {
      switch (request.type) {
        case 'create-room': multiplayerTransport.createRoom(useGameStore.getState().timeControl); break;
        case 'join-room': if (request.code) multiplayerTransport.joinRoom(request.code); break;
        case 'matchmake': multiplayerTransport.matchmaking(useGameStore.getState().timeControl); break;
        case 'leave-room': queuedMoves = []; pendingSnapshot = null; pendingGameOver = null; multiplayerTransport.leaveRoom(); break;
        case 'move': if (request.move) multiplayerTransport.send({ type: 'move', move: request.move }); break;
        case 'resign': multiplayerTransport.send({ type: 'resign' }); break;
        case 'offer-draw': multiplayerTransport.send({ type: 'offer-draw' }); break;
        case 'accept-draw': multiplayerTransport.send({ type: 'accept-draw' }); break;
        case 'claim-draw': if (request.claim) multiplayerTransport.send({ type: 'claim-draw', claim: request.claim }); break;
      }
    });

    const unsubscribeGame = useGameStore.subscribe((state) => {
      if (state.combat.stage === 'IDLE_SELECTION' && !state.pendingMove) {
        if (state.mode === 'online' && state.position.history.length > lastAcknowledgedHistory) {
          lastAcknowledgedHistory = state.position.history.length;
          multiplayerTransport.send({ type: 'turn-animation-done' });
        }
        pump();
      }
    });

    return () => {
      unsubscribeTransport(); unsubscribeCommands(); unsubscribeGame();
      multiplayerTransport.close();
    };
  }, []);
  return null;
}
