import { useEffect, useState } from 'react';
import { requestAiMove } from '../chess/aiClient';
import { getGameStatus } from '../chess/engine';
import { useGameStore } from '../store/useGameStore';
import type { CombatStage } from '../combat/types';
import { MoveHistory } from './MoveHistory';
import { FenModal } from './FenModal';
import { MultiplayerPanel } from './MultiplayerPanel';
import { AccountPanel } from './AccountPanel';
import { useMultiplayerStore } from '../net/multiplayerStore';
import { useProfileStore } from '../auth/profileStore';
import { PlayerAvatar } from './PlayerAvatar';
import { TimeControlPicker } from './TimeControlPicker';
import { BoardThemePicker } from './BoardThemePicker';
import { BOARD_THEMES, useLearningStore } from '../store/useLearningStore';

const stageLabel: Record<CombatStage, string> = {
  IDLE_SELECTION: '', MOVING_PIECE: 'Avanço tático', COMBAT_INTRO: 'O duelo começa', COMBAT_CLASH: 'Choque de lâminas',
  COMBAT_RESOLUTION: 'Golpe final', TURN_END: 'Fim do turno', GAME_OVER: 'Partida encerrada',
};
const resultLabel: Record<string, string> = {
  checkmate: 'Xeque-mate', stalemate: 'Afogamento', fivefold: 'Repetição quíntupla', seventyFiveMoves: 'Regra dos 75 lances', insufficientMaterial: 'Material insuficiente', timeout: 'Tempo esgotado',
};
const formatClock = (milliseconds: number, enabled: boolean) => {
  if (!enabled) return '— —';
  if (milliseconds < 10_000) return `00:${(milliseconds / 1000).toFixed(1).padStart(4, '0')}`;
  return `${Math.floor(milliseconds / 60_000).toString().padStart(2, '0')}:${Math.floor((milliseconds % 60_000) / 1000).toString().padStart(2, '0')}`;
};

export function HudOverlay({ onOpenFriends }: { onOpenFriends: () => void }) {
  const position = useGameStore((state) => state.position);
  const combat = useGameStore((state) => state.combat);
  const mode = useGameStore((state) => state.mode); const difficulty = useGameStore((state) => state.difficulty);
  const onlineColor = useGameStore((state) => state.onlineColor); const onlineConnected = useGameStore((state) => state.onlineConnected);
  const onlineReady = useGameStore((state) => state.onlineReady); const onlineDrawOfferBy = useGameStore((state) => state.onlineDrawOfferBy);
  const timeControl = useGameStore((state) => state.timeControl); const clocks = useGameStore((state) => state.clocks);
  const clockActiveColor = useGameStore((state) => state.clockActiveColor);
  const resultText = useGameStore((state) => state.resultText); const drawOffered = useGameStore((state) => state.drawOffered);
  const autoInvert = useGameStore((state) => state.autoInvertCamera);
  const boardTheme = useLearningStore((state) => state.boardTheme);
  const signedInProfile = useProfileStore((state) => state.profile);
  const onlinePlayers = useMultiplayerStore((state) => state.players);
  const opponentConnected = useMultiplayerStore((state) => state.opponentConnected);
  const status = getGameStatus(position);
  const [fenOpen, setFenOpen] = useState(false);
  const whiteProfile = onlinePlayers.w ?? (mode !== 'online' ? signedInProfile : null);
  const blackProfile = onlinePlayers.b;
  const whiteName = whiteProfile?.displayName ?? (mode === 'online' ? 'Aguardando adversário' : signedInProfile?.displayName ?? 'Jogador 1');
  const blackName = blackProfile?.displayName ?? (mode === 'ai' ? 'Guardião da Arena' : mode === 'online' ? 'Aguardando adversário' : 'Jogador 2');
  const turnName = position.turn === 'w' ? whiteName : blackName;
  const playerDetails = (profile: typeof whiteProfile, color: 'w' | 'b') => profile
    ? mode === 'online' ? `ELO ${profile.stats.rating} · ${profile.stats.wins} vitórias · ${color === onlineColor ? 'Você' : opponentConnected ? 'Conectado' : 'Reconectando'}` : `ELO ${profile.stats.rating} · ${profile.stats.wins} vitórias`
    : mode === 'ai' && color === 'b' ? 'Oponente controlado por IA' : mode === 'online' ? 'Aguardando conexão' : color === 'w' ? 'Jogador das Brancas' : 'Jogador das Pretas';
  const isAiTurn = mode === 'ai' && position.turn === 'b';
  const stage = combat.stage;
  const terminalText = resultText ?? (status.result ? resultLabel[status.result] : null);
  const terminal = Boolean(terminalText) || stage === 'GAME_OVER';
  const tickClock = useGameStore((state) => state.tickClock);
  const performMove = useGameStore((state) => state.performMove);

  useEffect(() => {
    if (timeControl.initialMs === 0 || terminal) return;
    let last = Date.now();
    const timer = window.setInterval(() => { const now = Date.now(); tickClock(now - last); last = now; }, 200);
    return () => window.clearInterval(timer);
  }, [timeControl, terminal, tickClock]);

  useEffect(() => {
    if (!isAiTurn || stage !== 'IDLE_SELECTION' || terminal) return;
    const snapshot = position; const selectedDifficulty = difficulty;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void requestAiMove(snapshot, selectedDifficulty).then((move) => {
        const current = useGameStore.getState();
        if (!cancelled && move && current.mode === 'ai' && current.position === snapshot && current.position.turn === 'b') performMove(move);
      }).catch(() => { /* The player can still make a move or restart if the worker fails. */ });
    }, 260);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [isAiTurn, stage, terminal, position, difficulty, performMove]);

  return <>
    <div className="board-status" aria-live="polite">
      <PlayerAvatar profile={position.turn === 'w' ? whiteProfile : blackProfile} />
      <div><span className="eyebrow">{status.check ? 'XEQUE' : 'TURNO ATUAL'}</span><strong>{terminalText ?? (isAiTurn ? 'A IA está pensando' : turnName)}</strong></div>
      {stage !== 'IDLE_SELECTION' && stage !== 'GAME_OVER' && <span className="stage-pill">{stageLabel[stage]}</span>}
    </div>
    {(stage === 'COMBAT_INTRO' || stage === 'COMBAT_CLASH' || stage === 'COMBAT_RESOLUTION') && <div className="duel-banner" aria-live="assertive">
      <span className="eyebrow">DUELO PELO TABULEIRO</span><strong>{stageLabel[stage]}</strong>
      {stage !== 'COMBAT_RESOLUTION' && <button className="skip-button" onClick={() => useGameStore.getState().advanceCombat({ type: 'SKIP' })}>Pular luta <span>↗</span></button>}
    </div>}
    <aside className="control-panel">
      <div className="panel-brand"><div className="brand-mark">✦</div><div><span className="eyebrow">ARENA MEDIEVAL</span><h1>PLxchess3D</h1></div><span className="version-pill">3D</span></div>
      <section className="clock-card">
        <div className={`clock-row player-clock ${(mode === 'online' ? clockActiveColor : position.turn) === 'b' ? 'clock-active' : ''}`}><PlayerAvatar profile={blackProfile} /><span className="clock-player-name">{blackName}<small>{playerDetails(blackProfile, 'b')}</small></span><strong>{formatClock(clocks.b, timeControl.initialMs > 0)}</strong></div>
        <div className={`clock-row player-clock ${(mode === 'online' ? clockActiveColor : position.turn) === 'w' ? 'clock-active' : ''}`}><PlayerAvatar profile={whiteProfile} /><span className="clock-player-name">{whiteName}<small>{playerDetails(whiteProfile, 'w')}</small></span><strong>{formatClock(clocks.w, timeControl.initialMs > 0)}</strong></div>
      </section>
      <div className="settings-grid">
        {mode !== 'online' && <label className="field-label">Modo de jogo<select value={mode} onChange={(event) => useGameStore.getState().setMode(event.target.value as 'local' | 'ai')}>
          <option value="local">2 jogadores locais</option><option value="ai">Contra IA</option>
        </select></label>}
        {mode === 'ai' && <label className="field-label">Dificuldade<select value={difficulty} onChange={(event) => useGameStore.getState().setDifficulty(event.target.value as 'easy' | 'medium' | 'hard')}>
          <option value="easy">Fácil · profundidade 1</option><option value="medium">Médio · profundidade 2</option><option value="hard">Difícil · profundidade 3</option>
        </select></label>}
        <TimeControlPicker value={timeControl} onChange={(control) => useGameStore.getState().setTimeControl(control)} disabled={mode === 'online' || position.history.length > 0} />
      </div>
      <details className="board-theme-disclosure">
        <summary><span>🎨 Aparência do tabuleiro</span><small>{BOARD_THEMES[boardTheme].label}</small></summary>
        <BoardThemePicker />
      </details>
      <AccountPanel />
      <MultiplayerPanel onOpenFriends={onOpenFriends} />
      <div className="camera-controls">
        <span className="eyebrow">CÂMERA · LIVRE</span>
        <p className="camera-help">Arraste para orbitar · roda ou pinça para aproximar · botão direito para mover</p>
        <label className="toggle-row"><input type="checkbox" checked={autoInvert} onChange={() => useGameStore.getState().toggleAutoInvertCamera()} /><span>Virar o tabuleiro a cada turno</span></label>
        <label className="toggle-row"><input type="checkbox" checked={combat.skipFight} onChange={() => useGameStore.getState().toggleSkipFight()} /><span>Pular lutas automaticamente</span></label>
      </div>
      <MoveHistory />
      <section className="draw-actions">
        <span className="eyebrow">AÇÕES DA PARTIDA</span>
        <button className="subtle-button" disabled={terminal || stage !== 'IDLE_SELECTION' || (mode === 'online' && (!onlineConnected || !onlineReady || onlineDrawOfferBy === onlineColor))} onClick={() => useGameStore.getState().offerOrAcceptDraw()}>{mode === 'online' ? onlineDrawOfferBy && onlineDrawOfferBy !== onlineColor ? 'Aceitar empate' : onlineDrawOfferBy ? 'Empate oferecido' : 'Oferecer empate' : drawOffered ? 'Aceitar empate oferecido' : 'Oferecer empate'}</button>
        <div className="claim-row">
          <button className="subtle-button" disabled={terminal || stage !== 'IDLE_SELECTION' || !status.canClaimThreefold} onClick={() => useGameStore.getState().claimDraw('threefold')}>Reivindicar 3×</button>
          <button className="subtle-button" disabled={terminal || stage !== 'IDLE_SELECTION' || !status.canClaimFiftyMoves} onClick={() => useGameStore.getState().claimDraw('fifty')}>Regra dos 50</button>
        </div>
        <div className="utility-row">{mode !== 'online' && <button className="subtle-button" onClick={() => setFenOpen(true)}>FEN</button>}<button className="subtle-button" disabled={terminal || stage !== 'IDLE_SELECTION' || (mode === 'online' && (!onlineConnected || !onlineReady))} onClick={() => useGameStore.getState().resign()}>Desistir</button></div>
        <button className="primary-button new-game-button" disabled={mode === 'online'} onClick={() => useGameStore.getState().resetGame()}>{mode === 'online' ? 'Online · partida sincronizada' : <>Nova partida <span>↻</span></>}</button>
      </section>
      <p className="side-note">Regras oficiais · combate procedural · cross-play no navegador</p>
    </aside>
    <FenModal open={fenOpen} onClose={() => setFenOpen(false)} />
  </>;
}
