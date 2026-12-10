import { useEffect } from 'react';
import type { Position } from '../chess/types';
import { useProfileStore } from '../auth/profileStore';
import { useGameStore } from '../store/useGameStore';
import { multiplayerTransport } from './WebSocketTransport';
import { subscribeMultiplayerActions } from './commandBus';
import { useMultiplayerStore } from './multiplayerStore';
import type { MultiplayerRequest, ServerMessage } from './types';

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

    multiplayerTransport.connect();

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
        case 'room-ready': case 'snapshot': {
          const ready = event.type === 'room-ready' || event.opponentConnected;
          useGameStore.getState().setOnlineSession(event.color, ready, true, event.timeControl);
          lastAcknowledgedHistory = event.position.history.length;
          queuedMoves = [];
          pendingGameOver = null;
          pendingSnapshot = event.position;
          update({ status: ready ? 'playing' : 'waiting', roomCode: event.code, color: event.color, players: event.players, opponentConnected: ready, error: null, message: ready ? 'Partida online ativa.' : 'Aguardando o adversário reconectar…' });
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
        case 'friend-challenge': {
          const current = useMultiplayerStore.getState().incomingChallenges;
          update({ incomingChallenges: [...current.filter((invite) => invite.challengeId !== event.invite.challengeId), event.invite], friendNotice: `${event.invite.challenger.displayName} enviou um desafio de ${event.invite.timeControl.label}.` });
          break;
        }
        case 'friend-challenge-status': {
          const state = useMultiplayerStore.getState();
          const wasOutgoing = state.outgoingChallenges.some((challenge) => challenge.challengeId === event.challengeId);
          const outgoingChallenges = event.status === 'sent'
            ? [...state.outgoingChallenges.filter((challenge) => challenge.challengeId !== event.challengeId), { challengeId: event.challengeId, friend: event.friend, expiresAt: event.expiresAt ?? Date.now() + 60_000 }]
            : state.outgoingChallenges.filter((challenge) => challenge.challengeId !== event.challengeId);
          const incomingChallenges = state.incomingChallenges.filter((challenge) => challenge.challengeId !== event.challengeId);
          const messages = {
            sent: `Desafio enviado para ${event.friend.displayName}.`,
            accepted: `Partida com ${event.friend.displayName} iniciando.`,
            declined: wasOutgoing ? `${event.friend.displayName} recusou o desafio.` : 'Você recusou o desafio.',
            cancelled: wasOutgoing ? 'Desafio cancelado.' : 'O desafio foi cancelado.',
            expired: 'O convite de desafio expirou.',
            unavailable: 'Um dos jogadores não está mais disponível.',
          };
          update({ incomingChallenges, outgoingChallenges, friendNotice: messages[event.status] });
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
