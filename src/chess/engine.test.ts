import { describe, expect, it } from 'vitest';
import { createInitialPosition, exportPgn, getGameStatus, getLegalMoves, isInsufficientMaterial, makeMove } from './engine';
import { fromFen, toFen } from './fen';

const hasMove = (fen: string, from: string, to: string, promotion?: string) => getLegalMoves(fromFen(fen)).some((move) => move.from === from && move.to === to && move.promotion === promotion);

describe('motor de xadrez', () => {
  it('permite roque curto e longo quando as condições são atendidas', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(hasMove(fen, 'e1', 'g1')).toBe(true);
    expect(hasMove(fen, 'e1', 'c1')).toBe(true);
  });

  it('impede roque através de uma casa atacada e depois de perder direitos', () => {
    expect(hasMove('r3kr1r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1', 'g1')).toBe(false);
    let position = fromFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    position = makeMove(position, { from: 'h1', to: 'h2' });
    position = makeMove(position, { from: 'a8', to: 'a7' });
    position = makeMove(position, { from: 'h2', to: 'h1' });
    position = makeMove(position, { from: 'a7', to: 'a8' });
    expect(getLegalMoves(position).some((move) => move.from === 'e1' && move.to === 'g1')).toBe(false);
  });

  it('executa en passant e remove o peão capturado', () => {
    let position = fromFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    position = makeMove(position, { from: 'e5', to: 'd6' });
    expect(position.board[43]).toEqual({ type: 'p', color: 'w' });
    expect(position.board[35]).toBeNull();
    expect(position.history.at(-1)?.san).toBe('exd6');
  });

  it('rejeita en passant que abriria um ataque horizontal ao próprio rei', () => {
    expect(hasMove('4k3/8/8/r4PpK/8/8/8/8 w - g6 0 1', 'f5', 'g6')).toBe(false);
  });

  it('gera as quatro promoções obrigatórias e registra a promoção em SAN', () => {
    const fen = '4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
    const promotions = getLegalMoves(fromFen(fen)).filter((move) => move.from === 'a7' && move.to === 'a8');
    expect(promotions.map((move) => move.promotion).sort()).toEqual(['b', 'n', 'q', 'r']);
    const position = makeMove(fromFen(fen), { from: 'a7', to: 'a8', promotion: 'n' });
    expect(position.board[56]).toEqual({ type: 'n', color: 'w' });
    expect(position.history.at(-1)?.san).toBe('a8=N');
  });

  it('desambigua SAN por coluna e fileira e inclui xeque no sufixo', () => {
    const knights = fromFen('4k3/8/8/8/8/5N2/8/1N2K3 w - - 0 1');
    expect(makeMove(knights, { from: 'b1', to: 'd2' }).history.at(-1)?.san).toBe('Nbd2');
    const rooks = fromFen('4R3/7k/8/8/8/8/8/K3R3 w - - 0 1');
    expect(makeMove(rooks, { from: 'e8', to: 'e2' }).history.at(-1)?.san).toBe('R8e2');
    const check = makeMove(fromFen('8/7k/8/8/8/8/4R3/4K3 w - - 0 1'), { from: 'e2', to: 'e7' });
    expect(check.history.at(-1)?.san).toBe('Re7+');
  });

  it('não permite que uma peça cravada exponha o rei', () => {
    expect(hasMove('k3r3/8/8/8/8/8/4R3/4K3 w - - 0 1', 'e2', 'd2')).toBe(false);
  });

  it('reconhece xeque-mate, afogamento e os empates por material', () => {
    let mate = createInitialPosition();
    for (const [from, to] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) mate = makeMove(mate, { from: from as never, to: to as never });
    expect(mate.history.at(-1)?.san).toBe('Qh4#');
    expect(getGameStatus(mate).result).toBe('checkmate');
    expect(getGameStatus(fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).result).toBe('stalemate');
    expect(isInsufficientMaterial(fromFen('7k/8/6K1/8/8/8/8/8 w - - 0 1'))).toBe(true);
    expect(isInsufficientMaterial(fromFen('7k/8/5bK1/8/8/8/8/8 w - - 0 1'))).toBe(true);
    expect(isInsufficientMaterial(fromFen('7k/8/5nK1/8/8/8/8/8 w - - 0 1'))).toBe(true);
    expect(isInsufficientMaterial(fromFen('7k/8/6bK/8/8/8/2B5/8 w - - 0 1'))).toBe(true);
  });

  it('detecta repetição tripla e os limites de 50/75 lances', () => {
    let position = createInitialPosition();
    const cycle = [['g1', 'f3'], ['g8', 'f6'], ['f3', 'g1'], ['f6', 'g8']];
    for (let repeat = 0; repeat < 2; repeat += 1) for (const [from, to] of cycle) position = makeMove(position, { from: from as never, to: to as never });
    expect(getGameStatus(position).canClaimThreefold).toBe(true);
    for (let repeat = 0; repeat < 2; repeat += 1) for (const [from, to] of cycle) position = makeMove(position, { from: from as never, to: to as never });
    expect(getGameStatus(position).result).toBe('fivefold');
    const fifty = fromFen('4k3/8/8/8/8/8/8/4K3 w - - 100 51');
    expect(getGameStatus(fifty).canClaimFiftyMoves).toBe(true);
    const seventyFive = fromFen('4k3/8/8/8/8/8/8/4K3 w - - 150 76');
    expect(getGameStatus(seventyFive).result).toBe('seventyFiveMoves');
  });

  it('importa e exporta FEN sem alterar a posição', () => {
    const position = createInitialPosition();
    expect(toFen(fromFen(toFen(position)))).toBe(toFen(position));
    const afterDoublePawnMove = makeMove(position, { from: 'e2', to: 'e4' });
    expect(toFen(fromFen(toFen(afterDoublePawnMove)))).toBe(toFen(afterDoublePawnMove));
    expect(() => fromFen('FEN inválido')).toThrow();
    expect(exportPgn(fromFen('4k3/8/8/8/8/8/8/4K3 w - - 0 1'))).toContain('[SetUp "1"]');
  });

  it('rejeita fileiras FEN com casas excedentes, contadores malformados e reis adjacentes', () => {
    expect(() => fromFen('81/7k/8/8/8/8/8/4K3 w - - 0 1')).toThrow(/mais de oito casas/);
    expect(() => fromFen('4k3/8/8/8/8/8/8/4K3 w - - 1e2 1')).toThrow(/Contadores FEN/);
    expect(() => fromFen('8/8/8/8/8/8/4k3/4K3 w - - 0 1')).toThrow(/adjacentes/);
  });

  it('rejeita direitos de roque e casas en passant incompatíveis com o tabuleiro', () => {
    expect(() => fromFen('4k3/8/8/8/8/8/8/4K3 w K - 0 1')).toThrow(/roque curto/);
    expect(() => fromFen('4k3/8/8/8/8/8/8/4K3 w - e6 0 1')).toThrow(/en passant/);
    expect(() => fromFen('4k3/8/8/8/8/8/8/4K3 w KK - 0 1')).toThrow(/roque/);
  });
});
