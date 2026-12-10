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
  if (elapsed < windup + travel) {
    const burst = easeInCubic(clamp01((elapsed - windup) / travel));
    return -0.28 + (reach + 0.28) * burst;
  }
  if (elapsed < windup + travel + hold) return reach;
  if (elapsed < windup + travel + hold + recovery) return reach * (1 - easeOutCubic(clamp01((elapsed - windup - travel - hold) / recovery)));
  return 0;
}

function CombatWeaponRig({ piece, combatRole, combatStyle, combatStage, combatImpactMs, animationLevel = 'medium' }: Pick<ChessPiece3DProps, 'piece' | 'combatRole' | 'combatStyle' | 'combatStage' | 'combatImpactMs' | 'animationLevel'>) {
  const weapon = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!weapon.current || !combatRole || !combatStage?.startsWith('COMBAT_') || piece.type === 'b') return;
    if (animationLevel === 'off') { weapon.current.rotation.set(0, 0, 0.72); return; }
    const elapsed = combatTimeline.elapsedMs;
    const impact = combatImpactMs ?? (piece.type === 'p' ? 325 : piece.type === 'n' ? 275 : piece.type === 'r' ? 760 : piece.type === 'q' ? 620 : 930);
    let angle = 0.72;
    weapon.current.rotation.y = 0;
    if (combatStage === 'COMBAT_INTRO') {
      angle += Math.sin(elapsed * 0.009) * 0.035;
    } else if (combatStage === 'COMBAT_CLASH' && combatRole === 'attacker') {
      switch (piece.type) {
        case 'p': angle = elapsed < 170 ? 0.72 + 0.12 * smoothStep(elapsed / 170) : elapsed < 325 ? 0.84 - 1.35 * easeOutCubic((elapsed - 170) / 155) : -0.51 + 0.58 * smoothStep((elapsed - 325) / 210); break;
        case 'n': angle = elapsed < 135 ? 0.95 : elapsed < 275 ? 0.95 - 1.9 * easeOutCubic((elapsed - 135) / 140) : -0.95 + 1.18 * smoothStep((elapsed - 275) / 210); break;
        case 'r': angle = elapsed < 360 ? 1.35 : elapsed < 760 ? 1.35 - 1.75 * easeInCubic((elapsed - 360) / 400) : -0.4 + 0.72 * smoothStep((elapsed - 760) / 260); break;
        case 'q': {
          const first = elapsed < 110 ? 0.72 : elapsed < 280 ? 0.72 - 1.62 * easeOutCubic((elapsed - 110) / 170) : elapsed < 420 ? -0.9 + 1.62 * smoothStep((elapsed - 280) / 140) : 0.72;
          angle = elapsed < 440 ? first : elapsed < 620 ? 0.72 - 1.95 * easeOutCubic((elapsed - 440) / 180) : -1.23 + 1.32 * smoothStep((elapsed - 620) / 240);
          weapon.current.rotation.y = Math.sin(Math.max(0, elapsed - 440) / 180 * Math.PI) * 0.32;
          break;
        }
        case 'k': angle = elapsed < 560 ? 1.42 + 0.1 * smoothStep(elapsed / 560) : elapsed < 930 ? 1.52 - 1.95 * easeInCubic((elapsed - 560) / 370) : -0.43 + 0.78 * smoothStep((elapsed - 930) / 280); break;
      }
    } else if (combatStage === 'COMBAT_CLASH' && combatRole === 'defender') {
      const brace = smoothStep((elapsed - impact + 155) / 155);
      const recoil = easeOutCubic(clamp01((elapsed - impact) / 180));
      const comboFlinch = combatStyle === 'q' ? easeOutCubic(clamp01((elapsed - 280) / 120)) * 0.35 : 0;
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
  const { piece, position, combatRole, combatStyle, combatStage: stage, combatDuration = 1900, combatImpactMs = 600 } = props;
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
    const recoilAge = Math.max(0, elapsed - impact);
    if (recoilAge > 0) {
      const rebound = Math.sin(recoilAge * 0.035) * Math.exp(-recoilAge / 135);
      group.position.x -= rebound * 0.09;
      group.rotation.z += rebound * 0.075;
    }
    if (combatTimeline.frozen) {
      group.scale.set(scaleBase * 1.085, scaleBase * 0.88, scaleBase * 1.085);
    }
    return;
  }

  if (combatRole === 'defender' && stage === 'COMBAT_CLASH') {
    const isQueenCombo = combatStyle === 'q';
    const firstHitMs = isQueenCombo ? 280 : combatImpactMs;
    const brace = smoothStep((elapsed - (firstHitMs - 180)) / 180);
    const firstRecoil = easeOutCubic(clamp01((elapsed - firstHitMs) / 230));
    const secondRecoil = isQueenCombo ? easeOutCubic(clamp01((elapsed - combatImpactMs) / 230)) : 0;
    const recoil = isQueenCombo ? clamp01(firstRecoil * 0.42 + secondRecoil * 0.72) : firstRecoil;
    const afterImpact = Math.max(0, elapsed - (isQueenCombo ? combatImpactMs : firstHitMs));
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

function animationStrength(level: ChessPiece3DProps['animationLevel']): number {
  return level === 'off' ? 0 : level === 'low' ? 0.5 : level === 'high' ? 1.2 : 1;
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
    animateCombatRoot(group, props, 1);
    if (props.combatRole) blendCombatPose(group, props, 1);
  });
  const inCombat = Boolean(props.combatRole && props.combatStage?.startsWith('COMBAT_'));
  return <group ref={root} position={props.position} onPointerDown={(event) => { event.stopPropagation(); props.onDragStart ? props.onDragStart(event) : props.onClick?.(); }}>
    {inCombat
      ? <CombatWarrior3D piece={props.piece} role={props.combatRole!} style={props.combatStyle ?? props.piece.type} stage={props.combatStage!} impactMs={props.combatImpactMs ?? 600} animationLevel={props.animationLevel ?? 'medium'} />
      : <NativeChessPiece piece={props.piece} theme={props.pieceTheme ?? 'classic'} />}
  </group>;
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
    animateCombatRoot(group, props, 0.72);
    if (props.combatRole) blendCombatPose(group, props, 0.72);
  });
  return <group ref={root} position={props.position} scale={0.72} onPointerDown={(event) => { event.stopPropagation(); props.onDragStart ? props.onDragStart(event) : props.onClick?.(); }}><Clone object={gltf.scene} /><CombatWeaponRig piece={props.piece} combatRole={props.combatRole} combatStyle={props.combatStyle} combatStage={props.combatStage} combatImpactMs={props.combatImpactMs} animationLevel={props.animationLevel} /></group>;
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
