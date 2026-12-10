import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { HudOverlay } from './ui/HudOverlay';
import { PromotionModal } from './ui/PromotionModal';
import { OnlineBridge } from './net/OnlineBridge';
import { useMultiplayerStore } from './net/multiplayerStore';
import { useGameStore } from './store/useGameStore';
import { useLearningStore } from './store/useLearningStore';
import { HubPage, DAILY_PUZZLE } from './ui/HubPages';
import type { AppPage, LocalGameMode } from './ui/navigation';
import { NO_TIME_CONTROL, type TimeControlSettings } from './chess/timeControls';
import { FirstLoginExperienceModal } from './auth/FirstLoginExperienceModal';
import { FriendChallengeInbox } from './ui/FriendChallengeInbox';

const SceneCanvas = lazy(() => import('./scene/SceneCanvas').then((module) => ({ default: module.SceneCanvas })));

export default function App() {
  const [page, setPage] = useState<AppPage>('home');
  const [activePuzzle, setActivePuzzle] = useState<string | null>(null);
  const [puzzleNotice, setPuzzleNotice] = useState('');
  const [storageNotice, setStorageNotice] = useState('');
  const status = useMultiplayerStore((state) => state.status);
  const position = useGameStore((state) => state.position);
  const mode = useGameStore((state) => state.mode);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const controller = new AbortController();
    void fetch('/api/health', { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      const health = await response.json() as { storage?: { durable?: boolean; ready?: boolean } };
      if (!response.ok || health.storage?.ready === false) setStorageNotice('O armazenamento de contas está indisponível. Aguarde antes de entrar ou criar conta.');
      else if (!health.storage?.durable) setStorageNotice('Aviso: contas online estão em armazenamento temporário e podem ser apagadas quando o servidor reiniciar.');
    }).catch(() => { /* Offline/loading states are already shown by the multiplayer connection status. */ });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (status === 'playing') setPage('game');
  }, [status]);

  useEffect(() => {
    if (!activePuzzle || position.history.length === 0) return;
    const last = position.history.at(-1)?.move;
    const solved = last?.from === DAILY_PUZZLE.solution.from && last.to === DAILY_PUZZLE.solution.to;
    if (solved) {
      useLearningStore.getState().solvePuzzle(activePuzzle, true);
      setPuzzleNotice('Correto: xeque-mate! Problema concluído.');
    } else setPuzzleNotice('Esse lance não resolve o problema. Tente outra ideia.');
  }, [activePuzzle, position.history]);

  const navigate = useCallback((next: AppPage) => setPage(next), []);
  const startGame = useCallback((nextMode: LocalGameMode, difficulty: 'easy' | 'medium' | 'hard' = 'medium', time: TimeControlSettings = NO_TIME_CONTROL) => {
    const game = useGameStore.getState();
    game.setMode(nextMode);
    game.setDifficulty(difficulty);
    game.setTimeControl(time);
    game.resetGame();
    setActivePuzzle(null);
    setPuzzleNotice('');
    setPage('game');
  }, []);
  const startPuzzle = useCallback((_puzzleId: string) => {
    const game = useGameStore.getState();
    game.setMode('local');
    game.setTimeControl(NO_TIME_CONTROL);
    game.loadFen(DAILY_PUZZLE.fen);
    setActivePuzzle(DAILY_PUZZLE.id);
    setPuzzleNotice(DAILY_PUZZLE.hint);
    setPage('game');
  }, []);

  const gameView = <div className="game-shell">
    <div className="game-toolbar"><button className="subtle-button" onClick={() => setPage('play')}>← Voltar ao lobby</button><span>{activePuzzle ? 'PROBLEMA DO DIA' : mode === 'online' ? 'PARTIDA ONLINE' : mode === 'ai' ? 'PARTIDA CONTRA BOT' : 'PARTIDA LOCAL'}</span><span className="fixed-camera-label">◉ Câmera livre · arraste para girar</span></div>
    {activePuzzle && <div className={`puzzle-live-note ${puzzleNotice.startsWith('Correto') ? 'puzzle-solved' : puzzleNotice.startsWith('Esse lance') ? 'puzzle-wrong' : ''}`}><span>{puzzleNotice.startsWith('Correto') ? '✓' : '✦'}</span><p>{puzzleNotice}</p>{puzzleNotice.startsWith('Esse lance') && <button className="text-button" onClick={() => startPuzzle(activePuzzle)}>Tentar de novo</button>}</div>}
    <main className="workspace"><section className="arena-area" aria-label="Tabuleiro de xadrez tridimensional"><Suspense fallback={<div className="scene-loading" role="status">Preparando o tabuleiro 3D…</div>}><SceneCanvas /></Suspense></section><HudOverlay onOpenFriends={() => setPage('friends')} /></main>
  </div>;

  return <div className="app-shell">
    {storageNotice && <aside className="storage-notice" role="status"><span>{storageNotice}</span><button type="button" aria-label="Fechar aviso" onClick={() => setStorageNotice('')}>×</button></aside>}
    <HubPage page={page} navigate={navigate} startGame={startGame} startPuzzle={startPuzzle} gameView={gameView} />
    <PromotionModal />
    <FirstLoginExperienceModal />
    <FriendChallengeInbox />
    <OnlineBridge />
  </div>;
}
