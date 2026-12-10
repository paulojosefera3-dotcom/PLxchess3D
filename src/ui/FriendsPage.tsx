import { useEffect, useState, type FormEvent } from 'react';
import { useProfileStore } from '../auth/profileStore';
import { multiplayerTransport } from '../net/WebSocketTransport';
import { useMultiplayerStore } from '../net/multiplayerStore';
import type { ChallengeColorPreference, FriendSummary } from '../net/types';
import type { AppPage } from './navigation';
import { PlayerAvatar } from './PlayerAvatar';
import { TimeControlPicker } from './TimeControlPicker';
import { getTimeControlPreset, type TimeControlSettings } from '../chess/timeControls';

interface FriendsPageProps { navigate: (page: AppPage) => void }

const colorLabels: Record<ChallengeColorPreference, string> = { white: 'Brancas', black: 'Pretas', random: 'Aleatória' };

export function FriendsPage({ navigate }: FriendsPageProps) {
  const profile = useProfileStore((state) => state.profile);
  const status = useMultiplayerStore((state) => state.status);
  const roomCode = useMultiplayerStore((state) => state.roomCode);
  const friends = useMultiplayerStore((state) => state.friends);
  const incoming = useMultiplayerStore((state) => state.incomingFriendRequests);
  const outgoing = useMultiplayerStore((state) => state.outgoingFriendRequests);
  const challenges = useMultiplayerStore((state) => state.outgoingChallenges);
  const notice = useMultiplayerStore((state) => state.friendNotice);
  const update = useMultiplayerStore((state) => state.update);
  const [username, setUsername] = useState('');
  const [challengeTarget, setChallengeTarget] = useState<FriendSummary | null>(null);
  const [timeControl, setTimeControl] = useState<TimeControlSettings>(() => getTimeControlPreset('blitz-3-2'));
  const [colorPreference, setColorPreference] = useState<ChallengeColorPreference>('random');
  const onlineCount = friends.filter((friend) => friend.online).length;
  const canSendChallenges = status === 'connected' && !roomCode;

  useEffect(() => {
    if (profile && status === 'connected') multiplayerTransport.send({ type: 'friends-list' });
  }, [profile, status]);

  const addFriend = (event: FormEvent) => {
    event.preventDefault();
    const value = username.trim();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(value)) {
      update({ friendNotice: 'Use o nome de usuário completo, entre 3 e 20 caracteres.' });
      return;
    }
    multiplayerTransport.send({ type: 'friend-request', username: value });
    setUsername('');
  };

  const submitChallenge = (event: FormEvent) => {
    event.preventDefault();
    if (!challengeTarget || !canSendChallenges) return;
    multiplayerTransport.challengeFriend(challengeTarget.username, timeControl, colorPreference);
    setChallengeTarget(null);
  };

  const openChallenge = (friend: FriendSummary) => {
    if (!friend.online || !canSendChallenges) return;
    setTimeControl(getTimeControlPreset('blitz-3-2'));
    setColorPreference('random');
    setChallengeTarget(friend);
  };

  if (!profile) return <div className="hub-page"><section className="surface-card friends-locked">
    <span className="eyebrow">JOGUE EM BOA COMPANHIA</span><h1>Seus amigos, no tabuleiro</h1>
    <p>Entre ou crie sua conta para enviar pedidos, ver quem está online e convidar amigos para uma partida.</p>
    <div className="account-actions"><button className="primary-button" onClick={() => navigate('login')}>Entrar</button><button className="subtle-button" onClick={() => navigate('register')}>Criar conta</button></div>
  </section></div>;

  return <div className="hub-page friends-page">
    <header className="page-heading"><div><span className="eyebrow">COMUNIDADE PLxCHESS3D</span><h1>Amigos</h1><p>Veja quem está online e desafie direto. Escolha o relógio e a cor antes de enviar cada convite.</p></div><span className="friends-online-count"><i />{onlineCount} online</span></header>

    <form className="surface-card friend-add-form" onSubmit={addFriend}>
      <div><span className="eyebrow">NOVO CONTATO</span><h2>Adicionar amigo</h2><p>Encontre a pessoa pelo nome de usuário e envie um pedido de amizade.</p></div>
      <div className="friend-add-controls"><label htmlFor="friend-username">Nome de usuário</label><div><span>@</span><input id="friend-username" autoComplete="off" maxLength={20} minLength={3} pattern="[A-Za-z0-9_]+" placeholder="ex.: cavaleiro_07" value={username} onChange={(event) => setUsername(event.target.value)} /><button className="primary-button" disabled={status !== 'connected' || username.trim().length < 3}>Enviar pedido</button></div></div>
      {notice && <p className="friend-notice" role="status">{notice}</p>}
    </form>

    {incoming.length > 0 && <section className="friends-section"><div className="section-title"><div><span className="eyebrow">PEDIDOS DE AMIZADE</span><h2>Novos pedidos</h2></div><span>{incoming.length}</span></div><div className="friend-list">{incoming.map((request) => <article className="surface-card friend-row" key={request.username}><PlayerAvatar avatar={request.avatar} size="large" /><div className="friend-identity"><strong>{request.displayName}</strong><small>@{request.username} quer adicionar você</small></div><button className="primary-button" onClick={() => multiplayerTransport.send({ type: 'friend-response', username: request.username, accept: true })}>Aceitar</button><button className="subtle-button" onClick={() => multiplayerTransport.send({ type: 'friend-response', username: request.username, accept: false })}>Recusar</button></article>)}</div></section>}

    <section className="friends-section"><div className="section-title"><div><span className="eyebrow">SUA LISTA</span><h2>Jogadores</h2></div><span>{friends.length} amigos</span></div>
      {friends.length ? <div className="friend-list">{friends.map((friend) => {
        const challenge = challenges.find((entry) => entry.friend.username.toLowerCase() === friend.username.toLowerCase());
        return <article className="surface-card friend-row" key={friend.username}>
          <span className={'friend-presence ' + (friend.online ? 'is-online' : '')} title={friend.online ? 'Online' : 'Offline'} />
          <PlayerAvatar avatar={friend.avatar} size="large" />
          <div className="friend-identity"><strong>{friend.displayName}</strong><small>@{friend.username} · {friend.online ? 'Online agora' : 'Offline'}</small></div>
          {challenge ? <><span className="pending-friend-badge">Aguardando resposta</span><button className="subtle-button" onClick={() => multiplayerTransport.cancelFriendChallenge(challenge.challengeId)}>Cancelar convite</button></>
            : <button className="primary-button" disabled={!friend.online || !canSendChallenges} onClick={() => openChallenge(friend)}>Desafiar</button>}
          <button className="subtle-button friend-remove" onClick={() => multiplayerTransport.send({ type: 'friend-remove', username: friend.username })}>Remover</button>
        </article>;
      })}</div> : <section className="surface-card friends-empty"><span>♞</span><strong>A sua lista começa aqui</strong><p>Adicione alguém pelo nome de usuário para ver a presença e enviar desafios diretos.</p></section>}
    </section>

    {outgoing.length > 0 && <section className="friends-section"><div className="section-title"><div><span className="eyebrow">AGUARDANDO RESPOSTA</span><h2>Pedidos enviados</h2></div><span>{outgoing.length}</span></div><div className="friend-list">{outgoing.map((request) => <article className="surface-card friend-row" key={request.username}><PlayerAvatar avatar={request.avatar} size="large" /><div className="friend-identity"><strong>{request.displayName}</strong><small>@{request.username} · pedido pendente</small></div><span className="pending-friend-badge">Enviado</span></article>)}</div></section>}
    <p className="friend-privacy-note">Apelido e foto aparecem conforme suas configurações de privacidade. Convites de partida ficam disponíveis por 60 segundos.</p>

    {challengeTarget && <div className="modal-backdrop challenge-setup-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setChallengeTarget(null); }}>
      <form className="dialog challenge-setup-dialog" onSubmit={submitChallenge} aria-labelledby="challenge-title">
        <button type="button" className="close-button" aria-label="Fechar" onClick={() => setChallengeTarget(null)}>×</button>
        <span className="eyebrow">DESAFIO DIRETO</span>
        <div className="challenge-opponent"><PlayerAvatar avatar={challengeTarget.avatar} size="large" /><div><h2 id="challenge-title">Desafiar {challengeTarget.displayName}</h2><span>@{challengeTarget.username} · online</span></div></div>
        <p>Defina a partida agora. Seu amigo receberá um convite e poderá aceitar ou recusar.</p>
        <TimeControlPicker value={timeControl} onChange={setTimeControl} />
        <label className="field-label challenge-color-field">Sua cor
          <select value={colorPreference} onChange={(event) => setColorPreference(event.target.value as ChallengeColorPreference)}>
            <option value="random">Aleatória</option><option value="white">Brancas</option><option value="black">Pretas</option>
          </select>
        </label>
        <div className="challenge-summary"><span>Relógio</span><strong>{timeControl.label}</strong><span>Cor</span><strong>{colorLabels[colorPreference]}</strong></div>
        <div className="dialog-actions"><button type="button" className="subtle-button" onClick={() => setChallengeTarget(null)}>Voltar</button><button className="primary-button" disabled={!canSendChallenges}>Enviar desafio</button></div>
      </form>
    </div>}
  </div>;
}
