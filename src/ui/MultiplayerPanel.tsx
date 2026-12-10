import { requestMultiplayerAction } from '../net/commandBus';
import { useMultiplayerStore } from '../net/multiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { useProfileStore } from '../auth/profileStore';

const statusText: Record<string, string> = {
  disconnected: 'Offline', connecting: 'Conectando…', connected: 'Pronto para jogar', waiting: 'Aguardando o adversário',
  queued: 'Procurando partida…', playing: 'Partida online', reconnecting: 'Reconectando…',
};

interface MultiplayerPanelProps { onOpenFriends: () => void }

export function MultiplayerPanel({ onOpenFriends }: MultiplayerPanelProps) {
  const status = useMultiplayerStore((state) => state.status);
  const roomCode = useMultiplayerStore((state) => state.roomCode);
  const color = useMultiplayerStore((state) => state.color);
  const players = useMultiplayerStore((state) => state.players);
  const opponentConnected = useMultiplayerStore((state) => state.opponentConnected);
  const message = useMultiplayerStore((state) => state.message);
  const error = useMultiplayerStore((state) => state.error);
  const mode = useGameStore((state) => state.mode);
  const profile = useProfileStore((state) => state.profile);
  const timeControl = useGameStore((state) => state.timeControl);
  const activeRoom = Boolean(roomCode);
  const locked = status === 'connecting' || status === 'reconnecting';
  const opponent = color ? players[color === 'w' ? 'b' : 'w'] : null;

  return <section className="multiplayer-panel" aria-label="Jogo online e cross-play">
    <div className="online-panel-heading"><span className="eyebrow">MULTIPLAYER · CROSS-PLAY</span><span className={`network-dot ${status === 'playing' ? 'network-live' : ''}`} /></div>
    <strong className="network-status" role="status">{statusText[status] ?? statusText.disconnected}</strong>
    {mode === 'online' && activeRoom && <div className="online-session">
      <div className="room-summary-line"><span>Oponente</span><strong>{opponent?.displayName ?? (opponentConnected ? 'Conectado' : 'Aguardando entrada')}</strong></div>
      <div className="room-summary-line"><span>Você joga de</span><strong>{color === 'w' ? 'Brancas' : 'Pretas'}</strong></div>
      <div className="room-summary-line"><span>Relógio</span><strong>{timeControl.label}</strong></div>
      {!opponentConnected && <p className="online-message">{message || 'O convite está aguardando resposta.'}</p>}
      <button className="subtle-button leave-online" onClick={() => requestMultiplayerAction({ type: 'leave-room' })}>Sair da partida</button>
    </div>}
    {status === 'queued' && <div className="online-session"><p className="online-message">Procurando outro jogador com o mesmo controle de tempo…</p><button className="subtle-button leave-online" onClick={() => requestMultiplayerAction({ type: 'leave-room' })}>Cancelar busca</button></div>}
    {!activeRoom && status !== 'queued' && <>
      <p className="online-message">Relógio selecionado: <strong>{timeControl.label}</strong>. Desafie um amigo ou encontre um adversário automaticamente.</p>
      <div className="online-actions">
        <button className="primary-button" disabled={!profile || locked || status !== 'connected'} onClick={onOpenFriends}>Desafiar amigo</button>
        <button className="subtle-button" disabled={!profile || locked || status !== 'connected'} onClick={() => requestMultiplayerAction({ type: 'matchmake' })}>Encontrar adversário</button>
      </div>
      {!profile && <p className="online-message">Crie uma conta ou entre nela para habilitar o jogo online.</p>}
    </>}
    {error && <p className="network-error" role="alert">{error}</p>}
    {!error && status === 'reconnecting' && <p className="online-message">A sessão tenta reconectar automaticamente.</p>}
  </section>;
}
