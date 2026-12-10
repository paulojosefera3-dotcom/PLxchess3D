import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Text } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Plane, Vector2, Vector3 } from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { getGameStatus, indexToSquare, squareToIndex } from '../chess/engine';
import type { Square } from '../chess/types';
import { ChessPiece3D } from './ChessPiece3D';
import { BOARD_THEMES, useLearningStore } from '../store/useLearningStore';
import { createBoardTexture, createZebraEdgeTexture } from './boardTexture';
import { boardDrag, clearBoardDrag } from './boardInteraction';
import { playChessSound, unlockChessAudio } from './chessAudio';
import { useReducedMotion } from './useReducedMotion';

const algebraic = (file: number, rank: number): Square => `${'abcdefgh'[file]}${rank + 1}` as Square;
const worldPosition = (file: number, rank: number, inverted: boolean): [number, number, number] => [inverted ? 3.5 - file : file - 3.5, 0.08, inverted ? rank - 3.5 : 3.5 - rank];
const squareAtWorldPosition = (x: number, z: number, inverted: boolean): Square | null => {
  const file = Math.floor(inverted ? 4 - x : x + 4);
  const rank = Math.floor(inverted ? z + 4 : 4 - z);
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? algebraic(file, rank) : null;
};

export function ChessBoard3D() {
  const { camera, gl, raycaster } = useThree();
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
  const pieceAnimation = useLearningStore((state) => state.pieceAnimation);
  const soundTheme = useLearningStore((state) => state.soundTheme);
  const reducedMotion = useReducedMotion();
  const [dragTarget, setDragTarget] = useState<Square | null>(null);
  const dragTargetRef = useRef<Square | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const dragPlane = useMemo(() => new Plane(new Vector3(0, 1, 0), -0.14), []);
  const pointerNdc = useMemo(() => new Vector2(), []);
  const pointerHit = useMemo(() => new Vector3(), []);
  const inverted = mode === 'local' && autoInvert && position.turn === 'b';
  const last = position.history.at(-1)?.move;
  const status = useMemo(() => getGameStatus(position), [position]);
  const previousHistoryLength = useRef(position.history.length);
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
  useEffect(() => () => {
    dragCleanupRef.current?.();
    clearBoardDrag();
    gl.domElement.style.cursor = '';
  }, [gl]);
  useEffect(() => {
    const previousLength = previousHistoryLength.current;
    previousHistoryLength.current = position.history.length;
    if (position.history.length <= previousLength) return;
    const san = position.history.at(-1)?.san ?? '';
    if (san.includes('x')) return;
    playChessSound(san.endsWith('#') ? 'check' : 'move', soundTheme);
  }, [position.history, soundTheme]);
  const updateDragPointer = (event: PointerEvent): Square | null => {
    const rect = gl.domElement.getBoundingClientRect();
    pointerNdc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);
    if (!raycaster.ray.intersectPlane(dragPlane, pointerHit)) return null;
    boardDrag.x = pointerHit.x;
    boardDrag.y = pointerHit.y;
    boardDrag.z = pointerHit.z;
    const nextTarget = squareAtWorldPosition(pointerHit.x, pointerHit.z, inverted);
    if (nextTarget !== dragTargetRef.current) {
      dragTargetRef.current = nextTarget;
      setDragTarget(nextTarget);
    }
    return nextTarget;
  };
  const beginPieceDrag = (square: Square, event: ThreeEvent<PointerEvent>) => {
    const nativeEvent = event.nativeEvent;
    if (nativeEvent.button !== 0 || combatStage !== 'IDLE_SELECTION') return;
    unlockChessAudio(soundTheme);
    const piece = useGameStore.getState().position.board[squareToIndex(square)];
    if (!piece) return;
    if (piece.color !== useGameStore.getState().position.turn) {
      selectSquare(square);
      return;
    }
    selectSquare(square);
    if (useGameStore.getState().selected !== square) return;
    dragCleanupRef.current?.();
    const [originX, , originZ] = worldPosition('abcdefgh'.indexOf(square[0]), Number(square[1]) - 1, inverted);
    boardDrag.active = true;
    boardDrag.from = square;
    boardDrag.originX = originX;
    boardDrag.originZ = originZ;
    boardDrag.x = originX;
    boardDrag.y = 0.14;
    boardDrag.z = originZ;
    dragTargetRef.current = square;
    setDragTarget(square);
    nativeEvent.preventDefault();
    try { gl.domElement.setPointerCapture(nativeEvent.pointerId); } catch { /* O navegador libera o gesto ao soltar. */ }
    gl.domElement.style.cursor = 'grabbing';

    const isThisPointer = (pointerEvent: PointerEvent) => pointerEvent.pointerId === nativeEvent.pointerId;
    const onMove = (pointerEvent: PointerEvent) => {
      if (!isThisPointer(pointerEvent)) return;
      pointerEvent.preventDefault();
      updateDragPointer(pointerEvent);
    };
    const onUp = (pointerEvent: PointerEvent) => {
      if (!isThisPointer(pointerEvent)) return;
      const destination = updateDragPointer(pointerEvent);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragCleanupRef.current = null;
      gl.domElement.style.cursor = 'grab';
      clearBoardDrag();
      dragTargetRef.current = null;
      setDragTarget(null);
      if (destination && destination !== square && useGameStore.getState().targets.includes(destination)) {
        useGameStore.getState().selectSquare(destination);
      }
    };
    const onCancel = (pointerEvent: PointerEvent) => {
      if (!isThisPointer(pointerEvent)) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragCleanupRef.current = null;
      gl.domElement.style.cursor = 'grab';
      clearBoardDrag();
      dragTargetRef.current = null;
      setDragTarget(null);
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      gl.domElement.style.cursor = '';
    };
  };
  const checkedKing = status.check ? indexToSquare(position.board.findIndex((piece) => piece?.type === 'k' && piece.color === position.turn)) : null;
  const squares = [];
  for (let rank = 0; rank < 8; rank += 1) for (let file = 0; file < 8; file += 1) {
    const square = algebraic(file, rank); const [x, , z] = worldPosition(file, rank, inverted);
    const isLight = (file + rank) % 2 === 1;
    const isSelected = selected === square; const isTarget = showLegalMoves && targets.includes(square);
    const isDragTarget = dragTarget === square;
    const isLast = highlightLastMove && (last?.from === square || last?.to === square);
    const isCheck = checkedKing === square;
    const piece = position.board[squareToIndex(square)];
    const moving = Boolean(piece && pendingMove?.from === square && combatStage === 'MOVING_PIECE');
    const moveTarget = moving && pendingMove ? worldPosition('abcdefgh'.indexOf(pendingMove.to[0]!), Number(pendingMove.to[1]) - 1, inverted) : null;
    const markerColor = isCheck ? '#fb4663' : isDragTarget ? targets.includes(square) ? '#85f3c5' : '#ff727d' : isSelected ? '#ffe28a' : isTarget ? (piece ? '#ff727d' : '#85f3c5') : '#f0bf67';
    squares.push(<group key={square} position={[x, 0, z]} onClick={(event) => { event.stopPropagation(); unlockChessAudio(soundTheme); selectSquare(square); }}>
      <mesh receiveShadow position={[0, -0.065, 0]}>
        <boxGeometry args={[0.98, 0.13, 0.98]} />
        <meshToonMaterial color={woodTextures ? '#ffffff' : isLight ? palette.light : palette.dark} map={woodTextures?.[isLight ? 'light' : 'dark']} />
      </mesh>
      {(isSelected || isTarget || isLast || isCheck || isDragTarget) && <mesh position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.91, 0.91]} />
        <meshBasicMaterial color={markerColor} transparent opacity={isCheck ? 0.42 : isDragTarget ? 0.4 : isSelected ? 0.38 : isTarget ? 0.28 : 0.16} depthWrite={false} />
      </mesh>}
      {(isTarget || isDragTarget) && !piece && <mesh position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.12, 20]} /><meshBasicMaterial color="#adffe0" transparent opacity={0.75} depthWrite={false} />
      </mesh>}
      {piece && <ChessPiece3D piece={piece} pieceTheme={pieceTheme} animationLevel={reducedMotion ? 'off' : pieceAnimation} square={square} position={[0, 0.035, 0]} moving={moving} moveOffset={moveTarget ? [moveTarget[0] - x, moveTarget[2] - z] : undefined} onClick={() => selectSquare(square)} onDragStart={(event) => beginPieceDrag(square, event)} />}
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
