import { useEffect, useState } from 'react';
import { multiplayerTransport } from '../net/WebSocketTransport';
import { useMultiplayerStore } from '../net/multiplayerStore';
import { PlayerAvatar } from './PlayerAvatar';

export function FriendChallengeInbox() {
  const challenges = useMultiplayerStore((state) => state.incomingChallenges);
  const [respondingTo, setRespondingTo] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!challenges.length) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [challenges.length]);
  if (!challenges.length) return null;

  return <aside className="challenge-inbox" aria-label="Desafios recebidos" aria-live="polite">
    <div className="challenge-inbox-heading"><span>⚔</span><div><strong>Desafio recebido</strong><small>{challenges.length} convite{challenges.length === 1 ? '' : 's'} aguardando</small></div></div>
    <div className="challenge-inbox-list">{challenges.map((challenge) => {
      const requestedColor = challenge.colorPreference === 'random' ? 'cor aleatória' : challenge.colorPreference === 'white' ? 'você joga de pretas' : 'você joga de brancas';
      const busy = respondingTo === challenge.challengeId;
      const remaining = Math.max(0, Math.ceil((challenge.expiresAt - now) / 1_000));
      return <article className="challenge-inbox-card" key={challenge.challengeId}>
        <PlayerAvatar avatar={challenge.challenger.avatar} size="large" />
        <div className="challenge-inbox-info"><strong>{challenge.challenger.displayName}</strong><span>{challenge.timeControl.label} · {requestedColor}</span><small>Expira em {remaining}s</small></div>
        <div className="challenge-inbox-actions">
          <button className="primary-button" disabled={busy || remaining === 0} onClick={() => { setRespondingTo(challenge.challengeId); multiplayerTransport.respondToFriendChallenge(challenge.challengeId, true); }}>Aceitar</button>
          <button className="subtle-button" disabled={busy || remaining === 0} onClick={() => { setRespondingTo(challenge.challengeId); multiplayerTransport.respondToFriendChallenge(challenge.challengeId, false); }}>Recusar</button>
        </div>
      </article>;
    })}</div>
  </aside>;
}
