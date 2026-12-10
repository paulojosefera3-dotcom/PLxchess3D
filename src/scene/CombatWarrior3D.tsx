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
  animationLevel: 'off' | 'low' | 'medium' | 'high';
}

const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const smooth = (value: number): number => { const t = clamp01(value); return t * t * (3 - 2 * t); };
const outCubic = (value: number): number => 1 - (1 - clamp01(value)) ** 3;
const inCubic = (value: number): number => clamp01(value) ** 3;
const outBack = (value: number): number => { const t = clamp01(value) - 1; return 1 + 2.3 * t * t * t + 1.3 * t * t; };
const strength = (level: CombatWarrior3DProps['animationLevel']): number => level === 'off' ? 0 : level === 'low' ? .58 : level === 'high' ? 1.18 : 1;

const scaleFor: Record<PieceType, number> = { p: .9, n: 1, b: .94, r: 1.08, q: .98, k: 1.1 };

/** Stylized, poseable fighters that emerge from the chess pieces during capture cutscenes. */
export function CombatWarrior3D({ piece, role, style, stage, impactMs, animationLevel }: CombatWarrior3DProps) {
  const fighter = useRef<Group>(null);
  const torso = useRef<Group>(null);
  const head = useRef<Group>(null);
  const rightArm = useRef<Group>(null);
  const leftArm = useRef<Group>(null);
  const rightLeg = useRef<Group>(null);
  const leftLeg = useRef<Group>(null);
  const weapon = useRef<Group>(null);
  const chestLight = useRef<MeshStandardMaterial>(null);
  const intensity = strength(animationLevel);
  const attacker = role === 'attacker';
  const armor = piece.color === 'b' ? '#101318' : '#d9d5ca';
  const shadowArmor = piece.color === 'b' ? '#07090d' : '#99978e';
  const metal = piece.color === 'b' ? '#4d555f' : '#aaa18e';
  const accent = attacker ? '#f4ba4d' : '#73dfff';
  const accentDark = attacker ? '#9e621d' : '#237dbe';
  const bodySize = scaleFor[piece.type];
  const bladeLength = piece.type === 'p' ? .68 : piece.type === 'r' || piece.type === 'k' ? .92 : .8;

  useFrame(() => {
    if (!fighter.current || !torso.current || !head.current || !rightArm.current || !leftArm.current || !rightLeg.current || !leftLeg.current || !weapon.current) return;
    const time = combatTimeline.elapsedMs;
    const bob = Math.sin(time * .008) * .022 * intensity;
    const intro = stage === 'COMBAT_INTRO' ? outBack(time / 410) : 1;
    fighter.current.scale.setScalar(bodySize * Math.max(.001, intro));
    fighter.current.position.y = stage === 'COMBAT_INTRO' ? (1 - smooth(time / 410)) * -.28 : bob;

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
      rightAngle = -.18 - guard * .62;
      leftAngle = .12 + guard * .48;
      weaponAngle = -.08 - guard * .35;
    } else if (stage === 'COMBAT_CLASH' && attacker) {
      const windup = smooth((time - Math.max(0, impactMs - 300)) / Math.min(220, impactMs));
      const strike = outCubic((time - Math.max(0, impactMs - 100)) / 145);
      const recovery = outCubic((time - impactMs - 100) / 250);
      switch (style) {
        case 'p':
          torsoLean = -.18 * (1 - strike) + .36 * strike - .16 * recovery;
          rightAngle = -.68 - .46 * windup - .7 * strike + .62 * recovery;
          leftAngle = .55 + .25 * strike;
          rightLegAngle = -.22 * strike;
          weaponAngle = -.45 - .58 * windup - .9 * strike + .68 * recovery;
          break;
        case 'n':
          torsoLean = -.28 * (1 - strike) + .42 * strike - .14 * recovery;
          torsoYaw = -.3 + .9 * strike;
          rightAngle = -.28 - 1.3 * windup - .6 * strike + .8 * recovery;
          leftAngle = .55 - .4 * strike;
          rightLegAngle = -.48 * strike;
          leftLegAngle = .24 * strike;
          weaponAngle = -.18 - 1.6 * windup - 1.12 * strike + 1.2 * recovery;
          break;
        case 'r':
          torsoLean = -.14 - .34 * windup + .42 * strike - .16 * recovery;
          rightAngle = -.42 - 1.55 * windup - .92 * strike + 1.2 * recovery;
          leftAngle = .42 + .32 * windup;
          rightLegAngle = -.16 * strike;
          weaponAngle = -.42 - 1.75 * windup - .96 * strike + 1.1 * recovery;
          break;
        case 'b':
          torsoLean = -.04 - .1 * windup + .14 * strike;
          rightAngle = -.2 - .8 * windup - .26 * strike + .35 * recovery;
          leftAngle = .28 + .8 * windup + .2 * strike;
          weaponAngle = -.16 - .12 * windup;
          break;
        case 'q': {
          const comboOne = outCubic((time - 25) / 125);
          const comboTwo = outCubic((time - 365) / 135);
          const spin = smooth(time / Math.max(impactMs + 130, 1));
          torsoYaw = spin * Math.PI * 1.55;
          torsoLean = -.12 + Math.sin(time * .011) * .22;
          rightAngle = -.55 - comboOne * 1.1 + comboTwo * 1.48;
          leftAngle = .24 + comboOne * .88 - comboTwo * .92;
          rightLegAngle = Math.sin(time * .011) * .22;
          leftLegAngle = -rightLegAngle;
          weaponAngle = -.38 - comboOne * 1.35 + comboTwo * 1.6;
          break;
        }
        case 'k':
          torsoLean = -.32 * windup + .5 * strike - .12 * recovery;
          rightAngle = -.32 - 1.7 * windup - .98 * strike + 1.2 * recovery;
          leftAngle = .54 + .28 * windup;
          rightLegAngle = -.22 * strike;
          weaponAngle = -.32 - 1.9 * windup - 1.1 * strike + 1.15 * recovery;
          break;
      }
    } else if (stage === 'COMBAT_CLASH') {
      const brace = smooth((time - Math.max(0, impactMs - 250)) / 180);
      const hit = outCubic((time - impactMs) / 190);
      const settle = outCubic((time - impactMs - 190) / 250);
      torsoLean = .12 * brace - .54 * hit + .12 * settle;
      torsoYaw = -.12 * hit;
      headSnap = -.32 * hit;
      rightAngle = -.36 - .3 * brace + .38 * hit;
      leftAngle = .42 + .72 * brace + .3 * hit;
      rightLegAngle = .22 * hit;
      leftLegAngle = -.16 * hit;
      weaponAngle = -.22 - .42 * brace + .6 * hit;
    } else if (stage === 'COMBAT_RESOLUTION') {
      const fall = inCubic(time / 520);
      const recover = outCubic(time / 380);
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

    torso.current.rotation.set(0, torsoYaw * intensity, torsoLean * intensity);
    torso.current.position.y = 1.02 + bob;
    head.current.rotation.z = headSnap * intensity + (stage === 'COMBAT_INTRO' ? Math.sin(time * .006) * .02 : 0);
    rightArm.current.rotation.z = rightAngle * intensity;
    leftArm.current.rotation.z = leftAngle * intensity;
    rightLeg.current.rotation.z = rightLegAngle * intensity;
    leftLeg.current.rotation.z = leftLegAngle * intensity;
    weapon.current.rotation.z = weaponAngle * intensity;
    if (chestLight.current) {
      const impactGlow = stage === 'COMBAT_CLASH' && combatTimeline.impactTriggered ? Math.max(0, 1 - combatTimeline.impactAgeMs / 360) : 0;
      chestLight.current.emissiveIntensity = .55 + Math.sin(time * .008) * .2 + impactGlow * (attacker ? .55 : 2.4);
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
      <mesh position={[.105, .32, .222]} rotation={[0, 0, -.22]} scale={[.2, .025, .018]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} metalness={.55} roughness={.22} /></mesh>
      <mesh position={[.12, .2, .225]} rotation={[0, 0, .22]} scale={[.18, .018, .015]}><boxGeometry args={[1, 1, 1]} /><meshStandardMaterial color={accentDark} emissive={accent} emissiveIntensity={.65} /></mesh>
      <mesh position={[.02, .42, .225]} scale={[.085, .085, .04]}><octahedronGeometry args={[1, 1]} /><meshStandardMaterial ref={chestLight} color={accent} emissive={accent} emissiveIntensity={.7} metalness={.18} roughness={.16} /></mesh>
      <mesh position={[-.36, .39, 0]} rotation={[0, 0, .18]} scale={[.26, .19, .22]} castShadow><sphereGeometry args={[1, 28, 20]} /><meshPhysicalMaterial color={metal} metalness={.72} roughness={.2} clearcoat={.74} /></mesh>
      <mesh position={[.36, .39, 0]} rotation={[0, 0, -.18]} scale={[.26, .19, .22]} castShadow><sphereGeometry args={[1, 28, 20]} /><meshPhysicalMaterial color={metal} metalness={.72} roughness={.2} clearcoat={.74} /></mesh>
      <mesh position={[0, -.03, -.02]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[.22, .022, 10, 40]} /><meshStandardMaterial color={accentDark} metalness={.72} roughness={.23} /></mesh>
    </group>

    {/* Visored helm with a silhouette keyed to the chess role */}
    <group ref={head} position={[0, 1.79, 0]}>
      <mesh scale={[.245, .29, .23]} castShadow><sphereGeometry args={[1, 32, 24]} /><meshPhysicalMaterial color={armor} metalness={.74} roughness={.2} clearcoat={.92} /></mesh>
      <mesh position={[.12, -.035, .19]} scale={[.11, .034, .04]}><sphereGeometry args={[1, 20, 16]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>
      <mesh position={[.1, -.11, .18]} rotation={[0, 0, -.12]} scale={[.16, .055, .035]}><boxGeometry args={[1, 1, 1]} /><meshPhysicalMaterial color={metal} metalness={.78} roughness={.18} /></mesh>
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
