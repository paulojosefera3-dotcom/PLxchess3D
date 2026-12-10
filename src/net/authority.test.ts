import { describe, expect, it } from 'vitest';
import { createInitialPosition } from '../chess/engine';
import { fromFen } from '../chess/fen';
import { authorizeMove } from './authority';

describe('multiplayer move authority', () => {
  it('accepts a legal move from the player whose turn it is', () => {
    expect(authorizeMove(createInitialPosition(), 'w', { from: 'e2', to: 'e4' })).toEqual({ from: 'e2', to: 'e4' });
  });

  it('rejects out-of-turn and illegal moves', () => {
    const position = createInitialPosition();
    expect(authorizeMove(position, 'b', { from: 'e7', to: 'e5' })).toBeNull();
    expect(authorizeMove(position, 'w', { from: 'e2', to: 'e5' })).toBeNull();
  });

  it('requires an explicit legal promotion choice', () => {
    const position = fromFen('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(authorizeMove(position, 'w', { from: 'a7', to: 'a8' })).toBeNull();
    expect(authorizeMove(position, 'w', { from: 'a7', to: 'a8', promotion: 'n' })).toEqual({ from: 'a7', to: 'a8', promotion: 'n' });
  });
});
