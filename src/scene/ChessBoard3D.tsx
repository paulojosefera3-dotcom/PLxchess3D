import { Suspense, useEffect, useMemo } from 'react';
import { Text } from '@react-three/drei';
import { useGameStore } from '../store/useGameStore';
import { getGameStatus, indexToSquare, squareToIndex } from '../chess/engine';
import type { Square } from '../chess/types';
import { ChessPiece3D } from './ChessPiece3D';
import { BOARD_THEMES, useLearningStore } from '../store/useLearningStore';
import { createBoardTexture, createZebraEdgeTexture } from './boardTexture';

const algebraic = (file: number, rank: number): Square => `${'abcdefgh'[file]}${rank + 1}` as Square;
const worldPosition = (file: number, rank: number, inverted: boolean): [number, number, number] => [inverted ? 3.5 - file : file - 3.5, 0.08, inverted ? rank - 3.5 : 3.5 - rank];

export function ChessBoard3D() {
  const position = useGameStore((state) => state.position);
  const selected = useGameStore((state) => state.selected);
  const targets = useGameStore((state) => state.targets);
  const pendingMove = useGameStore((state) => state.pendingMove);
  const combatStage = useGameStore((state) => state.combat.stage);
  const selectSquare = useGameStore((state) => state.selectSquare);
  const mode = useGameStore((state) => state.mode);
  const autoInvert = useGameStore((state) => state.autoInvertCamera);
  const boardTheme = useLearningStore((state) => state.boardTheme);
  const pieceTheme = useLearningStore((state) => state.pieceTheme);
  const showCoordinates = useLearningStore((state) => state.showCoordinates);
  const showLegalMoves = useLearningStore((state) => state.showLegalMoves);
  const highlightLastMove = useLearningStore((state) => state.highlightLastMove);
  const inverted = mode === 'local' && autoInvert && position.turn === 'b';
  const last = position.history.at(-1)?.move;
  const status = useMemo(() => getGameStatus(position), [position]);
  const palette = BOARD_THEMES[boardTheme];
  const woodTextures = useMemo(() => palette.texture ? {
    light: createBoardTexture(palette.texture, palette.light),
    dark: createBoardTexture(palette.texture, palette.dark),
  } : null, [palette]);
  const zebraEdgeTexture = useMemo(() => palette.edgePattern === 'zebra' ? createZebraEdgeTexture() : null, [palette]);
  useEffect(() => () => {
    woodTextures?.light.dispose();
    woodTextures?.dark.dispose();
    zebraEdgeTexture?.dispose();
  }, [woodTextures, zebraEdgeTexture]);
  const checkedKing = status.check ? indexToSquare(position.board.findIndex((piece) => piece?.type === 'k' && piece.color === position.turn)) : null;
  const squares = [];
  for (let rank = 0; rank < 8; rank += 1) for (let file = 0; file < 8; file += 1) {
    const square = algebraic(file, rank); const [x, , z] = worldPosition(file, rank, inverted);
    const isLight = (file + rank) % 2 === 1;
    const isSelected = selected === square; const isTarget = showLegalMoves && targets.includes(square);
    const isLast = highlightLastMove && (last?.from === square || last?.to === square);
    const isCheck = checkedKing === square;
    const piece = position.board[squareToIndex(square)];
    const moving = Boolean(piece && pendingMove?.from === square && combatStage === 'MOVING_PIECE');
    const moveTarget = moving && pendingMove ? worldPosition('abcdefgh'.indexOf(pendingMove.to[0]!), Number(pendingMove.to[1]) - 1, inverted) : null;
    const markerColor = isCheck ? '#fb4663' : isSelected ? '#ffe28a' : isTarget ? (piece ? '#ff727d' : '#85f3c5') : '#f0bf67';
    squares.push(<group key={square} position={[x, 0, z]} onClick={(event) => { event.stopPropagation(); selectSquare(square); }}>
      <mesh receiveShadow position={[0, -0.065, 0]}>
        <boxGeometry args={[0.98, 0.13, 0.98]} />
        <meshToonMaterial color={woodTextures ? '#ffffff' : isLight ? palette.light : palette.dark} map={woodTextures?.[isLight ? 'light' : 'dark']} />
      </mesh>
      {(isSelected || isTarget || isLast || isCheck) && <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.91, 0.91]} />
        <meshBasicMaterial color={markerColor} transparent opacity={isCheck ? 0.42 : isSelected ? 0.38 : isTarget ? 0.28 : 0.16} depthWrite={false} />
      </mesh>}
      {isTarget && !piece && <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.12, 20]} /><meshBasicMaterial color="#adffe0" transparent opacity={0.75} depthWrite={false} />
      </mesh>}
      {piece && <ChessPiece3D piece={piece} pieceTheme={pieceTheme} position={[0, 0.035, 0]} moving={moving} moveOffset={moveTarget ? [moveTarget[0] - x, moveTarget[2] - z] : undefined} onClick={() => selectSquare(square)} />}
    </group>);
  }

  return <group>
    <mesh position={[0, -0.23, 0]} receiveShadow castShadow>
      <boxGeometry args={[9.15, 0.28, 9.15]} /><meshToonMaterial color={palette.frame} />
    </mesh>
    <mesh position={[0, -0.405, 0]} receiveShadow>
      <boxGeometry args={[9.45, 0.12, 9.45]} /><meshToonMaterial color={zebraEdgeTexture ? '#ffffff' : palette.edge} map={zebraEdgeTexture ?? undefined} />
    </mesh>
    {squares}
    {showCoordinates && <Suspense fallback={null}>{Array.from({ length: 8 }, (_, offset) => {
      const file = inverted ? 7 - offset : offset;
      const rank = inverted ? 7 - offset : offset;
      const x = (inverted ? 3.5 - file : file - 3.5);
      const z = (inverted ? rank - 3.5 : 3.5 - rank);
      return <group key={`coords-${offset}`}>
        <Text font="/fonts/kenpixel.ttf" position={[x, 0.01, 4.2]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.2} color="#cdb68d" anchorX="center" anchorY="middle">{'abcdefgh'[file]}</Text>
        <Text font="/fonts/kenpixel.ttf" position={[-4.2, 0.01, z]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.2} color="#cdb68d" anchorX="center" anchorY="middle">{String(rank + 1)}</Text>
      </group>;
    })}</Suspense>}
    <mesh position={[0, -0.5, 0]}>
      <cylinderGeometry args={[5.05, 5.3, 0.18, 64]} /><meshToonMaterial color={palette.frame} />
    </mesh>
  </group>;
}
