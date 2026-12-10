import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, MeshStandardMaterial } from 'three';
import type { Piece, PieceType } from '../chess/types';
import type { CombatStage } from '../combat/types';
import { combatTimeline } from '../combat/timeline';

interface CombatWarrior3DProps {
  piece: Piece;
  role: 'attacker' | 'defender';
  style: PieceType;
  stage: CombatStage;
  impactMs: number;
  impactMarkersMs?: readonly number[];
  animationLevel: 'off' | 'low' | 'medium' | 'high';
}

interface CombatBonePose {
  torsoLean: number; torsoYaw: number; rightAngle: number; leftAngle: number;
  rightLegAngle: number; leftLegAngle: number; headSnap: number; weaponAngle: number; bodyOffsetY: number;
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smooth = (value: number): number => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const outCubic = (value: number): number => 1 - (1 - clamp01(value)) ** 3;
const inCubic = (value: number): number => clamp01(value) ** 3;
const outBack = (value: number): number => { const t = clamp01(value) - 1; return 1 + 2.3 * t * t * t + 1.3 * t * t; };
const strength = (level: CombatWarrior3DProps['animationLevel']): number => level === 'off' ? 0 : level === 'low' ? .58 : level === 'high' ? 1.18 : 1;

const scaleFor: Record<PieceType, number> = { p: .9, n: 1, b: .94, r: 1.08, q: .98, k: 1.1 };

/** Stylized, poseable fighters that emerge from the chess pieces during capture cutscenes. */
export function CombatWarrior3D({ piece, role, style, stage, impactMs, impactMarkersMs, animationLevel }: CombatWarrior3DProps) {
  const fighter = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const head = useRef<Group>(null);
  const rightArm = useRef<Group>(null);
  const leftArm = useRef<Group>(null);
  const rightLeg = useRef<Group>(null);
  const leftLeg = useRef<Group>(null);
  const weapon = useRef<Group>(null);
  const chestLight = useRef<MeshStandardMaterial>(null);
  const previousStage = useRef<CombatStage | null>(null);
  const previousPose = useRef<CombatBonePose | null>(null);
  const poseTransition = useRef<{ stage: CombatStage; from: CombatBonePose } | null>(null);
  const intensity = strength(animationLevel);
  const attacker = role === 'attacker';
  const armor = piece.color === 'b' ? '#101318' : '#d9d5ca';
  const shadowArmor = piece.color === 'b' ? '#07090d' : '#99978e';
  const metal = piece.color === 'b' ? '#4d555f' : '#aaa18e';
  const accent = attacker ? '#cda255' : '#78b8d1';
  const accentDark = attacker ? '#75572f' : '#376d83';
  const bodySize = scaleFor[piece.type];
  const bladeLength = piece.type === 'p' ? .68 : piece.type === 'r' || piece.type === 'k' ? .92 : .8;

  useFrame(() => {
    if (!fighter.current || !torso.current || !head.current || !rightArm.current || !leftArm.current || !rightLeg.current || !leftLeg.current || !weapon.current) return;
    const time = combatTimeline.elapsedMs;
    const bob = Math.sin(time * .006) * .012 * intensity;
    const intro = stage === 'COMBAT_INTRO' ? outBack(time / 410) : 1;
    fighter.current.scale.setScalar(bodySize * Math.max(.001, intro));
    fighter.current.position.y = stage === 'COMBAT_INTRO' ? (1 - smooth(time / 410)) * -.28 : bob;
    if (previousStage.current !== stage) {
      const from = previousPose.current;
      poseTransition.current = previousStage.current?.startsWith('COMBAT_') && stage.startsWith('COMBAT_') && from
        ? { stage, from: { ...from } }
        : null;
      previousStage.current = stage;
    }
    const markers = impactMarkersMs?.length ? impactMarkersMs : [impactMs];
    const firstImpact = markers[0] ?? impactMs;
    const lastImpact = markers[markers.length - 1] ?? impactMs;

    let torsoLean = 0;
    let torsoYaw = 0;
    let rightAngle = -.06;
    let leftAngle = .12;
    let rightLegAngle = 0;
    let leftLegAngle = 0;
    let headSnap = 0;
    let weaponAngle = -.08;

    if (stage === 'COMBAT_INTRO') {
      const guard = smooth(time / 360);
      torsoLean = attacker ? -.1 + guard * .08 : .08 - guard * .04;
      switch (style) {
        case 'p': rightAngle = -.18 - guard * .44; leftAngle = .12 + guard * .48; weaponAngle = -.08 - guard * .35; break;
        case 'n': rightAngle = -.24 - guard * .56; leftAngle = .12 + guard * .48; weaponAngle = -.12 - guard * .31; break;
        case 'r': rightAngle = -.18 - guard * .45; leftAngle = .15 + guard * .38; weaponAngle = -.14 - guard * .3; break;
        case 'b': rightAngle = -.16 - guard * .02; leftAngle = .25 + guard * .05; weaponAngle = -.12; break;
        case 'q': rightAngle = -.3 - guard * .15; leftAngle = .18 + guard * .04; weaponAngle = -.25; break;
        case 'k': rightAngle = -.24 - guard * .08; leftAngle = .35 + guard * .09; weaponAngle = -.24; break;
      }
    } else if (stage === 'COMBAT_CLASH' && attacker) {
      const windup = smooth((time - Math.max(0, firstImpact - 560)) / 360);
      const strikeAt = (impact: number, span = 190) => outCubic((time - Math.max(0, impact - span)) / span);
      const strike = strikeAt(impactMs);
      const firstStrike = strikeAt(firstImpact, 170);
      const recovery = smooth((time - (lastImpact + 70)) / 350);
      switch (style) {
        case 'p':
          torsoLean = -.16 * windup + .38 * strike - .18 * recovery;
          rightAngle = -.62 - .68 * windup + .72 * strike + .32 * recovery;
          leftAngle = .6 + .22 * windup - .22 * recovery;
          rightLegAngle = -.16 * windup + .5 * strike - .22 * recovery;
          leftLegAngle = .12 * windup - .2 * strike + .18 * recovery;
          weaponAngle = -.43 - 1.12 * windup + 1.05 * strike + .34 * recovery;
          break;
        case 'n':
          torsoLean = -.2 * windup + .4 * strike - .1 * recovery;
          torsoYaw = -.28 * windup + .75 * strike;
          rightAngle = -.8 - .62 * windup - .56 * strike + 1.05 * recovery;
          leftAngle = .6 + .22 * windup - .35 * strike;
          rightLegAngle = -.35 * windup + .46 * strike;
          leftLegAngle = .22 * windup - .32 * strike;
          weaponAngle = -.43 - 1.15 * windup - .72 * strike + 1.06 * recovery;
          break;
        case 'r':
          torsoLean = -.12 - .24 * windup + .38 * strike - .08 * recovery;
          rightAngle = -.63 - .95 * windup - .52 * strike + 1.15 * recovery;
          leftAngle = .53 + .24 * windup - .1 * strike;
          rightLegAngle = -.12 * windup + .22 * strike;
          leftLegAngle = .1 * windup - .14 * strike;
          weaponAngle = -.44 - 1.1 * windup - .58 * strike + 1.08 * recovery;
          break;
        case 'b':
          torsoLean = -.04 - .1 * windup + .16 * strike - .08 * recovery;
          torsoYaw = Math.sin(time * .0028) * .08;
          rightAngle = -.18 - .75 * windup - .3 * strike + .3 * recovery;
          leftAngle = .24 + .86 * windup + .26 * strike - .32 * recovery;
          rightLegAngle = -.06 * windup + .08 * recovery;
          leftLegAngle = .05 * windup - .06 * recovery;
          weaponAngle = -.12 - .18 * windup + .12 * recovery;
          break;
        case 'q': {
          const secondStrike = strikeAt(impactMs, 205);
          const spin = smooth((time - Math.max(0, firstImpact - 270)) / Math.max(1, impactMs - firstImpact + 430));
          torsoYaw = spin * Math.PI * .9;
          torsoLean = Math.sin(spin * Math.PI * 2) * .16 - .08 * recovery;
          rightAngle = -.45 - 1.05 * windup + .78 * firstStrike - 1.25 * secondStrike + .5 * recovery;
          leftAngle = .22 + .56 * firstStrike + .35 * secondStrike - .3 * recovery;
          rightLegAngle = Math.sin(spin * Math.PI * 2) * .25;
          leftLegAngle = -rightLegAngle * .7;
          weaponAngle = -.25 - 1.05 * firstStrike + 1.15 * secondStrike + .38 * recovery;
          break;
        }
        case 'k':
          torsoLean = -.24 * windup + .45 * strike - .08 * recovery;
          rightAngle = -.32 - 1.5 * windup - .88 * strike + 1.12 * recovery;
          leftAngle = .44 + .34 * windup - .1 * strike;
          rightLegAngle = -.16 * windup + .3 * strike;
          leftLegAngle = .1 * windup - .16 * strike;
          weaponAngle = -.28 - 1.65 * windup - .95 * strike + 1.12 * recovery;
          break;
      }
    } else if (stage === 'COMBAT_CLASH') {
      const brace = smooth((time - Math.max(0, firstImpact - 540)) / 370);
      const finalHit = outCubic((time - Math.max(0, lastImpact - 70)) / 170);
      const stagger = smooth((time - lastImpact) / 220);
      torsoLean = .12 * brace - .5 * finalHit + .25 * stagger;
      torsoYaw = -.18 * finalHit;
      headSnap = -.3 * finalHit;
      rightAngle = -.62 - .25 * brace + .48 * finalHit + .12 * stagger;
      leftAngle = .6 + .35 * brace + .36 * finalHit;
      rightLegAngle = -.12 * brace + .3 * finalHit;
      leftLegAngle = .1 * brace - .24 * finalHit;
      weaponAngle = -.43 - .25 * brace + .55 * finalHit;
    } else if (stage === 'COMBAT_RESOLUTION') {
      const fall = inCubic(time / 520);
      const recover = outCubic(time / 450);
      if (attacker) {
        torsoLean = .16 * (1 - recover);
        rightAngle = -.72 * (1 - recover);
        leftAngle = .38 * (1 - recover);
        weaponAngle = -.45 * (1 - recover);
      } else {
        torsoLean = .18 + fall * 1.08;
        torsoYaw = -.18 * fall;
        headSnap = .55 * fall;
        rightAngle = -.35 - fall * 1.2;
        leftAngle = .4 + fall * 1.3;
        rightLegAngle = fall * .7;
        leftLegAngle = -fall * .48;
        weaponAngle = -.35 - fall;
      }
    }

    const transition = poseTransition.current?.stage === stage ? poseTransition.current : null;
    const blend = transition ? smooth(time / 185) : 1;
    const mix = (from: number, to: number) => from + (to - from) * blend;
    const pose: CombatBonePose = {
      torsoLean: mix(transition?.from.torsoLean ?? torsoLean, torsoLean) * intensity,
      torsoYaw: mix(transition?.from.torsoYaw ?? torsoYaw, torsoYaw) * intensity,
      rightAngle: mix(transition?.from.rightAngle ?? rightAngle, rightAngle) * intensity,
      leftAngle: mix(transition?.from.leftAngle ?? leftAngle, leftAngle) * intensity,
      rightLegAngle: mix(transition?.from.rightLegAngle ?? rightLegAngle, rightLegAngle) * intensity,
      leftLegAngle: mix(transition?.from.leftLegAngle ?? leftLegAngle, leftLegAngle) * intensity,
      headSnap: mix(transition?.from.headSnap ?? headSnap, headSnap) * intensity,
      weaponAngle: mix(transition?.from.weaponAngle ?? weaponAngle, weaponAngle) * intensity,
      bodyOffsetY: mix(transition?.from.bodyOffsetY ?? fighter.current.position.y, fighter.current.position.y),
    };
    fighter.current.position.y = pose.bodyOffsetY;
    torso.current.rotation.set(0, pose.torsoYaw, pose.torsoLean);
    torso.current.position.y = 1.02 + bob;
    head.current.rotation.z = pose.headSnap + (stage === 'COMBAT_INTRO' ? Math.sin(time * .006) * .012 : 0);
    rightArm.current.rotation.z = pose.rightAngle;
    leftArm.current.rotation.z = pose.leftAngle;
    rightLeg.current.rotation.z = pose.rightLegAngle;
    leftLeg.current.rotation.z = pose.leftLegAngle;
    weapon.current.rotation.z = pose.weaponAngle;
    previousPose.current = { ...pose, torsoLean: pose.torsoLean / Math.max(intensity, .001), torsoYaw: pose.torsoYaw / Math.max(intensity, .001), rightAngle: pose.rightAngle / Math.max(intensity, .001), leftAngle: pose.leftAngle / Math.max(intensity, .001), rightLegAngle: pose.rightLegAngle / Math.max(intensity, .001), leftLegAngle: pose.leftLegAngle / Math.max(intensity, .001), headSnap: pose.headSnap / Math.max(intensity, .001), weaponAngle: pose.weaponAngle / Math.max(intensity, .001) };
    if (blend >= 1) poseTransition.current = null;
    if (chestLight.current) {
      const impactGlow = stage === 'COMBAT_CLASH' && combatTimeline.impactTriggered ? Math.max(0, 1 - combatTimeline.impactAgeMs / 360) : 0;
      chestLight.current.emissiveIntensity = .18 + Math.sin(time * .005) * .06 + impactGlow * (attacker ? .18 : .95);
    }
  });

  return <group ref={fighter} dispose={null}>
    {/* Boots and articulated legs */}
    <group ref={leftLeg} position={[-.18, .72, 0]}>
      <mesh position={[0, -.19, 0]} scale={[.15, .28, .16]} castShadow><capsuleGeometry args={[.42, .16, 6, 16]} /><meshPhysicalMaterial color={armor} metalness={.54} roughness={.25} clearcoat={.65} /></mesh>
      <mesh position={[.045, -.42, .09]} scale={[1.35, .65, 1.45]} castShadow><sphereGeometry args={[.12, 24, 18]} /><meshStandardMaterial color={shadowArmor} metalness={.4} roughness={.33} /></mesh>
    </group>
    <group ref={rightLeg} position={[.18, .72, 0]}>
      <mesh position={[0, -.19, 0]} scale={[.15, .28, .16]} castShadow><capsuleGeometry args={[.42, .16, 6, 16]} /><meshPhysicalMaterial color={armor} metalness={.54} roughness={.25} clearcoat={.65} /></mesh>
      <mesh position={[.045, -.42, .09]} scale={[1.35, .65, 1.45]} castShadow><sphereGeometry args={[.12, 24, 18]} /><meshStandardMaterial color={shadowArmor} metalness={.4} roughness={.33} /></mesh>
    </group>
    <mesh position={[0, .81, -.035]} scale={[.3, .16, .22]} castShadow><sphereGeometry args={[1, 32, 24]} /><meshPhysicalMaterial color={shadowArmor} metalness={.48} roughness={.3} /></mesh>

    {/* Torso, pauldron, glowing crest */}
    <group ref={torso} position={[0, 1.02, 0]}>
      <mesh position={[0, .25, 0]} scale={[.31, .43, .24]} castShadow receiveShadow><capsuleGeometry args={[.36, .48, 8, 20]} /><meshPhysicalMaterial color={armor} metalness={.62} roughness={.22} clearcoat={.84} clearcoatRoughness={.15} /></mesh>
      <mesh position={[.222, .32, .105]} rotation={[0, Math.PI / 2, -.22]} scale={[.018, .025, .2]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={.32} metalness={.55} roughness={.26} /></mesh>
      <mesh position={[.224, .2, .12]} rotation={[0, Math.PI / 2, .22]} scale={[.015, .018, .18]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={accentDark} emissive={accent} emissiveIntensity={.18} /></mesh>
      <mesh position={[.228, .42, .02]} scale={[.042, .052, .052]}><octahedronGeometry args={[1, 1]} /><meshStandardMaterial ref={chestLight} color={accent} emissive={accent} emissiveIntensity={.22} metalness={.18} roughness={.22} /></mesh>
      <mesh position={[-.36, .39, 0]} rotation={[0, 0, .18]} scale={[.26, .19, .22]} castShadow><sphereGeometry args={[1, 28, 20]} /><meshPhysicalMaterial color={metal} metalness={.72} roughness={.2} clearcoat={.74} /></mesh>
      <mesh position={[.36, .39, 0]} rotation={[0, 0, -.18]} scale={[.26, .19, .22]} castShadow><sphereGeometry args={[1, 28, 20]} /><meshPhysicalMaterial color={metal} metalness={.72} roughness={.2} clearcoat={.74} /></mesh>
      <mesh position={[0, -.03, -.02]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.22, .022, 10, 40]} /><meshStandardMaterial color={accentDark} metalness={.72} roughness={.23} /></mesh>
    </group>

    {/* Visored helm with a silhouette keyed to the chess role */}
    <group ref={head} position={[0, 1.79, 0]}>
      <mesh scale={[.245, .29, .23]} castShadow><sphereGeometry args={[1, 32, 24]} /><meshPhysicalMaterial color={armor} metalness={.74} roughness={.2} clearcoat={.92} /></mesh>
      <mesh position={[.205, -.035, -.075]} scale={[.024, .03, .028]}><sphereGeometry args={[1, 20, 16]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
      <mesh position={[.205, -.035, .075]} scale={[.024, .03, .028]}><sphereGeometry args={[1, 20, 16]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
      <mesh position={[.218, -.11, 0]} rotation={[0, Math.PI / 2, -.12]} scale={[.035, .055, .16]}><boxGeometry args={[1, 1, 1]} /><meshPhysicalMaterial color={metal} metalness={.78} roughness={.22} /></mesh>
      {piece.type === 'b' ? <mesh position={[-.08, .2, -.015]} rotation={[0, 0, -.12]} castShadow><coneGeometry args={[.25, .46, 8, 1]} /><meshStandardMaterial color={shadowArmor} metalness={.24} roughness={.48} /></mesh>
        : piece.type === 'r' ? <>
          <mesh position={[0, .245, 0]} castShadow><cylinderGeometry args={[.24, .18, .17, 8]} /><meshPhysicalMaterial color={metal} metalness={.72} roughness={.24} /></mesh>
          {[-.16, 0, .16].map((x) => <mesh key={x} position={[x, .36, 0]} castShadow><boxGeometry args={[.09, .17, .22]} /><meshPhysicalMaterial color={armor} metalness={.7} roughness={.22} /></mesh>)}
        </>
          : piece.type === 'q' || piece.type === 'k' || piece.type === 'p' ? <>
            {[-1, 0, 1].map((side) => <mesh key={side} position={[side * .14, .28 + (side === 0 ? .12 : 0), 0]} rotation={[0, 0, side * -.18]} castShadow><coneGeometry args={[.07, side === 0 ? .35 : .25, 18, 2]} /><meshStandardMaterial color={accent} metalness={.68} roughness={.2} emissive={accent} emissiveIntensity={.35} /></mesh>)}
          </> : <mesh position={[-.12, .26, -.06]} rotation={[0, 0, -.1]} castShadow><coneGeometry args={[.09, .34, 18, 2]} /><meshStandardMaterial color={accent} metalness={.5} roughness={.24} /></mesh>}
      {piece.type === 'n' && <mesh position={[-.19, .18, -.05]} rotation={[0, 0, -.5]} castShadow><coneGeometry args={[.09, .42, 20, 2]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={.48} /></mesh>}
    </group>

    {/* Arms rotate from the shoulder, giving each strike a readable anticipation and follow-through. */}
    <group ref={leftArm} position={[-.38, 1.4, 0]}>
      <mesh position={[0, -.2, 0]} scale={[.14, .25, .14]} castShadow><capsuleGeometry args={[.43, .18, 6, 14]} /><meshPhysicalMaterial color={armor} metalness={.56} roughness={.24} /></mesh>
      <mesh position={[0, -.42, .02]} scale={[.12, .2, .13]} castShadow><capsuleGeometry args={[.38, .16, 6, 14]} /><meshPhysicalMaterial color={metal} metalness={.7} roughness={.2} /></mesh>
      <mesh position={[0, -.55, .05]} scale={[.12, .13, .13]} castShadow><sphereGeometry args={[1, 20, 16]} /><meshStandardMaterial color={accentDark} metalness={.62} roughness={.25} /></mesh>
      {(piece.type === 'p' || piece.type === 'r' || role === 'defender') && <group position={[.05, -.35, .17]} rotation={[0, 0, -.15]}>
        <mesh scale={[.22, .31, .055]} castShadow><icosahedronGeometry args={[1, 1]} /><meshPhysicalMaterial color={shadowArmor} metalness={.42} roughness={.3} clearcoat={.6} /></mesh>
        <mesh position={[.04, .01, .057]} scale={[.12, .2, .012]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={.45} /></mesh>
      </group>}
    </group>
    <group ref={rightArm} position={[.38, 1.4, 0]}>
      <mesh position={[0, -.2, 0]} scale={[.14, .25, .14]} castShadow><capsuleGeometry args={[.43, .18, 6, 14]} /><meshPhysicalMaterial color={armor} metalness={.56} roughness={.24} /></mesh>
      <mesh position={[0, -.42, .02]} scale={[.12, .2, .13]} castShadow><capsuleGeometry args={[.38, .16, 6, 14]} /><meshPhysicalMaterial color={metal} metalness={.7} roughness={.2} /></mesh>
      <mesh position={[0, -.55, .05]} scale={[.12, .13, .13]} castShadow><sphereGeometry args={[1, 20, 16]} /><meshStandardMaterial color={accentDark} metalness={.62} roughness={.25} /></mesh>
      <group ref={weapon} position={[.03, -.55, .03]}>
        {piece.type === 'b' ? <>
          <mesh position={[0, -.08, 0]}><cylinderGeometry args={[.04, .055, .78, 12]} /><meshStandardMaterial color={metal} metalness={.62} roughness={.24} /></mesh>
          <mesh position={[0, .38, 0]}><icosahedronGeometry args={[.16, 2]} /><meshStandardMaterial color="#82eaff" emissive="#22bafa" emissiveIntensity={2.8} roughness={.12} /></mesh>
        </> : piece.type === 'r' ? <>
          <mesh position={[.18, -.1, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.045, .06, .8, 12]} /><meshStandardMaterial color="#4d3828" roughness={.48} /></mesh>
          <mesh position={[.52, -.1, 0]}><boxGeometry args={[.42, .23, .27]} /><meshPhysicalMaterial color={metal} metalness={.82} roughness={.19} clearcoat={.8} /></mesh>
          <mesh position={[.52, -.1, .145]}><boxGeometry args={[.22, .035, .012]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} /></mesh>
        </> : <>
          <mesh position={[.19, -.1, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[.025, .035, .56, 12]} /><meshStandardMaterial color="#49382c" roughness={.4} /></mesh>
          <mesh position={[.14, -.1, 0]}><boxGeometry args={[.05, .23, .11]} /><meshPhysicalMaterial color={accentDark} metalness={.7} roughness={.22} /></mesh>
          <mesh position={[.52 + bladeLength * .48, -.1, 0]}><boxGeometry args={[bladeLength, .055, .035]} /><meshPhysicalMaterial color={metal} metalness={.84} roughness={.17} clearcoat={.95} emissive={accent} emissiveIntensity={.16} /></mesh>
          <mesh position={[.52 + bladeLength, -.1, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[.055, .2, 5]} /><meshStandardMaterial color={accent} metalness={.64} roughness={.2} emissive={accent} emissiveIntensity={.45} /></mesh>
          {piece.type === 'q' && <mesh position={[.5, -.1, .09]} rotation={[0, 0, .2]}><boxGeometry args={[.72, .027, .02]} /><meshBasicMaterial color="#fff4c6" /></mesh>}
        </>}
      </group>
    </group>
    {/* A short armored mantle catches the rim light as the fighter turns. */}
    <mesh position={[-.17, 1.13, -.12]} rotation={[0, 0, -.08]} scale={[.08, .56, .29]} castShadow>
      <capsuleGeometry args={[.42, .36, 6, 12]} /><meshPhysicalMaterial color={shadowArmor} metalness={.18} roughness={.58} side={2} />
    </mesh>
  </group>;
}
