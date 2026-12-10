import { useState, type FormEvent } from 'react';
import { requestMultiplayerAction } from '../net/commandBus';
import { useMultiplayerStore } from '../net/multiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { useProfileStore } from '../auth/profileStore';

const statusText: Record<string, string> = {
  disconnected: 'Offline', connecting: 'Conectando…', connected: 'Pronto para jogar', waiting: 'Aguardando adversário',
  queued: 'Procurando partida…', playing: 'Partida online', reconnecting: 'Reconectando…',
};

export function MultiplayerPanel() {
  const status = useMultiplayerStore((state) => state.status);
  const roomCode = useMultiplayerStore((state) => state.roomCode);
  const color = useMultiplayerStore((state) => state.color);
  const opponentConnected = useMultiplayerStore((state) => state.opponentConnected);
  const message = useMultiplayerStore((state) => state.message);
  const error = useMultiplayerStore((state) => state.error);
  const mode = useGameStore((state) => state.mode);
  const profile = useProfileStore((state) => state.profile);
  const timeControl = useGameStore((state) => state.timeControl);
  const [code, setCode] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const link = roomCode ? `${window.location.origin}${window.location.pathname}?room=${roomCode}` : '';
  const activeRoom = Boolean(roomCode) || status === 'queued';
  const locked = status === 'connecting' || status === 'reconnecting';

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    requestMultiplayerAction({ type: 'join-room', code: code.trim() });
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopyMessage('Link copiado');
    } catch {
      setCopyMessage('Selecione o link para copiar');
    }
  };

  return <section className="multiplayer-panel" aria-label="Jogo online e cross-play">
    <div className="online-panel-heading"><span className="eyebrow">MULTIPLAYER · CROSS-PLAY</span><span className={`network-dot ${status === 'playing' ? 'network-live' : ''}`} /></div>
    <strong className="network-status" role="status">{statusText[status] ?? statusText.disconnected}</strong>
    {mode === 'online' && roomCode && <div className="online-session">
      <div className="room-code-line"><span>Sala</span><strong>{roomCode}</strong><span>{color === 'w' ? 'Brancas' : 'Pretas'}</span></div>
      <div className="room-code-line"><span>Relógio</span><strong>{timeControl.label}</strong></div>
      {!opponentConnected && <p className="online-message">{message || 'Compartilhe o código para convidar alguém.'}</p>}
      <div className="share-row"><input aria-label="Link da sala" readOnly value={link} onFocus={(event) => event.currentTarget.select()} /><button className="subtle-button" onClick={copyLink}>Copiar link</button></div>
      {copyMessage && <span className="copy-message">{copyMessage}</span>}
      <button className="subtle-button leave-online" onClick={() => requestMultiplayerAction({ type: 'leave-room' })}>Sair da sala</button>
    </div>}
    {status === 'queued' && <div className="online-session"><p className="online-message">Procurando outro jogador…</p><button className="subtle-button leave-online" onClick={() => requestMultiplayerAction({ type: 'leave-room' })}>Cancelar busca</button></div>}
    {!activeRoom && <>
      <p className="online-message">Relógio: <strong>{timeControl.label}</strong>. O pareamento combina jogadores com o mesmo controle.</p>
      <div className="online-actions">
        <button className="primary-button" disabled={!profile || locked || status !== 'connected'} onClick={() => requestMultiplayerAction({ type: 'create-room' })}>Criar sala</button>
        <button className="subtle-button" disabled={!profile || locked || status !== 'connected'} onClick={() => requestMultiplayerAction({ type: 'matchmake' })}>Pareamento rápido</button>
      </div>
      <form className="join-room-form" onSubmit={join}>
        <input aria-label="Código da sala" placeholder="Código da sala" maxLength={8} value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        <button className="subtle-button" disabled={!profile || locked || status !== 'connected' || code.length < 4}>Entrar</button>
      </form>
      {!profile && <p className="online-message">Crie uma conta ou entre nela para habilitar o jogo online.</p>}
    </>}
    {error && <p className="network-error" role="alert">{error}</p>}
    {!error && status === 'reconnecting' && <p className="online-message">A sessão tenta reconectar automaticamente.</p>}
  </section>;
}
