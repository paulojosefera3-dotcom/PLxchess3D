import { useState } from 'react';
import { exportPgn } from '../chess/engine';
import { useGameStore } from '../store/useGameStore';

export function MoveHistory() {
  const history = useGameStore((state) => state.position.history);
  const position = useGameStore((state) => state.position);
  const resultText = useGameStore((state) => state.resultText);
  const [copied, setCopied] = useState(false);
  const pairs: Array<{ number: number; white?: string; black?: string }> = [];
  history.forEach((entry, index) => {
    if (index % 2 === 0) pairs.push({ number: Math.floor(index / 2) + 1, white: entry.san });
    else { const row = pairs[pairs.length - 1]; if (row) row.black = entry.san; }
  });
  const copyPgn = async () => {
    const result = resultText?.includes('Empate') ? '1/2-1/2' : resultText?.includes('brancas') ? '1-0' : resultText?.includes('pretas') ? '0-1' : undefined;
    try { await navigator.clipboard.writeText(exportPgn(position, result)); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { setCopied(false); }
  };
  return <section className="history-block">
    <div className="section-heading"><div><span className="eyebrow">REGISTRO DA PARTIDA</span><h3>Histórico SAN</h3></div><span className="move-count">{history.length} lances</span></div>
    <div className="history-table" aria-label="Histórico de lances">
      {pairs.length ? pairs.map((row) => <div className="history-row" key={row.number}>
        <span className="move-number">{row.number}.</span><span className="san-move">{row.white}</span><span className="san-move">{row.black ?? ''}</span>
      </div>) : <p className="empty-history">Os lances aparecerão aqui.</p>}
    </div>
    <button className="subtle-button pgn-button" onClick={() => void copyPgn()}>{copied ? 'PGN copiado' : 'Copiar PGN'}</button>
  </section>;
}
