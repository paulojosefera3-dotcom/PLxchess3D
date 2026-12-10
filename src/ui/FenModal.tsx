import { useEffect, useState } from 'react';
import { toFen } from '../chess/fen';
import { useGameStore } from '../store/useGameStore';

export function FenModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const position = useGameStore((state) => state.position);
  const loadFen = useGameStore((state) => state.loadFen);
  const [text, setText] = useState(''); const [error, setError] = useState('');
  useEffect(() => { if (open) { setText(toFen(position)); setError(''); } }, [open, position]);
  if (!open) return null;
  const importPosition = () => {
    try { loadFen(text.trim()); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'FEN inválido.'); }
  };
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="dialog fen-dialog" role="dialog" aria-modal="true" aria-labelledby="fen-title">
      <button className="close-button" onClick={onClose} aria-label="Fechar">×</button>
      <span className="eyebrow">POSIÇÃO DE XADREZ</span><h2 id="fen-title">Importar / exportar FEN</h2>
      <p>Edite a notação FEN para carregar uma posição de teste ou copie a posição atual.</p>
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} spellCheck={false} aria-label="Notação FEN" />
      {error && <p className="error-message">{error}</p>}
      <div className="dialog-actions"><button className="subtle-button" onClick={() => void navigator.clipboard.writeText(text).catch(() => undefined)}>Copiar FEN</button><button className="primary-button" onClick={importPosition}>Carregar posição</button></div>
    </section>
  </div>;
}
