import { useEffect, useState, type FormEvent } from 'react';
import { useProfileStore } from '../auth/profileStore';
import { multiplayerTransport } from '../net/WebSocketTransport';
import { useMultiplayerStore } from '../net/multiplayerStore';
import type { FriendInvite, FriendSummary } from '../net/types';
import type { AppPage } from './navigation';
import { PlayerAvatar } from './PlayerAvatar';
import { useGameStore } from '../store/useGameStore';

interface FriendsPageProps { navigate: (page: AppPage) => void }

export function FriendsPage({ navigate }: FriendsPageProps) {
  const profile = useProfileStore((state) => state.profile);
  const status = useMultiplayerStore((state) => state.status);
  const roomCode = useMultiplayerStore((state) => state.roomCode);
  const friends = useMultiplayerStore((state) => state.friends);
  const incoming = useMultiplayerStore((state) => state.incomingFriendRequests);
  const outgoing = useMultiplayerStore((state) => state.outgoingFriendRequests);
  const invites = useMultiplayerStore((state) => state.friendInvites);
  const notice = useMultiplayerStore((state) => state.friendNotice);
  const update = useMultiplayerStore((state) => state.update);
  const [username, setUsername] = useState('');
  const onlineCount = friends.filter((friend) => friend.online).length;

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

  const inviteFriend = (friend: FriendSummary) => {
    if (!friend.online || roomCode || status !== 'connected') return;
    update({ pendingFriendInvite: friend.username, friendNotice: '' });
    multiplayerTransport.createRoom(useGameStore.getState().timeControl);
    navigate('play');
  };

  const acceptInvite = (invite: FriendInvite) => {
    update({ friendInvites: invites.filter((item) => item.code !== invite.code) });
    multiplayerTransport.joinRoom(invite.code);
    navigate('play');
  };

  if (!profile) return <div className="hub-page"><section className="surface-card friends-locked">
    <span className="eyebrow">JOGUE EM BOA COMPANHIA</span><h1>Seus amigos, no tabuleiro</h1>
    <p>Entre ou crie sua conta para enviar pedidos, ver quem está online e convidar amigos para uma partida.</p>
    <div className="account-actions"><button className="primary-button" onClick={() => navigate('login')}>Entrar</button><button className="subtle-button" onClick={() => navigate('register')}>Criar conta</button></div>
  </section></div>;

  return <div className="hub-page friends-page">
    <header className="page-heading"><div><span className="eyebrow">COMUNIDADE PLxchess3D</span><h1>Amigos</h1><p>Adicione jogadores pelo nome de usuário, acompanhe a presença e convide-os para uma sala privada.</p></div><span className="friends-online-count"><i />{onlineCount} online</span></header>
    <form className="surface-card friend-add-form" onSubmit={addFriend}>
      <div><span className="eyebrow">NOVO CONTATO</span><h2>Adicionar amigo</h2><p>O pedido chega à conta; seu nome de usuário não é exibido no perfil público.</p></div>
      <div className="friend-add-controls"><label htmlFor="friend-username">Nome de usuário</label><div><span>@</span><input id="friend-username" autoComplete="off" maxLength={20} minLength={3} pattern="[A-Za-z0-9_]+" placeholder="ex.: cavaleiro_07" value={username} onChange={(event) => setUsername(event.target.value)} /><button className="primary-button" disabled={status !== 'connected' || username.trim().length < 3}>Enviar pedido</button></div></div>
      {notice && <p className="friend-notice" role="status">{notice}</p>}
    </form>

    {invites.length > 0 && <section className="friends-section"><div className="section-title"><div><span className="eyebrow">PARTIDA</span><h2>Convites recebidos</h2></div><span>{invites.length}</span></div><div className="friend-list">{invites.map((invite) => <article className="surface-card friend-row friend-invite-row" key={invite.code}><PlayerAvatar avatar={invite.avatar} size="large" /><div className="friend-identity"><strong>{invite.displayName}</strong><small>@{invite.username} · sala {invite.code}</small></div><button className="primary-button" onClick={() => acceptInvite(invite)}>Aceitar e jogar</button></article>)}</div></section>}

    {incoming.length > 0 && <section className="friends-section"><div className="section-title"><div><span className="eyebrow">PEDIDOS DE AMIZADE</span><h2>Novos pedidos</h2></div><span>{incoming.length}</span></div><div className="friend-list">{incoming.map((request) => <article className="surface-card friend-row" key={request.username}><PlayerAvatar avatar={request.avatar} size="large" /><div className="friend-identity"><strong>{request.displayName}</strong><small>@{request.username} quer adicionar você</small></div><button className="primary-button" onClick={() => multiplayerTransport.send({ type: 'friend-response', username: request.username, accept: true })}>Aceitar</button><button className="subtle-button" onClick={() => multiplayerTransport.send({ type: 'friend-response', username: request.username, accept: false })}>Recusar</button></article>)}</div></section>}

    <section className="friends-section"><div className="section-title"><div><span className="eyebrow">SUA LISTA</span><h2>Jogadores</h2></div><span>{friends.length} amigos</span></div>
      {friends.length ? <div className="friend-list">{friends.map((friend) => <article className="surface-card friend-row" key={friend.username}><span className={'friend-presence ' + (friend.online ? 'is-online' : '')} title={friend.online ? 'Online' : 'Offline'} /><PlayerAvatar avatar={friend.avatar} size="large" /><div className="friend-identity"><strong>{friend.displayName}</strong><small>@{friend.username} · {friend.online ? 'Online agora' : 'Offline'}</small></div><button className="primary-button" disabled={!friend.online || status !== 'connected' || Boolean(roomCode)} onClick={() => inviteFriend(friend)}>Desafiar</button><button className="subtle-button friend-remove" onClick={() => multiplayerTransport.send({ type: 'friend-remove', username: friend.username })}>Remover</button></article>)}</div> : <section className="surface-card friends-empty"><span>♞</span><strong>A sua lista começa aqui</strong><p>Adicione alguém pelo nome de usuário para ver a presença e enviar convites diretos.</p></section>}
    </section>
    {outgoing.length > 0 && <section className="friends-section"><div className="section-title"><div><span className="eyebrow">AGUARDANDO RESPOSTA</span><h2>Pedidos enviados</h2></div><span>{outgoing.length}</span></div><div className="friend-list">{outgoing.map((request) => <article className="surface-card friend-row" key={request.username}><PlayerAvatar avatar={request.avatar} size="large" /><div className="friend-identity"><strong>{request.displayName}</strong><small>@{request.username} · pedido pendente</small></div><span className="pending-friend-badge">Enviado</span></article>)}</div></section>}
    <p className="friend-privacy-note">No painel de amigos, apelidos e fotos são compartilhados apenas com as contas que você adicionou. Em partidas, seus controles de privacidade continuam valendo.</p>
  </div>;
}
