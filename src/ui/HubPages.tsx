import { useMemo, useState, type ReactNode } from 'react';
import { chooseAiMove } from '../chess/ai';
import { makeMove } from '../chess/engine';
import { AccountPanel } from './AccountPanel';
import { AccountAccessPage } from './AccountAccessPage';
import { FriendsPage } from './FriendsPage';
import { MultiplayerPanel } from './MultiplayerPanel';
import { PlayerAvatar } from './PlayerAvatar';
import { useGameStore } from '../store/useGameStore';
import { BOARD_THEMES, useLearningStore } from '../store/useLearningStore';
import { useProfileStore } from '../auth/profileStore';
import type { AppPage, LocalGameMode } from './navigation';
import { getTimeControlPreset, type TimeControlSettings } from '../chess/timeControls';
import { TimeControlPicker } from './TimeControlPicker';

export const DAILY_PUZZLE = {
  id: 'daily-scholars-mate',
  title: 'Ataque ao rei',
  difficulty: 'Fácil · mate em 1',
  fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
  solution: { from: 'h5', to: 'f7' },
  hint: 'A dama e o bispo apontam para o peão f7. Procure um xeque que não possa ser capturado.',
};

const LESSONS = [
  { id: 'opening', title: 'Princípios de abertura', level: 'Iniciante', duration: '8 min', text: 'Controle o centro, desenvolva peças menores e proteja o rei antes de atacar.' },
  { id: 'forks', title: 'Garfo: dois alvos de uma vez', level: 'Tática', duration: '12 min', text: 'Cavalos e peões criam ataques duplos. Procure peças sem defesa e xeques intermediários.' },
  { id: 'pins', title: 'Cravadas e peças sobrecarregadas', level: 'Intermediário', duration: '14 min', text: 'Uma peça cravada não pode sair da linha sem expor algo mais valioso.' },
  { id: 'endgame', title: 'Rei e peão contra rei', level: 'Final', duration: '16 min', text: 'Use a oposição e a regra do quadrado para conduzir o peão à promoção.' },
];

interface HubPageProps {
  page: AppPage;
  navigate: (page: AppPage) => void;
  startGame: (mode: LocalGameMode, difficulty?: 'easy' | 'medium' | 'hard', time?: TimeControlSettings) => void;
  startPuzzle: (puzzleId: string) => void;
  gameView?: ReactNode;
}
type HubActions = Pick<HubPageProps, 'navigate' | 'startGame' | 'startPuzzle'>;

function MiniBoard({ fen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR' }: { fen?: string }) {
  const boardTheme = useLearningStore((state) => state.boardTheme);
  const palette = BOARD_THEMES[boardTheme];
  const glyphs: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
  const rows = fen.split(' ')[0]!.split('/');
  const cells = rows.flatMap((row, rank) => {
    const expanded: string[] = [];
    for (const token of row) if (/\d/.test(token)) expanded.push(...Array(Number(token)).fill('')); else expanded.push(token);
    return expanded.map((piece, file) => <span key={rank + '-' + file} style={{ backgroundColor: (rank + file) % 2 ? palette.dark : palette.light }} className={(rank + file) % 2 ? 'mini-square mini-dark' : 'mini-square'} data-piece={piece === piece.toUpperCase() ? 'white' : 'black'}>{piece ? glyphs[piece.toLowerCase()] : ''}</span>);
  });
  return <div className="mini-board" aria-label="Prévia de tabuleiro">{cells}</div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function HomePage({ navigate, startGame, startPuzzle }: HubActions) {
  const profile = useProfileStore((state) => state.profile);
  const planDays = useLearningStore((state) => state.completedPlanDays);
  const name = profile?.displayName ?? 'Enxadrista';
  return <div className="hub-page home-page">
    <section className="welcome-row"><div><span className="eyebrow">SUA ARENA</span><h1>Bom jogo, {name}.</h1><p>Escolha uma partida ou continue de onde parou.</p></div><button className="primary-button large-button" onClick={() => navigate('play')}>Escolher partida <span>→</span></button></section>
    <div className="home-grid">
      <section className="home-card quick-card"><div className="card-topline"><div><span className="eyebrow">PARTIDA RÁPIDA</span><h2>Jogue agora</h2></div><span className="card-icon">♟</span></div><p>Comece contra o bot com 10 minutos no relógio.</p><button className="primary-button full-button" onClick={() => startGame('ai', 'medium', getTimeControlPreset('rapid-10-0'))}>Jogar contra o bot</button><button className="subtle-button full-button" onClick={() => navigate('play')}>Mudar modo ou tempo</button></section>
      <section className="home-card puzzle-card"><div className="card-topline"><div><span className="eyebrow">DESAFIO DIÁRIO</span><h2>Resolva um problema</h2></div><span className="card-icon orange-icon">✣</span></div><MiniBoard fen={DAILY_PUZZLE.fen} /><p>Encontre o melhor lance na posição de hoje.</p><button className="primary-button full-button" onClick={() => startPuzzle('daily')}>Abrir problema</button></section>
      <section className="home-card lesson-card"><div className="card-topline"><div><span className="eyebrow">APRENDIZADO</span><h2>Continue seu plano</h2></div><span className="card-icon blue-icon">♜</span></div><div className="progress-line"><span style={{ width: `${Math.min(100, Math.round(planDays.length / 7 * 100))}%` }} /></div><p>{planDays.length} de 7 etapas concluídas.</p><button className="subtle-button full-button" onClick={() => navigate('learn')}>{planDays.length ? 'Continuar treino' : 'Começar treino'}</button></section>
    </div>
    <nav className="home-shortcuts" aria-label="Atalhos"><button onClick={() => navigate('friends')}><span>♧</span><strong>Amigos</strong><small>Desafie alguém</small></button><button onClick={() => navigate('stats')}><span>▥</span><strong>Estatísticas</strong><small>Veja seu progresso</small></button><button onClick={() => navigate('history')}><span>▤</span><strong>Histórico</strong><small>Revise partidas</small></button></nav>
  </div>;
}

function PlayPage({ navigate, startGame }: HubActions) {
  const timeControl = useGameStore((state) => state.timeControl);
  const currentMode = useGameStore((state) => state.mode);
  const setTimeControl = (control: TimeControlSettings) => useGameStore.getState().setTimeControl(control);
  return <div className="hub-page"><PageHeading eyebrow="JOGAR" title="Encontre sua próxima partida" description="Toda a experiência básica de xadrez continua gratuita." action={<button className="primary-button" onClick={() => startGame('local', 'medium', timeControl)}>Partida local</button>} />
    <section className="surface-card time-control-setup"><div><span className="eyebrow">RELÓGIO DA PARTIDA</span><h2>Escolha o seu ritmo</h2><p>Bullet, Blitz, Rápidas, Clássicas ou tempo personalizado. A escolha vale para partidas locais, bots e salas online.</p></div><TimeControlPicker value={timeControl} onChange={setTimeControl} disabled={currentMode === 'online'} /></section>
    <div className="play-grid"><section className="surface-card play-online"><div className="play-icon green-icon">♟</div><div><span className="eyebrow">CROSS-PLAY</span><h2>Jogar online</h2><p>Crie uma sala, entre com um código ou encontre um adversário.</p></div><MultiplayerPanel /></section>
      <section className="surface-card"><span className="eyebrow">ESCOLHA SEU OPONENTE</span><h2>Jogar com bots</h2><p>Partidas locais ilimitadas, sem assinatura.</p><div className="bot-list">{[
        { name: 'Batedor', level: 'Fácil', difficulty: 'easy' as const, color: '#81aa77' },
        { name: 'Estrategista', level: 'Médio', difficulty: 'medium' as const, color: '#d9b36d' },
        { name: 'Guardião', level: 'Difícil', difficulty: 'hard' as const, color: '#a58bca' },
      ].map((bot) => <div className="bot-row" key={bot.difficulty}><span className="bot-avatar" style={{ color: bot.color }}>♞</span><div><strong>{bot.name}</strong><small>{bot.level} · Minimax</small></div><button className="subtle-button" onClick={() => startGame('ai', bot.difficulty, timeControl)}>Jogar</button></div>)}</div></section>
      <section className="surface-card"><span className="eyebrow">TREINADOR</span><h2>Uma partida com orientação</h2><p>Receba uma meta simples para praticar tática e leitura de posição.</p><button className="subtle-button full-button" onClick={() => navigate('coach')}>Abrir treinador</button></section>
      <section className="surface-card"><span className="eyebrow">COM SEUS AMIGOS</span><h2>Jogar com um amigo</h2><p>Adicione contatos, veja quem está online e envie convites privados.</p><button className="subtle-button full-button" onClick={() => navigate('friends')}>Abrir lista de amigos</button></section>
    </div><div className="free-banner"><span>♞</span><p><strong>Xadrez sem barreiras.</strong> Partidas, treino, análise e personalização ficam disponíveis para todo mundo.</p></div>
  </div>;
}

function PuzzlesPage({ page, navigate, startPuzzle }: Pick<HubPageProps, 'page' | 'navigate' | 'startPuzzle'>) {
  const solved = useLearningStore((state) => state.solvedPuzzleIds);
  const today = new Date().toISOString().slice(0, 10);
  const dailyDone = useLearningStore((state) => state.dailySolvedDate === today);
  const modes: Array<{ page: AppPage; icon: string; title: string; subtitle: string }> = [
    { page: 'puzzles', icon: '✣', title: 'Problema diário', subtitle: 'Um desafio novo por dia' },
    { page: 'puzzleRush', icon: '⚡', title: 'Corrida de problemas', subtitle: 'Resolva o máximo em 3 minutos' },
    { page: 'puzzleBattle', icon: '⚔', title: 'Batalha de problemas', subtitle: 'Compare sua sequência com amigos' },
    { page: 'customPuzzles', icon: '▤', title: 'Problemas personalizados', subtitle: 'Estude posições importadas por FEN' },
  ];
  return <div className="hub-page"><PageHeading eyebrow="TÁTICA" title={page === 'puzzleRush' ? 'Corrida de problemas' : page === 'puzzleBattle' ? 'Batalha de problemas' : page === 'customPuzzles' ? 'Problemas personalizados' : 'Problemas'} description="Treine reconhecimento de padrões com posições legais do motor de xadrez." />
    <div className="puzzle-tabs">{modes.map((mode) => <button className={page === mode.page ? 'selected' : ''} key={mode.page} onClick={() => navigate(mode.page)}><span>{mode.icon}</span>{mode.title}</button>)}</div>
    {page === 'puzzles' ? <div className="puzzle-layout"><section className="surface-card daily-challenge"><div className="daily-map-top"><div><span className="eyebrow">HOJE · {dailyDone ? 'CONCLUÍDO' : '1 DESAFIO'}</span><h2>O caminho das táticas</h2><p>Ganhe pontos e avance etapa por etapa.</p></div><div className="puzzle-score">✣ <strong>{1100 + solved.length * 10}</strong><small>pontos</small></div></div><div className="puzzle-path"><div className="path-forest"><span>🌲</span><span>🌿</span><span>✦</span></div>{[1, 2, 3, 4, 5, 6, 7].map((level) => <button key={level} className={`path-node ${level === 1 ? 'path-current' : ''} ${level < 1 ? 'path-done' : ''}`} disabled={level !== 1} onClick={() => startPuzzle('daily')}>{level === 1 ? '♞' : level < 1 ? '✓' : level}</button>)}</div><div className="puzzle-path-caption"><span>Início</span><span>Garfo · Cravada · Mate</span><span>Final</span></div></section><aside className="surface-card daily-card"><MiniBoard fen={DAILY_PUZZLE.fen} /><span className="eyebrow">PROBLEMA DO DIA</span><h2>{DAILY_PUZZLE.title}</h2><p>{DAILY_PUZZLE.difficulty} · resolvido por jogadores PLxchess3D</p><button className="primary-button full-button" onClick={() => startPuzzle('daily')}>{dailyDone ? 'Tentar novamente' : 'Resolver agora'}</button></aside></div> : <div className="surface-card puzzle-mode-card"><span className="lock-icon">{page === 'puzzleRush' ? '⚡' : page === 'puzzleBattle' ? '⚔' : '▤'}</span><h2>{modes.find((mode) => mode.page === page)?.title}</h2><p>{page === 'puzzleBattle' ? 'Convide alguém para uma partida amigável e compare as táticas no tabuleiro.' : page === 'customPuzzles' ? 'Carregue qualquer posição usando FEN durante uma partida local.' : 'Treine sem limite: refaça o desafio e compare seu tempo com suas tentativas anteriores.'}</p><button className="primary-button" onClick={() => page === 'puzzleBattle' ? navigate('play') : page === 'customPuzzles' ? navigate('game') : startPuzzle('daily')}>{page === 'puzzleBattle' ? 'Encontrar um rival' : page === 'customPuzzles' ? 'Abrir tabuleiro' : 'Resolver desafio'}</button></div>}
  </div>;
}

function LearnPage({ navigate }: Pick<HubPageProps, 'navigate'>) {
  const done = useLearningStore((state) => state.completedLessons);
  const planDays = useLearningStore((state) => state.completedPlanDays);
  const completeLesson = useLearningStore((state) => state.completeLesson);
  const completePlanDay = useLearningStore((state) => state.completePlanDay);
  const [openLesson, setOpenLesson] = useState<string | null>(null);
  const selected = LESSONS.find((lesson) => lesson.id === openLesson);
  return <div className="hub-page"><PageHeading eyebrow="APRENDER" title="Um plano claro para melhorar" description="Aulas curtas, metas diárias e progresso salvo neste dispositivo." action={<button className="subtle-button" onClick={() => navigate('puzzles')}>Praticar tática ↗</button>} />
    <section className="surface-card plan-card"><div className="plan-card-heading"><div><span className="eyebrow">PLANO DE 7 DIAS · FUNDAMENTOS</span><h2>Construa bons hábitos de partida</h2><p>Uma etapa por dia. Você pode continuar quando quiser.</p></div><div className="plan-completion"><strong>{planDays.length}/7</strong><small>dias</small></div></div><div className="week-strip">{Array.from({ length: 7 }, (_, index) => <button key={index} className={`${planDays.includes(index + 1) ? 'day-done' : ''} ${index + 1 === Math.min(7, planDays.length + 1) ? 'day-current' : ''}`} onClick={() => completePlanDay(index + 1)}><small>DIA</small><strong>{index + 1}</strong><span>{planDays.includes(index + 1) ? '✓' : '○'}</span></button>)}</div><button className="primary-button" onClick={() => { const next = Math.min(7, planDays.length + 1); completePlanDay(next); setOpenLesson('opening'); }}>Começar próximo dia</button></section>
    <div className="section-title lesson-section-title"><div><span className="eyebrow">CAMINHOS DE APRENDIZADO</span><h2>Escolha uma aula</h2></div><span className="muted-copy">{done.length} concluídas</span></div><div className="lesson-grid">{LESSONS.map((lesson, index) => {
      return <article className="lesson-tile" key={lesson.id}><span className={`lesson-number lesson-tone-${index}`}>{done.includes(lesson.id) ? '✓' : String(index + 1).padStart(2, '0')}</span><span className="eyebrow">{lesson.level} · {lesson.duration}</span><h3>{lesson.title}</h3><p>{lesson.text}</p><button className="subtle-button" onClick={() => setOpenLesson(lesson.id)}>{done.includes(lesson.id) ? 'Revisar aula' : 'Iniciar aula'}</button></article>;
    })}</div>
    {selected && <div className="modal-backdrop" role="presentation"><section className="dialog lesson-dialog" role="dialog" aria-modal="true"><button className="close-button" onClick={() => setOpenLesson(null)}>×</button><span className="eyebrow">AULA · {selected.level}</span><h2>{selected.title}</h2><p>{selected.text}</p><div className="lesson-tip"><strong>Exercício rápido</strong><p>Antes de cada lance, confira xeques, capturas e ameaças. Compare duas opções legais antes de decidir.</p></div><button className="primary-button full-button" onClick={() => { completeLesson(selected.id); setOpenLesson(null); }}>Marcar aula concluída</button></section></div>}
  </div>;
}

function CoachPage({ navigate }: Pick<HubPageProps, 'navigate'>) {
  const position = useGameStore((state) => state.position);
  const [suggestion, setSuggestion] = useState<{ san: string; move: string; isCheck: boolean } | null>(null);
  const analyze = () => {
    const move = chooseAiMove(position, 'medium');
    if (!move) { setSuggestion({ san: 'Sem lance legal', move: '', isCheck: false }); return; }
    const next = makeMove(position, move);
    setSuggestion({ san: next.history.at(-1)?.san ?? `${move.from}–${move.to}`, move: `${move.from} → ${move.to}`, isCheck: Boolean(next.history.at(-1)?.san.match(/[+#]$/)) });
  };
  return <div className="hub-page"><PageHeading eyebrow="TREINADOR" title="Pense um lance à frente" description="Peça uma sugestão para a posição atual ou siga um exercício guiado." />
    <div className="coach-layout"><section className="surface-card coach-main"><span className="coach-emblem">♞</span><span className="eyebrow">TREINADOR PLxchess3D</span><h2>Qual é o plano nesta posição?</h2><p>Use o motor local para encontrar um lance legal, confira o SAN e teste a sugestão no tabuleiro. A ferramenta está disponível sem limite.</p>{suggestion && <div className="coach-answer"><small>SUGESTÃO DO MOTOR</small><strong>{suggestion.san}</strong><span>{suggestion.move}{suggestion.isCheck ? ' · xeque' : ''}</span></div>}<button className="primary-button" onClick={analyze}>{suggestion ? 'Analisar novamente' : 'Analisar lance sugerido'}</button></section><aside className="surface-card coach-side"><span className="eyebrow">SEU TREINO</span><h3>O que observar</h3><ul><li>Seu rei está seguro?</li><li>Há uma captura com ganho de material?</li><li>Alguma peça sua está sem defesa?</li></ul><button className="subtle-button full-button" onClick={() => navigate('learn')}>Abrir plano de aulas</button><button className="subtle-button full-button" onClick={() => navigate('puzzles')}>Treinar tática</button></aside></div>
  </div>;
}

function StatsPage({ navigate }: Pick<HubPageProps, 'navigate'>) {
  const profile = useProfileStore((state) => state.profile);
  const rating = profile?.stats.rating ?? 1200;
  const history = profile?.history ?? [];
  const values = [1100, 1130, 1110, 1180, 1160, 1210, 1190, rating];
  const points = values.map((value, index) => `${index * 34},${100 - (value - 1050) / 3}`).join(' ');
  return <div className="hub-page"><PageHeading eyebrow="ESTATÍSTICAS" title="Seu progresso, lance a lance" description="Resumo das partidas registradas no seu perfil." action={<button className="subtle-button" onClick={() => navigate('history')}>Abrir histórico</button>} />
    <div className="stats-overview"><section className="surface-card rating-card"><span className="eyebrow">RATING CLÁSSICO</span><div className="rating-big">{rating}</div><svg viewBox="0 0 238 112" role="img" aria-label="Gráfico de rating"><polyline points={points} fill="none" stroke="#8ad391" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" /><path d={`M ${points} L 238 112 L 0 112 Z`} fill="#79c88822" /></svg><small>Últimas sessões · estimativa local</small></section><section className="surface-card stat-numbers"><div><strong>{profile?.stats.wins ?? 0}</strong><small>VITÓRIAS</small></div><div><strong>{profile?.stats.losses ?? 0}</strong><small>DERROTAS</small></div><div><strong>{profile?.stats.draws ?? 0}</strong><small>EMPATES</small></div><div><strong>{history.length ? `${Math.round(history.filter((game) => game.result === 'win').length / history.length * 100)}%` : '—'}</strong><small>TAXA DE VITÓRIA</small></div></section></div><section className="surface-card stats-detail"><span className="eyebrow">ANÁLISE DO JOGADOR</span><h2>Seu balanço de partidas</h2><p>{history.length ? `${history.length} partidas registradas. Seu melhor próximo passo é revisar os lances que mudaram o resultado.` : 'Jogue algumas partidas para desbloquear seu panorama de desempenho.'}</p><button className="primary-button" onClick={() => navigate(history.length ? 'history' : 'play')}>{history.length ? 'Revisar partidas' : 'Começar a jogar'}</button></section>
  </div>;
}

function VariantsPage({ startGame }: Pick<HubPageProps, 'startGame'>) {
  return <div className="hub-page"><PageHeading eyebrow="LABORATÓRIO" title="Variantes e formatos" description="Partidas clássicas, bots e relógios estão disponíveis agora. Regras alternativas estão em desenvolvimento." />
    <div className="variant-grid"><article className="surface-card variant-card"><span>♟</span><h2>Clássico</h2><p>Regras FIDE, posição inicial padrão e partidas sem limite.</p><button className="primary-button" onClick={() => startGame('local')}>Jogar clássico</button></article>{[
      ['Chess960', 'Peças da primeira fileira em posição aleatória.'], ['Rei da colina', 'Leve seu rei ao centro do tabuleiro.'], ['Três xeques', 'Vença ao dar três xeques.'], ['Crazyhouse', 'Peças capturadas podem voltar ao tabuleiro.'],
    ].map(([title, text]) => <article className="surface-card variant-card variant-disabled" key={title}><span>◇</span><h2>{title}</h2><p>{text}</p><small>EM DESENVOLVIMENTO</small></article>)}</div>
  </div>;
}

function HistoryPage({ navigate }: Pick<HubPageProps, 'navigate'>) {
  const history = useProfileStore((state) => state.profile?.history ?? []);
  return <div className="hub-page"><PageHeading eyebrow="ARQUIVO" title="Histórico de partidas" description="Resultados online registrados no seu perfil." action={<button className="subtle-button" onClick={() => navigate('profile')}>Abrir perfil</button>} /><section className="surface-card game-history-list"><div className="history-heading"><span>ADVERSÁRIO</span><span>RESULTADO</span><span>RATING</span><span>DATA</span></div>{history.length ? history.map((entry) => <div className="history-entry" key={entry.id}><div><span className="history-opponent-avatar">♟</span><strong>{entry.opponent}</strong></div><span className={`history-result ${entry.result}`}>{entry.result === 'win' ? 'Vitória' : entry.result === 'loss' ? 'Derrota' : 'Empate'}</span><span>{entry.ratingBefore} → {entry.ratingAfter}</span><span>{new Date(entry.date).toLocaleDateString()}</span></div>) : <div className="empty-history-card"><span>♞</span><strong>Seu próximo jogo começa aqui</strong><p>As partidas online serão salvas no seu perfil.</p><button className="primary-button" onClick={() => navigate('play')}>Encontrar partida</button></div>}</section></div>;
}

function ProfilePage({ navigate }: Pick<HubPageProps, 'navigate'>) {
  const profile = useProfileStore((state) => state.profile);
  const [tab, setTab] = useState<'Visão geral' | 'Partidas' | 'Privacidade'>('Visão geral');
  const history = profile?.history ?? [];
  const wins = profile?.stats.wins ?? 0;
  const losses = profile?.stats.losses ?? 0;
  const draws = profile?.stats.draws ?? 0;
  const tabs = ['Visão geral', 'Partidas', 'Privacidade'] as const;

  return <div className="hub-page profile-page">
    <section className="surface-card profile-hero">
      <PlayerAvatar profile={profile} size="hero" />
      <div className="profile-hero-copy">
        <span className="eyebrow">PERFIL DO JOGADOR</span>
        <h1>{profile?.displayName ?? 'Seu perfil PLxchess3D'}</h1>
        <p>{profile ? '@' + profile.username + ' · ' + (profile.bio || 'Pronto para a próxima partida.') : 'Crie uma conta para guardar seu progresso e jogar online.'}</p>
        <div className="profile-meta"><span>{profile?.stats.rating ?? 1200} ELO</span><span>{wins} vitórias</span><span>{history.length} partidas</span></div>
      </div>
      <div className="profile-privacy-badge">{profile?.sharePublicProfile ? '◉ Perfil público' : '◉ Perfil privado'}</div>
    </section>
    <nav className="profile-tabs" aria-label="Seções do perfil">{tabs.map((label) => <button type="button" key={label} className={tab === label ? 'active' : ''} onClick={() => setTab(label)}>{label}</button>)}</nav>
    {tab === 'Visão geral' && <div className="profile-overview">
      <section className="profile-stat-grid">
        <article className="surface-card profile-stat-card"><span>♛</span><strong>{profile?.stats.rating ?? 1200}</strong><small>RATING</small></article>
        <article className="surface-card profile-stat-card"><span>⚔</span><strong>{wins}</strong><small>VITÓRIAS</small></article>
        <article className="surface-card profile-stat-card"><span>◇</span><strong>{draws}</strong><small>EMPATES</small></article>
        <article className="surface-card profile-stat-card"><span>♜</span><strong>{losses}</strong><small>DERROTAS</small></article>
      </section>
      <section className="profile-showcase">
        <article className="surface-card profile-showcase-card"><span className="eyebrow">TABULEIRO ATUAL</span><MiniBoard /><p>Escolha cores e conjuntos de peças em Configurações.</p></article>
        <article className="surface-card profile-showcase-card profile-bio-card"><span className="eyebrow">SOBRE MIM</span><h2>{profile?.displayName ?? 'Boas-vindas à arena'}</h2><p>{profile?.bio || 'Adicione uma bio curta e escolha se quer mostrar seu apelido e avatar aos adversários.'}</p><span className="profile-privacy-note">{profile?.sharePublicProfile ? 'Seu apelido e avatar podem aparecer nas partidas.' : 'Seus dados pessoais continuam privados.'}</span></article>
      </section>
      <section className="surface-card profile-progress"><div><span className="eyebrow">PROGRESSO</span><h2>Continue sua jornada</h2><p>Aulas e desafios ficam salvos neste navegador.</p></div><button className="primary-button" onClick={() => navigate('learn')}>Abrir treinamento</button></section>
    </div>}
    {tab === 'Partidas' && <section className="surface-card profile-match-list"><div className="section-title"><div><span className="eyebrow">ARQUIVO PESSOAL</span><h2>Partidas recentes</h2></div><span>{history.length} registradas</span></div>{history.length ? history.slice(0, 8).map((match) => <article className="profile-match-row" key={match.id}><span className={'match-result-mark ' + match.result}>{match.result === 'win' ? 'V' : match.result === 'loss' ? 'D' : 'E'}</span><strong>contra {match.opponent}</strong><span>{match.ratingBefore} → {match.ratingAfter}</span><time>{new Date(match.date).toLocaleDateString('pt-BR')}</time></article>) : <div className="empty-history-card"><span>♞</span><strong>Seu histórico começa com a próxima partida</strong><p>Jogue localmente, contra um bot ou convide alguém para uma sala.</p></div>}</section>}
    {tab === 'Privacidade' && <section className="surface-card profile-privacy-panel"><span className="eyebrow">CONTROLE DO PERFIL</span><h2>Você escolhe o que os rivais veem</h2><p>O nome de usuário, a bio, o rating e o histórico permanecem privados. Só o apelido e o avatar podem ser compartilhados quando você ativa essa opção.</p><strong>{profile?.sharePublicProfile ? 'Compartilhamento ativado' : 'Compartilhamento desativado'}</strong></section>}
    <section className="profile-editor"><div className="section-title"><div><span className="eyebrow">IDENTIDADE DO JOGADOR</span><h2>Conta, foto e privacidade</h2></div></div><AccountPanel /></section>
  </div>;
}
function SettingsPage() {
  const theme = useLearningStore((state) => state.boardTheme);
  const setTheme = useLearningStore((state) => state.setBoardTheme);
  const pieceTheme = useLearningStore((state) => state.pieceTheme);
  const setPieceTheme = useLearningStore((state) => state.setPieceTheme);
  const showCoordinates = useLearningStore((state) => state.showCoordinates);
  const showLegalMoves = useLearningStore((state) => state.showLegalMoves);
  const highlightLastMove = useLearningStore((state) => state.highlightLastMove);
  const opponentTheme = useLearningStore((state) => state.highlightOpponentTheme);
  const animations = useLearningStore((state) => state.resultAnimations);
  const pieceAnimation = useLearningStore((state) => state.pieceAnimation);
  const soundTheme = useLearningStore((state) => state.soundTheme);
  const setPreference = useLearningStore((state) => state.setPreference);
  const setAnimation = useLearningStore((state) => state.setPieceAnimation);
  const setSound = useLearningStore((state) => state.setSoundTheme);
  const pieceDescriptions = {
    classic: 'Mármore polido e obsidiana, com acabamento de xadrez escultórico.',
    napoleonic: 'Regalia imperial com dourado, azul e cavalo com bicórnio e pluma.',
    medieval: 'Detalhes de ferro, ouro antigo e joias inspiradas em reinos medievais.',
  };

  return <div className="hub-page">
    <PageHeading eyebrow="PREFERÊNCIAS" title="Personalize seu reino" description="Cores e conjuntos de peças ficam salvos neste navegador e podem ser trocados a qualquer momento." />
    <div className="settings-columns">
      <section className="surface-card appearance-settings">
        <span className="eyebrow">TABULEIRO E PEÇAS</span><h2>Aparência da arena</h2>
        <label className="setting-label">Conjunto de peças<select value={pieceTheme} onChange={(event) => setPieceTheme(event.target.value as typeof pieceTheme)}><option value="classic">Clássico esculpido</option><option value="napoleonic">Napoleônico · Cavalo de Napoleão</option><option value="medieval">Reinos medievais</option></select></label>
        <div className={'piece-set-preview piece-set-' + pieceTheme} aria-label={'Prévia do conjunto ' + pieceTheme}><span aria-hidden="true">♜ ♞ ♝ ♛ ♚ ♟</span><small>Marfim claro · obsidiana escura · detalhes do conjunto selecionado</small></div>
        <p className="appearance-description">{pieceDescriptions[pieceTheme]}</p>
        <label className="setting-label">Tema do tabuleiro<select value={theme} onChange={(event) => setTheme(event.target.value as keyof typeof BOARD_THEMES)}>{Object.entries(BOARD_THEMES).map(([id, board]) => <option value={id} key={id}>{board.label}</option>)}</select></label>
        <div className="board-theme-swatches">{Object.entries(BOARD_THEMES).map(([id, board]) => <button type="button" key={id} className={theme === id ? 'theme-swatch selected' : 'theme-swatch'} aria-label={board.label} title={board.label} onClick={() => setTheme(id as keyof typeof BOARD_THEMES)}><i style={{ background: board.light }} /><i style={{ background: board.dark }} /></button>)}</div>
        <SettingToggle label="Destacar o tema do adversário" checked={opponentTheme} onChange={(value) => setPreference('highlightOpponentTheme', value)} />
        <SettingToggle label="Animações de resultado" checked={animations} onChange={(value) => setPreference('resultAnimations', value)} />
        <SettingToggle label="Mostrar coordenadas do tabuleiro" checked={showCoordinates} onChange={(value) => setPreference('showCoordinates', value)} />
        <SettingToggle label="Destacar último lance" checked={highlightLastMove} onChange={(value) => setPreference('highlightLastMove', value)} />
        <SettingToggle label="Mostrar lances permitidos" checked={showLegalMoves} onChange={(value) => setPreference('showLegalMoves', value)} />
      </section>
      <section className="surface-card appearance-settings"><span className="eyebrow">MOVIMENTO E SOM</span><h2>Controles</h2>
        <label className="setting-label">Animação das peças<select value={pieceAnimation} onChange={(event) => setAnimation(event.target.value as typeof pieceAnimation)}><option value="off">Desligada</option><option value="low">Suave</option><option value="medium">Média · padrão</option><option value="high">Cinemática</option></select></label>
        <label className="setting-label">Tema de som<select value={soundTheme} onChange={(event) => setSound(event.target.value as typeof soundTheme)}><option value="classic">Clássico</option><option value="soft">Suave</option><option value="off">Desligado</option></select></label>
        <SettingToggle label="Reproduzir sons de lance" checked={soundTheme !== 'off'} onChange={(value) => setSound(value ? 'classic' : 'off')} />
        <p className="muted-copy">Arraste para girar a câmera, use roda/pinça para zoom e botão direito para deslocar a visão.</p>
      </section>
    </div>
  </div>;
}
function SettingToggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <label className="setting-toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} /></label>;
}

export function HubPage({ page, navigate, startGame, startPuzzle, gameView }: HubPageProps) {
  const profile = useProfileStore((state) => state.profile);
  const content = useMemo(() => {
    switch (page) {
      case 'game': return gameView ?? <HomePage navigate={navigate} startGame={startGame} startPuzzle={startPuzzle} />;
      case 'home': return <HomePage navigate={navigate} startGame={startGame} startPuzzle={startPuzzle} />;
      case 'play': return <PlayPage navigate={navigate} startGame={startGame} startPuzzle={startPuzzle} />;
      case 'puzzles': case 'puzzleRush': case 'puzzleBattle': case 'customPuzzles': return <PuzzlesPage page={page} navigate={navigate} startPuzzle={startPuzzle} />;
      case 'learn': return <LearnPage navigate={navigate} />;
      case 'coach': return <CoachPage navigate={navigate} />;
      case 'stats': return <StatsPage navigate={navigate} />;
      case 'login': return <AccountAccessPage mode="login" navigate={navigate} />;
      case 'register': return <AccountAccessPage mode="register" navigate={navigate} />;
      case 'friends': return <FriendsPage navigate={navigate} />;
      case 'variants': return <VariantsPage startGame={startGame} />;
      case 'history': return <HistoryPage navigate={navigate} />;
      case 'profile': return <ProfilePage navigate={navigate} />;
      case 'settings': return <SettingsPage />;
      default: return <HomePage navigate={navigate} startGame={startGame} startPuzzle={startPuzzle} />;
    }
  }, [page, navigate, startGame, startPuzzle, gameView]);
  return <div className="app-layout"><aside className="main-sidebar"><button className="sidebar-brand" onClick={() => navigate('home')}><span>♞</span><strong>PLxchess3D</strong></button><nav className="primary-nav" aria-label="Navegação principal">{[
    ['home', '⌂', 'Início'], ['play', '♟', 'Jogar'], ['puzzles', '✣', 'Problemas'], ['learn', '▰', 'Aprender'],
  ].map(([id, icon, label]) => <button className={page === id || (id === 'puzzles' && ['puzzleRush', 'puzzleBattle', 'customPuzzles'].includes(page)) ? 'nav-active' : ''} key={id} onClick={() => navigate(id as AppPage)}><span>{icon}</span>{label}</button>)}<div className="nav-divider" /><span className="nav-caption">TREINE E EXPLORE</span>{[
    ['coach', '♞', 'Treinador'], ['stats', '▥', 'Estatísticas'], ['friends', '♧', 'Amigos'], ['variants', '◇', 'Variantes'], ['history', '▤', 'Histórico'],
  ].map(([id, icon, label]) => <button className={page === id ? 'nav-active' : ''} key={id} onClick={() => navigate(id as AppPage)}><span>{icon}</span>{label}</button>)}<div className="nav-divider" /><button className={page === 'settings' ? 'nav-active' : ''} onClick={() => navigate('settings')}><span>⚙</span>Configurações</button></nav><button className="sidebar-player" onClick={() => navigate(profile ? 'profile' : 'login')}><span className="sidebar-avatar">{profile?.avatar.startsWith('data:image/') ? <img src={profile.avatar} alt="" /> : '♞'}</span><span><strong>{profile?.displayName ?? 'Entrar'}</strong><small>{profile ? `@${profile.username}` : 'Criar conta'}</small></span></button></aside>
    <div className="app-main"><header className="hub-topbar"><span className="top-caption">ESTRATÉGIA · HONRA · AÇO</span><div className="topbar-right"><span className="streak-pill">✦ Série de treino <strong>{useLearningStore.getState().completedPlanDays.length} dias</strong></span><button className="topbar-profile" onClick={() => navigate(profile ? 'profile' : 'login')}>{profile?.displayName ?? 'Entrar'}</button></div></header><main className={`hub-content ${page === 'game' ? 'game-content' : ''}`}>{content}</main></div>
  </div>;
}
