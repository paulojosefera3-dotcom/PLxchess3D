import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { VfxKind } from '../combat/archetypes';
import type { CombatStage } from '../combat/types';
import { combatTimeline } from '../combat/timeline';

interface CombatVfx3DProps { kind: VfxKind; stage: CombatStage; impactMs: number; impactMarkersMs?: readonly number[] }
const clamp01 = (value: number): number => Math.max(0, Math.min(1, value));
const easeOut = (value: number): number => 1 - (1 - clamp01(value)) ** 3;

export function CombatVfx3D({ kind, stage, impactMs, impactMarkersMs }: CombatVfx3DProps) {
  const root = useRef<THREE.Group>(null);
  const slash = useRef<THREE.Group>(null);
  const slashMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const slashCoreMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const comboTrailA = useRef<THREE.MeshBasicMaterial>(null);
  const comboTrailB = useRef<THREE.MeshBasicMaterial>(null);
  const shockwave = useRef<THREE.Group>(null);
  const shockMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const beam = useRef<THREE.Group>(null);
  const beamMaterial = useRef<THREE.MeshBasicMaterial>(null);
  const material = useRef<THREE.PointsMaterial>(null);
  const geometry = useRef<THREE.BufferGeometry>(null);
  const sparks = useRef<THREE.Group>(null);
  const { particles, origins } = useMemo(() => {
    const values = new Float32Array(96 * 3);
    const start = new Float32Array(96 * 3);
    for (let i = 0; i < 96; i += 1) {
      const angle = i * 2.399;
      const radius = 0.14 + (i % 13) * 0.052;
      start[i * 3] = Math.cos(angle) * radius;
      start[i * 3 + 1] = 0.52 + (i % 9) * 0.085;
      start[i * 3 + 2] = Math.sin(angle) * radius;
      values.set(start.subarray(i * 3, i * 3 + 3), i * 3);
    }
    return { particles: values, origins: start };
  }, []);
  const slashGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-1.18, -0.08);
    shape.quadraticCurveTo(-0.25, 0.38, 1.16, 0.08);
    shape.quadraticCurveTo(0.42, 0.18, -1.18, -0.08);
    return new THREE.ShapeGeometry(shape, 24);
  }, []);

  useFrame(() => {
    const elapsed = combatTimeline.elapsedMs;
    const impactAge = combatTimeline.impactAgeMs;
    const didImpact = combatTimeline.impactTriggered;
    const resolution = stage === 'COMBAT_RESOLUTION';
    const finish = clamp01(elapsed / 760);
    const impactFade = didImpact ? Math.max(0, 1 - impactAge / 520) : 0;
    const firstMarker = impactMarkersMs?.[0] ?? Math.max(0, impactMs - 440);
    const queenFirstHit = stage === 'COMBAT_CLASH' && kind === 'combo' ? Math.max(0, 1 - Math.abs(elapsed - firstMarker) / 165) : 0;
    const queenFinalHit = stage === 'COMBAT_CLASH' && kind === 'combo' ? Math.max(0, 1 - Math.abs(elapsed - impactMs) / 155) : 0;
    const trailWindow = stage === 'COMBAT_CLASH'
      ? kind === 'combo' ? Math.max(queenFirstHit, queenFinalHit) : Math.max(0, 1 - Math.abs(elapsed - impactMs) / 230)
      : 0;
    const sparkPulse = Math.max(impactFade, queenFirstHit * 0.92, queenFinalHit * 0.92);

    if (root.current) {
      const introPulse = stage === 'COMBAT_INTRO' ? 0.78 + Math.sin(elapsed * 0.009) * 0.035 : 1;
      const hitPulse = didImpact ? 1 + impactFade * 0.2 : 1;
      root.current.scale.setScalar(introPulse * hitPulse * (resolution ? 1 + finish * 0.48 : 1));
      root.current.rotation.y = Math.sin(elapsed * 0.002) * 0.08;
    }
    if (slash.current) {
      const slashStart = kind === 'combo' ? elapsed < firstMarker + 120 ? firstMarker - 150 : impactMs - 180 : impactMs - 250;
      const slashProgress = easeOut((elapsed - slashStart) / 330);
      const cutDirection = kind === 'combo' && elapsed < firstMarker + 120 ? -1 : 1;
      slash.current.rotation.set(0.08, cutDirection * 0.12 + Math.sin(elapsed * 0.0018) * 0.12, cutDirection * 0.48 + slashProgress * 0.82);
      slash.current.scale.setScalar(0.78 + slashProgress * 0.32 + impactFade * 0.16);
    }
    if (slashMaterial.current) slashMaterial.current.opacity = stage === 'COMBAT_INTRO' ? 0 : trailWindow * 0.48 + impactFade * 0.25;
    if (slashCoreMaterial.current) slashCoreMaterial.current.opacity = stage === 'COMBAT_INTRO' ? 0 : trailWindow * 0.66 + impactFade * 0.22;
    if (comboTrailA.current) comboTrailA.current.opacity = trailWindow * 0.62 + impactFade * 0.18;
    if (comboTrailB.current) comboTrailB.current.opacity = trailWindow * 0.58 + impactFade * 0.16;
    if (shockwave.current) {
      const wave = didImpact ? 0.25 + easeOut(impactAge / 390) * 2.8 : 0.001;
      shockwave.current.scale.setScalar(Math.max(0.001, wave));
      shockwave.current.rotation.y = elapsed * 0.002;
    }
    if (shockMaterial.current) shockMaterial.current.opacity = didImpact ? impactFade * 0.82 : 0;
    if (beam.current) {
      const charge = stage === 'COMBAT_INTRO' ? 0.1 + Math.sin(elapsed * 0.016) * 0.05 : easeOut((elapsed - (impactMs - 240)) / 240);
      beam.current.scale.set(0.45 + charge * 0.78, 0.7 + charge * 0.4, 0.7 + charge * 0.4);
      beam.current.position.x = -0.92 + easeOut((elapsed - (impactMs - 190)) / 190) * 1.72;
    }
    if (beamMaterial.current) {
      beamMaterial.current.opacity = stage === 'COMBAT_INTRO' ? 0.18 : Math.max(0, (stage === 'COMBAT_CLASH' ? 0.18 + trailWindow * 0.72 : 0) + impactFade * 0.25);
    }

    if (geometry.current) {
      const attribute = geometry.current.getAttribute('position') as THREE.BufferAttribute;
      const scatter = resolution ? finish * 2.2 : didImpact ? impactFade * 1.45 : stage === 'COMBAT_INTRO' ? 0.04 : 0;
      for (let i = 0; i < particles.length; i += 3) {
        const index = i / 3;
        const angle = index * 2.399;
        particles[i] = origins[i] + Math.cos(angle) * scatter;
        particles[i + 1] = origins[i + 1] + (didImpact ? impactFade * ((index % 7) * 0.12 + 0.12) : 0) + (resolution ? finish * 0.72 : 0);
        particles[i + 2] = origins[i + 2] + Math.sin(angle) * scatter;
      }
      attribute.needsUpdate = true;
      geometry.current.computeBoundingSphere();
    }
    if (material.current) {
      material.current.opacity = resolution ? 0.9 * (1 - finish * 0.65) : didImpact ? impactFade : stage === 'COMBAT_INTRO' ? 0.2 : Math.max(trailWindow * 0.58, sparkPulse * 0.72);
      material.current.size = combatTimeline.frozen ? 0.13 : didImpact ? 0.1 : 0.065;
    }
    if (sparks.current) {
      sparks.current.children.forEach((spark, index) => {
        if (!(spark instanceof THREE.Mesh)) return;
        const base = spark.userData.basePosition as THREE.Vector3 | undefined;
        if (!base) spark.userData.basePosition = spark.position.clone();
        const origin = spark.userData.basePosition as THREE.Vector3;
        const angle = index * 0.77;
        const burst = sparkPulse * (0.16 + (index % 4) * 0.035);
        spark.position.set(origin.x + Math.cos(angle) * burst, origin.y + sparkPulse * (index % 3) * 0.08, origin.z + Math.sin(angle) * burst);
        spark.rotation.set(angle * 0.7, angle, angle * 1.3 + elapsed * 0.008);
        spark.scale.setScalar(0.65 + sparkPulse * 1.5);
        const sparkMaterial = spark.material as THREE.MeshBasicMaterial;
        sparkMaterial.opacity = stage === 'COMBAT_CLASH' ? sparkPulse * (0.78 + (index % 3) * 0.1) : resolution ? Math.max(0, 0.5 - finish * 0.45) : 0.02;
      });
    }
  });

  if (stage !== 'COMBAT_INTRO' && stage !== 'COMBAT_CLASH' && stage !== 'COMBAT_RESOLUTION') return null;
  const color = kind === 'arcane' ? '#78bed5' : kind === 'royal' ? '#d3ae70' : kind === 'shockwave' ? '#bc9254' : '#ead7ad';
  const resolving = stage === 'COMBAT_RESOLUTION';
  const hasSlash = kind === 'slash' || kind === 'combo' || kind === 'royal';
  return <group ref={root}>
    {kind === 'arcane' && <>
      <group ref={beam} position={[-0.92, 1.03, 0]} rotation={[0, 0, Math.PI / 2]}>
        <mesh><cylinderGeometry args={[0.075, 0.2, 2.35, 12]} /><meshBasicMaterial ref={beamMaterial} color="#9beaff" transparent opacity={0.2} depthWrite={false} /></mesh>
        <mesh><cylinderGeometry args={[0.025, 0.045, 2.42, 8]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.88} depthWrite={false} /></mesh>
      </group>
      <mesh position={[-1.0, 1.15, 0]}><icosahedronGeometry args={[0.25, 1]} /><meshStandardMaterial color="#adf1ff" emissive="#57b8ff" emissiveIntensity={2.1} /></mesh>
    </>}
    {hasSlash && <group ref={slash} position={[0, 1.08, 0]}>
      <mesh geometry={slashGeometry}><meshBasicMaterial ref={slashMaterial} color={color} transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={slashGeometry} position={[0, 0, 0.025]} scale={0.88}><meshBasicMaterial ref={slashCoreMaterial} color="#fffaf0" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} /></mesh>
    </group>}
    {(kind === 'shockwave' || kind === 'royal') && <group ref={shockwave} position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh><ringGeometry args={[0.38, 0.56, 56]} /><meshBasicMaterial ref={shockMaterial} color={color} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh><ringGeometry args={[0.58, 0.64, 56]} /><meshBasicMaterial color="#fff2c4" transparent opacity={0.34} side={THREE.DoubleSide} depthWrite={false} /></mesh>
    </group>}
    {kind === 'combo' && <>
      <mesh position={[-0.38, 0.86, 0.08]} rotation={[0, 0, -0.82]}><boxGeometry args={[2.05, 0.035, 0.035]} /><meshBasicMaterial ref={comboTrailA} color="#fff8df" transparent opacity={0} depthWrite={false} /></mesh>
      <mesh position={[0.38, 1.12, -0.06]} rotation={[0, 0, 0.5]}><boxGeometry args={[1.75, 0.03, 0.03]} /><meshBasicMaterial ref={comboTrailB} color="#ffd88b" transparent opacity={0} depthWrite={false} /></mesh>
    </>}
    {kind === 'royal' && <mesh position={[0, 1.18, 0]} rotation={[0.5, 0.3, 0.75]}>
      <torusGeometry args={[0.78, 0.036, 6, 38, Math.PI * 1.05]} /><meshBasicMaterial color="#fff5d5" transparent opacity={0.56} depthWrite={false} />
    </mesh>}
    <points position={[0, resolving ? 0.3 : 0, 0]}>
      <bufferGeometry ref={geometry}><bufferAttribute attach="attributes-position" args={[particles, 3]} /></bufferGeometry>
      <pointsMaterial ref={material} color={resolving ? '#f4a06b' : color} size={0.08} transparent opacity={0.75} depthWrite={false} sizeAttenuation />
    </points>
    {(stage === 'COMBAT_CLASH' || resolving) && <group ref={sparks}>{Array.from({ length: 11 }, (_, i) => <mesh key={i} position={[Math.cos(i * 0.77) * (0.48 + (i % 3) * 0.13), 0.9 + (i % 4) * 0.21, Math.sin(i * 0.77) * (0.28 + (i % 2) * 0.16)]}>
      <icosahedronGeometry args={[0.045 + (i % 3) * 0.019, 0]} /><meshBasicMaterial color={['#fff5d3', '#75ddff', '#f4bd58'][i % 3]} transparent opacity={0.22} />
    </mesh>)}</group>}
  </group>;
}
