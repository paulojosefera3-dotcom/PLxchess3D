import { Suspense, useEffect, useRef, useState } from 'react';
import { Clone, useAnimations, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Piece, Square } from '../chess/types';
import type { CombatStage } from '../combat/types';
import type { PieceTheme } from '../store/useLearningStore';
import { combatTimeline } from '../combat/timeline';
import { NativeChessPiece } from './pieces/NativeChessPiece';

interface ChessPiece3DProps {
  piece: Piece;
  pieceTheme?: PieceTheme;
  square?: Square;
  position: [number, number, number];
  onClick?: () => void;
  combatRole?: 'attacker' | 'defender';
  combatStage?: CombatStage;
  combatDuration?: number;
  combatImpactMs?: number;
  moving?: boolean;
  moveOffset?: [number, number];
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const easeInCubic = (value: number): number => value * value * value;
const easeOutCubic = (value: number): number => 1 - (1 - value) ** 3;
const smoothStep = (value: number): number => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

function strikeAt(elapsed: number, windup: number, travel: number, hold: number, recovery: number, reach: number): number {
  if (elapsed < windup) return -0.28 * easeOutCubic(clamp01(elapsed / Math.max(1, windup)));
  if (elapsed < windup + travel) return -0.28 + (reach + 0.28) * easeInCubic(clamp01((elapsed - windup) / travel));
  if (elapsed < windup + travel + hold) return reach;
  if (elapsed < windup + travel + hold + recovery) return reach * (1 - easeOutCubic(clamp01((elapsed - windup - travel - hold) / recovery)));
  return 0;
}

function animateCombatRoot(group: THREE.Group, props: ChessPiece3DProps, scaleBase: number): void {
  const { piece, position, combatRole, combatStage: stage, combatDuration = 1900, combatImpactMs = 600 } = props;
  if (!combatRole || !stage?.startsWith('COMBAT_')) {
    group.position.set(...position);
    group.rotation.set(0, 0, 0);
    group.scale.setScalar(scaleBase);
    return;
  }

  const elapsed = combatTimeline.elapsedMs;
  const phase = clamp01(elapsed / combatDuration);
  group.rotation.set(0, 0, 0);
  group.scale.setScalar(scaleBase);

  if (stage === 'COMBAT_INTRO') {
    const anticipation = smoothStep(elapsed / 430);
    const breath = Math.sin(elapsed * 0.009);
    const brace = combatRole === 'attacker' ? -1 : 1;
    group.position.set(position[0] + brace * anticipation * 0.13, position[1] + Math.max(0, breath) * 0.045, position[2] + breath * 0.025);
    group.rotation.z = combatRole === 'attacker' ? -anticipation * 0.12 : anticipation * 0.08;
    group.rotation.y = breath * 0.035;
    group.scale.setScalar(scaleBase * (1 + anticipation * 0.018));
    return;
  }

  if (combatRole === 'attacker' && stage === 'COMBAT_CLASH') {
    let reach = 0;
    let lift = 0;
    let side = 0;
    const impact = combatImpactMs;
    switch (piece.type) {
      case 'p':
        reach = strikeAt(elapsed, 150, 175, 105, 360, 1.18);
        group.rotation.z = -0.08 - Math.max(0, reach) * 0.055;
        group.rotation.y = Math.sin(elapsed * 0.027) * 0.035;
        break;
      case 'n': {
        reach = strikeAt(elapsed, 135, 140, 110, 420, 1.72);
        const jumpT = clamp01(elapsed / 465);
        lift = elapsed < 465 ? Math.sin(jumpT * Math.PI) * 0.43 : Math.max(0, 0.2 * (1 - easeOutCubic(clamp01((elapsed - 465) / 155))));
        group.rotation.z = elapsed < impact ? -0.28 + easeOutCubic(clamp01(elapsed / impact)) * 0.42 : 0.14;
        group.rotation.y = Math.sin(clamp01(elapsed / 600) * Math.PI) * 0.15;
        break;
      }
      case 'r': {
        reach = strikeAt(elapsed, 360, 400, 140, 470, 1.12);
        const slam = clamp01((elapsed - 360) / 400);
        lift = elapsed < 760 ? Math.sin(slam * Math.PI * 0.5) * 0.56 : Math.max(0, 0.56 * (1 - easeOutCubic(clamp01((elapsed - 760) / 100))));
        group.rotation.z = elapsed < impact ? -0.2 - slam * 0.06 : 0.16;
        group.rotation.x = elapsed > impact ? -0.08 : 0.04;
        break;
      }
      case 'b': {
        const cast = smoothStep(elapsed / 470);
        reach = strikeAt(elapsed, 450, 190, 170, 390, 0.2);
        lift = Math.sin(cast * Math.PI) * 0.08;
        group.rotation.z = -0.12 + cast * 0.16;
        group.rotation.y = Math.sin(elapsed * 0.013) * 0.1;
        break;
      }
      case 'q': {
        const firstCut = strikeAt(elapsed, 110, 170, 55, 165, 0.95);
        const secondCut = elapsed < 440 ? 0 : strikeAt(elapsed - 440, 0, 180, 95, 245, 1.6);
        reach = Math.abs(secondCut) > Math.abs(firstCut) ? secondCut : firstCut;
        const spin = smoothStep((elapsed - 100) / 520);
        group.rotation.y = spin * Math.PI * 1.8;
        group.rotation.z = Math.sin(spin * Math.PI * 2) * 0.22;
        side = Math.sin(spin * Math.PI * 2) * 0.16;
        break;
      }
      case 'k': {
        reach = strikeAt(elapsed, 560, 370, 190, 500, 1.34);
        const overhead = clamp01(elapsed / 560);
        lift = elapsed < 560 ? Math.sin(overhead * Math.PI * 0.5) * 0.38 : Math.max(0, 0.38 * (1 - easeOutCubic(clamp01((elapsed - 560) / 370))));
        group.rotation.z = elapsed < impact ? -0.22 : 0.19;
        group.rotation.x = -0.04;
        break;
      }
    }
    group.position.set(position[0] + reach, position[1] + lift, position[2] + side);
    if (combatTimeline.frozen) {
      group.scale.set(scaleBase * 1.055, scaleBase * 0.93, scaleBase * 1.055);
    }
    return;
  }

  if (combatRole === 'defender' && stage === 'COMBAT_CLASH') {
    const brace = smoothStep((elapsed - (combatImpactMs - 180)) / 180);
    const afterImpact = Math.max(0, elapsed - combatImpactMs);
    const recoil = easeOutCubic(clamp01(afterImpact / 230));
    const snap = Math.sin(clamp01(afterImpact / 280) * Math.PI) * 0.1;
    group.position.set(position[0] + brace * 0.07 - recoil * 0.72, position[1] + Math.sin(recoil * Math.PI) * 0.18 + snap, position[2] - recoil * 0.18);
    group.rotation.z = brace * 0.08 - recoil * 0.34;
    group.rotation.x = recoil * 0.2;
    group.rotation.y = Math.sin(afterImpact * 0.026) * recoil * 0.18;
    group.scale.set(scaleBase * (1 + recoil * 0.04), scaleBase * (1 - recoil * 0.12), scaleBase * (1 + recoil * 0.04));
    return;
  }

  if (stage === 'COMBAT_RESOLUTION') {
    if (combatRole === 'attacker') {
      const settle = easeOutCubic(clamp01(elapsed / 390));
      group.position.set(position[0] + 0.14 * (1 - settle), position[1] + Math.sin(phase * Math.PI) * 0.035, position[2]);
      group.rotation.z = -0.1 * (1 - settle);
      group.rotation.y = Math.sin(phase * Math.PI * 2) * 0.05 * (1 - settle);
      group.scale.setScalar(scaleBase * (1 - phase * 0.025));
      return;
    }
    const fall = easeInCubic(phase);
    const collapse = easeInCubic(clamp01((phase - 0.18) / 0.82));
    group.position.set(position[0] - 0.1 - fall * 0.42, position[1] + Math.sin(phase * Math.PI) * 0.2 - fall * 0.44, position[2] - fall * 0.13);
    group.rotation.z = -fall * 1.5;
    group.rotation.x = fall * 0.42;
    group.rotation.y = fall * 0.5;
    group.scale.setScalar(scaleBase * Math.max(0.025, 1 - collapse * 0.97));
  }
}

function ProceduralPiece(props: ChessPiece3DProps) {
  const root = useRef<THREE.Group>(null);
  const moveStart = useRef<number | null>(null);
  useFrame(({ clock }) => {
    const group = root.current;
    if (!group) return;
    if (props.moving && !props.combatRole) {
      if (moveStart.current === null) moveStart.current = clock.elapsedTime;
      const progress = easeOutCubic(clamp01((clock.elapsedTime - moveStart.current) / 0.36));
      group.position.set(props.position[0] + (props.moveOffset?.[0] ?? 0) * progress, props.position[1] + Math.sin(progress * Math.PI) * 0.1, props.position[2] + (props.moveOffset?.[1] ?? 0) * progress);
      return;
    }
    moveStart.current = null;
    animateCombatRoot(group, props, 1);
  });
  return <group ref={root} position={props.position} onPointerDown={(event) => { event.stopPropagation(); props.onClick?.(); }}><NativeChessPiece piece={props.piece} theme={props.pieceTheme ?? 'classic'} /></group>;
}

function GlbPiece(props: ChessPiece3DProps & { url: string }) {
  const { url } = props;
  const root = useRef<THREE.Group>(null);
  const moveStart = useRef<number | null>(null);
  const gltf = useGLTF(url);
  const { actions } = useAnimations(gltf.animations, root);
  useEffect(() => {
    const clip = props.combatRole === 'defender' && props.combatStage === 'COMBAT_RESOLUTION'
      ? 'defeat'
      : props.combatStage === 'COMBAT_CLASH' ? (props.combatRole === 'defender' ? 'hit' : 'attack')
        : props.moving ? 'move' : 'idle';
    const namedAction = Object.entries(actions).find(([name]) => name.toLowerCase() === clip)?.[1];
    const action = namedAction ?? actions.idle ?? actions.Idle ?? Object.values(actions)[0];
    for (const existing of Object.values(actions)) if (existing !== action) existing?.fadeOut(0.18);
    action?.reset().fadeIn(0.18).play();
    return () => { action?.fadeOut(0.14); };
  }, [actions, props.combatRole, props.combatStage, props.moving]);
  useFrame(({ clock }) => {
    const group = root.current;
    if (!group) return;
    Object.values(actions).forEach((action) => { if (action) action.paused = combatTimeline.frozen; });
    if (props.moving && !props.combatRole) {
      if (moveStart.current === null) moveStart.current = clock.elapsedTime;
      const t = clamp01((clock.elapsedTime - moveStart.current) / 0.36);
      const eased = easeOutCubic(t);
      group.position.set(props.position[0] + (props.moveOffset?.[0] ?? 0) * eased, props.position[1] + Math.sin(t * Math.PI) * 0.1, props.position[2] + (props.moveOffset?.[1] ?? 0) * eased);
      return;
    }
    moveStart.current = null;
    animateCombatRoot(group, props, 0.72);
  });
  return <group ref={root} position={props.position} scale={0.72} onPointerDown={(event) => { event.stopPropagation(); props.onClick?.(); }}><Clone object={gltf.scene} /></group>;
}

export function ChessPiece3D(props: ChessPiece3DProps) {
  const [modelReady, setModelReady] = useState(false);
  const url = `/models/pieces/${props.piece.type}.glb`;
  useEffect(() => {
    let active = true;
    fetch(url, { method: 'HEAD' }).then((response) => {
      const contentType = response.headers.get('content-type') ?? '';
      if (active && response.ok && !contentType.includes('text/html')) setModelReady(true);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [url]);
  if (modelReady) return <Suspense fallback={<ProceduralPiece {...props} />}><GlbPiece {...props} url={url} /></Suspense>;
  return <ProceduralPiece {...props} />;
}
