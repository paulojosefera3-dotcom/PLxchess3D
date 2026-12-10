import { Suspense, useEffect, useRef, useState } from 'react';
import { Clone, useAnimations, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Piece, PieceType, Square } from '../chess/types';
import type { CombatStage } from '../combat/types';
import type { PieceTheme } from '../store/useLearningStore';
import { combatTimeline } from '../combat/timeline';
import { NativeChessPiece } from './pieces/NativeChessPiece';
import { CombatWarrior3D } from './CombatWarrior3D';
import { boardDrag } from './boardInteraction';
import type { ThreeEvent } from '@react-three/fiber';

interface ChessPiece3DProps {
  piece: Piece;
  pieceTheme?: PieceTheme;
  animationLevel?: 'off' | 'low' | 'medium' | 'high';
  square?: Square;
  position: [number, number, number];
  onClick?: () => void;
  onDragStart?: (event: ThreeEvent<PointerEvent>) => void;
  combatRole?: 'attacker' | 'defender';
  combatStyle?: PieceType;
  combatStage?: CombatStage;
  combatDuration?: number;
  combatImpactMs?: number;
  combatImpactMarkersMs?: readonly number[];
  moving?: boolean;
  moveOffset?: [number, number];
}

interface CombatPoseTransition {
  stage: CombatStage;
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const easeInCubic = (value: number): number => value * value * value;
const easeOutCubic = (value: number): number => 1 - (1 - value) ** 3;
const smoothStep = (value: number): number => {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
};

function CombatWeaponRig({ piece, combatRole, combatStyle, combatStage, combatImpactMs, combatImpactMarkersMs, animationLevel = 'medium' }: Pick<ChessPiece3DProps, 'piece' | 'combatRole' | 'combatStyle' | 'combatStage' | 'combatImpactMs' | 'combatImpactMarkersMs' | 'animationLevel'>) {
  const weapon = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!weapon.current || !combatRole || !combatStage?.startsWith('COMBAT_') || piece.type === 'b') return;
    if (animationLevel === 'off') { weapon.current.rotation.set(0, 0, 0.72); return; }
    const elapsed = combatTimeline.elapsedMs;
    const impact = combatImpactMs ?? (piece.type === 'p' ? 325 : piece.type === 'n' ? 275 : piece.type === 'r' ? 760 : piece.type === 'q' ? 620 : 930);
    const markers = combatImpactMarkersMs?.length ? combatImpactMarkersMs : [impact];
    const firstImpact = markers[0] ?? impact;
    const lastImpact = markers[markers.length - 1] ?? impact;
    const windup = smoothStep((elapsed - (firstImpact - 560)) / 360);
    const strike = easeOutCubic((elapsed - (impact - 190)) / 190);
    const firstStrike = easeOutCubic((elapsed - (firstImpact - 170)) / 170);
    const recovery = smoothStep((elapsed - (lastImpact + 70)) / 350);
    let angle = 0.72;
    weapon.current.rotation.y = 0;
    if (combatStage === 'COMBAT_INTRO') {
      angle += Math.sin(elapsed * 0.009) * 0.035;
    } else if (combatStage === 'COMBAT_CLASH' && combatRole === 'attacker') {
      switch (piece.type) {
        case 'p': angle = 0.72 + 0.36 * windup - 1.48 * strike + 0.34 * recovery; break;
        case 'n': angle = 0.92 + 0.48 * windup - 1.72 * strike + 0.62 * recovery; break;
        case 'r': angle = 1.18 + 0.42 * windup - 1.58 * strike + 0.72 * recovery; break;
        case 'q': {
          angle = 0.72 + 0.72 * windup - 1.38 * firstStrike + 1.46 * strike + 0.34 * recovery;
          weapon.current.rotation.y = Math.sin(clamp01((elapsed - firstImpact) / Math.max(1, impact - firstImpact)) * Math.PI) * 0.28;
          break;
        }
        case 'k': angle = 1.12 + 0.56 * windup - 1.74 * strike + 0.74 * recovery; break;
      }
    } else if (combatStage === 'COMBAT_CLASH' && combatRole === 'defender') {
      const brace = smoothStep((elapsed - firstImpact + 360) / 360);
      const recoil = easeOutCubic(clamp01((elapsed - impact) / 170));
      const comboFlinch = combatStyle === 'q' ? easeOutCubic(clamp01((elapsed - firstImpact) / 150)) * 0.42 : 0;
      angle = 0.72 + brace * 0.5 + recoil * 0.72 + comboFlinch;
      weapon.current.rotation.y = recoil * 0.45 + comboFlinch * 0.55;
    } else if (combatStage === 'COMBAT_RESOLUTION') {
      angle = combatRole === 'attacker' ? 0.72 : 0.72 + easeInCubic(clamp01(elapsed / 760)) * 0.6;
    }
    weapon.current.rotation.z = angle;
  });

  if (!combatRole || !combatStage?.startsWith('COMBAT_') || piece.type === 'b') return null;
  const shortBlade = piece.type === 'p';
  const bladeLength = shortBlade ? 0.43 : piece.type === 'r' || piece.type === 'k' ? 0.78 : 0.68;
  const metal = piece.color === 'w' ? '#e6d3a4' : '#9faab5';
  const glow = piece.color === 'w' ? '#ffdb8b' : '#db697d';
  const pivotY = shortBlade ? 0.55 : 0.84;
  return <group ref={weapon} position={[0.16, pivotY, 0.045]}>
    {shortBlade ? <>
      <mesh position={[0.29, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.026, 0.038, 0.64, 10]} /><meshStandardMaterial color="#49352e" roughness={0.46} /></mesh>
      <mesh position={[0.66, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.075, 0.25, 5]} /><meshStandardMaterial color={metal} metalness={0.72} roughness={0.2} emissive={glow} emissiveIntensity={0.22} /></mesh>
      <mesh position={[0.16, 0, 0]}><boxGeometry args={[0.06, 0.2, 0.12]} /><meshStandardMaterial color={glow} metalness={0.72} roughness={0.28} /></mesh>
    </> : piece.type === 'r' ? <>
      <mesh position={[0.32, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.045, 0.06, 0.72, 12]} /><meshStandardMaterial color="#49352e" roughness={0.46} /></mesh>
      <mesh position={[0.73, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.13, 0.13, 0.3, 8]} /><meshStandardMaterial color={metal} metalness={0.68} roughness={0.26} emissive={glow} emissiveIntensity={0.18} /></mesh>
      <mesh position={[0.73, 0.16, 0]}><boxGeometry args={[0.33, 0.055, 0.13]} /><meshStandardMaterial color={glow} metalness={0.72} roughness={0.25} /></mesh>
    </> : <>
      <mesh position={[0.04, 0, 0]}><boxGeometry args={[0.2, 0.075, 0.075]} /><meshStandardMaterial color="#49352e" roughness={0.46} /></mesh>
      <mesh position={[0.17, 0, 0]}><boxGeometry args={[0.055, 0.25, 0.105]} /><meshStandardMaterial color={glow} metalness={0.72} roughness={0.28} emissive={glow} emissiveIntensity={0.12} /></mesh>
      <mesh position={[0.2 + bladeLength * 0.48, 0, 0]}><boxGeometry args={[bladeLength, 0.055, 0.035]} /><meshStandardMaterial color={metal} metalness={0.72} roughness={0.2} emissive={glow} emissiveIntensity={0.22} /></mesh>
      <mesh position={[0.2 + bladeLength, 0, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.045, 0.18, 4]} /><meshStandardMaterial color={metal} metalness={0.72} roughness={0.18} emissive={glow} emissiveIntensity={0.2} /></mesh>
    </>}
  </group>;
}

function animateCombatRoot(group: THREE.Group, props: ChessPiece3DProps, scaleBase: number): void {
  const { piece, position, combatRole, combatStage: stage, combatDuration = 1300, combatImpactMs = 700 } = props;
  if (!combatRole || !stage?.startsWith('COMBAT_')) {
    group.position.set(...position);
    group.rotation.set(0, 0, 0);
    group.scale.setScalar(scaleBase);
    return;
  }

  const elapsed = combatTimeline.elapsedMs;
  const phase = clamp01(elapsed / combatDuration);
  const markers = props.combatImpactMarkersMs?.length ? props.combatImpactMarkersMs : [combatImpactMs];
  const firstImpact = markers[0] ?? combatImpactMs;
  const lastImpact = markers[markers.length - 1] ?? combatImpactMs;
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
    const prep = smoothStep((elapsed - (firstImpact - 620)) / 360);
    const launch = (impact: number, anticipation = 230) => easeOutCubic((elapsed - (impact - anticipation)) / anticipation);
    const hitAge = Math.max(0, elapsed - lastImpact);
    const settle = smoothStep(hitAge / 340);
    let reach = 0;
    let lift = 0;
    let side = 0;
    let lean = 0;
    let twist = 0;
    switch (piece.type) {
      case 'p': {
        const thrust = launch(combatImpactMs, 210);
        reach = -0.12 * prep + 1.36 * thrust;
        lean = -0.12 * prep + 0.24 * thrust - 0.08 * settle;
        break;
      }
      case 'n': {
        const charge = launch(combatImpactMs, 270);
        const jump = clamp01((elapsed - (combatImpactMs - 410)) / 560);
        reach = -0.16 * prep + 1.78 * charge;
        lift = Math.sin(jump * Math.PI) * 0.42;
        lean = -0.2 * prep + 0.32 * charge;
        twist = -0.18 * prep + 0.58 * charge;
        side = Math.sin(jump * Math.PI) * 0.12;
        break;
      }
      case 'r': {
        const slam = launch(combatImpactMs, 340);
        reach = -0.08 * prep + 1.18 * slam;
        lift = 0.36 * prep * (1 - slam) + (combatTimeline.frozen ? 0.07 : 0);
        lean = -0.2 * prep + 0.28 * slam - 0.06 * settle;
        break;
      }
      case 'b': {
        const cast = smoothStep(elapsed / Math.max(1, combatImpactMs));
        const followThrough = launch(combatImpactMs, 140);
        reach = 0.15 * cast + 0.34 * followThrough;
        lift = Math.sin(cast * Math.PI) * 0.09;
        lean = -0.05 * cast + 0.12 * followThrough;
        twist = Math.sin(cast * Math.PI) * 0.12;
        break;
      }
      case 'q': {
        const firstCut = launch(firstImpact, 175);
        const secondCut = launch(combatImpactMs, 210);
        reach = 0.48 * firstCut + 1.02 * secondCut;
        const spin = smoothStep((elapsed - (firstImpact - 310)) / Math.max(1, combatImpactMs - firstImpact + 520));
        twist = spin * Math.PI * 1.12;
        lean = Math.sin(spin * Math.PI * 2) * 0.14;
        side = Math.sin(spin * Math.PI * 2) * 0.2;
        break;
      }
      case 'k': {
        const heavy = launch(combatImpactMs, 390);
        reach = -0.1 * prep + 1.34 * heavy;
        lift = 0.42 * prep * (1 - heavy) + (combatTimeline.frozen ? 0.06 : 0);
        lean = -0.24 * prep + 0.34 * heavy;
        break;
      }
    }
    group.position.set(position[0] + reach, position[1] + lift, position[2] + side);
    group.rotation.set(piece.type === 'r' || piece.type === 'k' ? -0.035 - 0.08 * (1 - settle) : 0, twist, lean);
    if (combatTimeline.frozen) {
      group.scale.set(scaleBase * 1.07, scaleBase * 0.9, scaleBase * 1.07);
    }
    return;
  }

  if (combatRole === 'defender' && stage === 'COMBAT_CLASH') {
    const brace = smoothStep((elapsed - (firstImpact - 560)) / 360);
    const hitPulse = (impact: number) => easeOutCubic(clamp01((elapsed - impact) / 120)) * (1 - smoothStep((elapsed - impact - 150) / 260));
    const impactKick = Math.max(...markers.map(hitPulse));
    const stagger = smoothStep((elapsed - (lastImpact - 30)) / 210);
    const fallBack = 0.44 * stagger + 0.5 * impactKick;
    const lift = Math.max(0, Math.sin(impactKick * Math.PI) * 0.12);
    group.position.set(position[0] + 0.06 * brace - fallBack, position[1] + lift, position[2] - impactKick * 0.12);
    group.rotation.set(-0.08 * impactKick, 0.1 * impactKick, 0.04 * brace - 0.22 * stagger - 0.28 * impactKick);
    group.scale.set(scaleBase * (1 + impactKick * 0.035), scaleBase * (1 - impactKick * 0.05), scaleBase * (1 + impactKick * 0.035));
    return;
  }

  if (stage === 'COMBAT_RESOLUTION') {
    if (combatRole === 'attacker') {
      const strikeDistance: Record<PieceType, number> = { p: 1.24, n: 1.62, r: 1.08, b: 0.36, q: 1.5, k: 1.24 };
      const advance = easeOutCubic(clamp01(elapsed / 570));
      const start = position[0] + strikeDistance[piece.type];
      const destination = position[0] + 2.56;
      group.position.set(start + (destination - start) * advance, position[1] + Math.sin(advance * Math.PI) * 0.04, position[2]);
      group.rotation.z = -0.1 * (1 - advance);
      group.rotation.y = Math.sin(phase * Math.PI) * 0.08 * (1 - advance);
      group.scale.setScalar(scaleBase * (1 - phase * 0.025));
      return;
    }
    const fall = easeInCubic(clamp01(elapsed / 520));
    const collapse = easeInCubic(clamp01((elapsed - 110) / 510));
    group.position.set(position[0] - 0.16 - fall * 0.38, position[1] + Math.sin(phase * Math.PI) * 0.18 - fall * 0.22, position[2] - fall * 0.2);
    group.rotation.z = -fall * 1.5;
    group.rotation.x = fall * 0.42;
    group.rotation.y = fall * 0.36;
    group.scale.setScalar(scaleBase * Math.max(0.008, 1 - collapse));
  }
}

function animationStrength(level: ChessPiece3DProps['animationLevel']): number {
  return level === 'off' ? 0 : level === 'low' ? 0.5 : level === 'high' ? 1.2 : 1;
}

function captureCombatStageTransition(group: THREE.Group, nextStage: CombatStage | undefined, previousStage: { current: CombatStage | null }, transition: { current: CombatPoseTransition | null }): void {
  const previous = previousStage.current;
  if (nextStage !== previous) {
    transition.current = previous?.startsWith('COMBAT_') && nextStage?.startsWith('COMBAT_')
      ? { stage: nextStage, position: group.position.clone(), rotation: group.rotation.clone(), scale: group.scale.clone() }
      : null;
    previousStage.current = nextStage ?? null;
  }
}

function blendCombatStageTransition(group: THREE.Group, stage: CombatStage | undefined, transition: { current: CombatPoseTransition | null }): void {
  const start = transition.current;
  if (!start || start.stage !== stage) return;
  const amount = smoothStep(combatTimeline.elapsedMs / 190);
  group.position.lerpVectors(start.position, group.position, amount);
  group.rotation.set(
    start.rotation.x + (group.rotation.x - start.rotation.x) * amount,
    start.rotation.y + (group.rotation.y - start.rotation.y) * amount,
    start.rotation.z + (group.rotation.z - start.rotation.z) * amount,
  );
  group.scale.lerpVectors(start.scale, group.scale, amount);
  if (amount >= 1) transition.current = null;
}

function blendCombatPose(group: THREE.Group, props: ChessPiece3DProps, scaleBase: number): void {
  const strength = animationStrength(props.animationLevel);
  group.position.set(
    props.position[0] + (group.position.x - props.position[0]) * strength,
    props.position[1] + (group.position.y - props.position[1]) * strength,
    props.position[2] + (group.position.z - props.position[2]) * strength,
  );
  group.rotation.set(group.rotation.x * strength, group.rotation.y * strength, group.rotation.z * strength);
  group.scale.set(
    scaleBase + (group.scale.x - scaleBase) * strength,
    scaleBase + (group.scale.y - scaleBase) * strength,
    scaleBase + (group.scale.z - scaleBase) * strength,
  );
}

function ProceduralPiece(props: ChessPiece3DProps) {
  const root = useRef<THREE.Group>(null);
  const moveStart = useRef<number | null>(null);
  const previousCombatStage = useRef<CombatStage | null>(null);
  const stageTransition = useRef<CombatPoseTransition | null>(null);
  useFrame(({ clock }) => {
    const group = root.current;
    if (!group) return;
    if (!props.combatRole && props.square && boardDrag.active && boardDrag.from === props.square) {
      group.position.set(props.position[0] + boardDrag.x - boardDrag.originX, props.position[1] + 0.28 + Math.sin(clock.elapsedTime * 13) * 0.025, props.position[2] + boardDrag.z - boardDrag.originZ);
      group.rotation.set(0, Math.sin(clock.elapsedTime * 8) * 0.035, -0.035);
      group.scale.setScalar(1.075);
      return;
    }
    if (props.moving && !props.combatRole) {
      if (moveStart.current === null) moveStart.current = clock.elapsedTime;
      const progress = easeOutCubic(clamp01((clock.elapsedTime - moveStart.current) / 0.36));
      const lift = animationStrength(props.animationLevel);
      group.position.set(props.position[0] + (props.moveOffset?.[0] ?? 0) * progress, props.position[1] + Math.sin(progress * Math.PI) * 0.1 * lift, props.position[2] + (props.moveOffset?.[1] ?? 0) * progress);
      return;
    }
    moveStart.current = null;
    captureCombatStageTransition(group, props.combatRole ? props.combatStage : undefined, previousCombatStage, stageTransition);
    animateCombatRoot(group, props, 1);
    blendCombatStageTransition(group, props.combatStage, stageTransition);
    if (props.combatRole) blendCombatPose(group, props, 1);
  });
  const inCombat = Boolean(props.combatRole && props.combatStage?.startsWith('COMBAT_'));
  return <group ref={root} position={props.position} onPointerDown={(event) => { event.stopPropagation(); props.onDragStart ? props.onDragStart(event) : props.onClick?.(); }}>
    {inCombat
      ? <CombatWarrior3D piece={props.piece} role={props.combatRole!} style={props.combatStyle ?? props.piece.type} stage={props.combatStage!} impactMs={props.combatImpactMs ?? 600} impactMarkersMs={props.combatImpactMarkersMs} animationLevel={props.animationLevel ?? 'medium'} />
      : <NativeChessPiece piece={props.piece} theme={props.pieceTheme ?? 'classic'} />}
  </group>;
}

function GlbPiece(props: ChessPiece3DProps & { url: string }) {
  const { url } = props;
  const root = useRef<THREE.Group>(null);
  const moveStart = useRef<number | null>(null);
  const previousCombatStage = useRef<CombatStage | null>(null);
  const stageTransition = useRef<CombatPoseTransition | null>(null);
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
    if (props.animationLevel === 'off') { action?.stop(); return; }
    action?.reset().fadeIn(0.18).play();
    if (action) action.timeScale = props.animationLevel === 'low' ? 0.65 : props.animationLevel === 'high' ? 1.18 : 1;
    return () => { action?.fadeOut(0.14); };
  }, [actions, props.animationLevel, props.combatRole, props.combatStage, props.moving]);
  useFrame(({ clock }) => {
    const group = root.current;
    if (!group) return;
    Object.values(actions).forEach((action) => { if (action) action.paused = combatTimeline.frozen || props.animationLevel === 'off'; });
    if (!props.combatRole && props.square && boardDrag.active && boardDrag.from === props.square) {
      group.position.set(props.position[0] + boardDrag.x - boardDrag.originX, props.position[1] + 0.28 + Math.sin(clock.elapsedTime * 13) * 0.025, props.position[2] + boardDrag.z - boardDrag.originZ);
      group.rotation.set(0, Math.sin(clock.elapsedTime * 8) * 0.035, -0.035);
      group.scale.setScalar(0.78);
      return;
    }
    if (props.moving && !props.combatRole) {
      if (moveStart.current === null) moveStart.current = clock.elapsedTime;
      const t = props.animationLevel === 'off' ? 1 : clamp01((clock.elapsedTime - moveStart.current) / 0.36);
      const eased = easeOutCubic(t);
      const lift = animationStrength(props.animationLevel);
      group.position.set(props.position[0] + (props.moveOffset?.[0] ?? 0) * eased, props.position[1] + Math.sin(t * Math.PI) * 0.1 * lift, props.position[2] + (props.moveOffset?.[1] ?? 0) * eased);
      return;
    }
    moveStart.current = null;
    captureCombatStageTransition(group, props.combatRole ? props.combatStage : undefined, previousCombatStage, stageTransition);
    animateCombatRoot(group, props, 0.72);
    blendCombatStageTransition(group, props.combatStage, stageTransition);
    if (props.combatRole) blendCombatPose(group, props, 0.72);
  });
  return <group ref={root} position={props.position} scale={0.72} onPointerDown={(event) => { event.stopPropagation(); props.onDragStart ? props.onDragStart(event) : props.onClick?.(); }}><Clone object={gltf.scene} /><CombatWeaponRig piece={props.piece} combatRole={props.combatRole} combatStyle={props.combatStyle} combatStage={props.combatStage} combatImpactMs={props.combatImpactMs} combatImpactMarkersMs={props.combatImpactMarkersMs} animationLevel={props.animationLevel} /></group>;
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
