import { useGameStore } from '../store/useGameStore';
import type { PromotionPiece } from '../chess/types';

const options: Array<{ piece: PromotionPiece; label: string; glyph: string }> = [
  { piece: 'q', label: 'Rainha', glyph: '♛' }, { piece: 'r', label: 'Torre', glyph: '♜' },
  { piece: 'b', label: 'Bispo', glyph: '♝' }, { piece: 'n', label: 'Cavalo', glyph: '♞' },
];

export function PromotionModal() {
  const choices = useGameStore((state) => state.pendingPromotion);
  const choose = useGameStore((state) => state.choosePromotion);
  if (!choices) return null;
  const color = useGameStore.getState().position.turn;
  return <div className="modal-backdrop">
    <section className="dialog promotion-dialog" role="dialog" aria-modal="true" aria-labelledby="promotion-title">
      <span className="eyebrow">O PEÃO CHEGOU AO FIM DO CAMPO</span><h2 id="promotion-title">Escolha a promoção</h2>
      <div className="promotion-options">{options.map(({ piece, label, glyph }) => <button key={piece} className="promotion-choice" onClick={() => choose(piece)}>
        <span className={`promotion-glyph ${color === 'b' ? 'dark-piece' : ''}`}>{glyph}</span><span>{label}</span>
      </button>)}</div>
    </section>
  </div>;
}
