import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group, MeshBasicMaterial, PointLight } from 'three';
import { useGameStore } from '../store/useGameStore';
import { useLearningStore } from '../store/useLearningStore';
import { COMBAT_ARCHETYPES } from '../combat/archetypes';
import { isCombatCutscene } from '../combat/stateMachine';
import { advanceCombatTimeline, combatTimeline } from '../combat/timeline';
import { ChessPiece3D } from './ChessPiece3D';
import { CombatVfx3D } from './CombatVfx3D';
import { playChessSound } from './chessAudio';
import { useReducedMotion } from './useReducedMotion';

export function CombatRig3D() {
  const combat = useGameStore((state) => state.combat);
  const pieceTheme = useLearningStore((state) => state.pieceTheme);
  const animationLevel = useLearningStore((state) => state.pieceAnimation);
  const reducedMotion = useReducedMotion();
  const attacker = combat.attacker;
  const defender = combat.defender;
  const arena = useRef<Group>(null);
  const impactLight = useRef<PointLight>(null);
  const impactFlash = useRef<MeshBasicMaterial>(null);
  const previousStage = useRef(combat.stage);
  const soundedImpactIndex = useRef(0);
  const archetype = useMemo(() => attacker ? COMBAT_ARCHETYPES[attacker.type] : null, [attacker]);
  const arenaTiles = useMemo(() => Array.from({ length: 49 }, (_, index) => ({
    x: index % 7,
    z: Math.floor(index / 7),
    light: (index % 7 + Math.floor(index / 7)) % 2 === 0,
  })), []);

  useFrame((_, delta) => {
    if (previousStage.current !== combat.stage) {
      previousStage.current = combat.stage;
      soundedImpactIndex.current = 0;
    }
    advanceCombatTimeline(combat.stage, reducedMotion ? 0 : delta, archetype?.impactMs ?? 600, archetype?.hitstopMs ?? 100, archetype?.impactMarkersMs);
    const soundTheme = useLearningStore.getState().soundTheme;
    if (combat.stage === 'COMBAT_CLASH' && reducedMotion && soundedImpactIndex.current === 0) {
      soundedImpactIndex.current = 1;
      playChessSound('capture', soundTheme);
    } else if (combat.stage === 'COMBAT_CLASH' && combatTimeline.impactIndex > soundedImpactIndex.current) {
      soundedImpactIndex.current = combatTimeline.impactIndex;
      playChessSound('capture', soundTheme);
    } else if (combat.stage === 'COMBAT_RESOLUTION' && combat.skipFight && soundedImpactIndex.current === 0) {
      soundedImpactIndex.current = 1;
      playChessSound('capture', soundTheme);
    }
    if (arena.current && !reducedMotion) arena.current.rotation.y = Math.sin(combatTimeline.elapsedMs * .0016) * .012;
    const flash = combatTimeline.impactTriggered ? Math.max(0, 1 - combatTimeline.impactAgeMs / 330) : 0;
    if (impactLight.current) impactLight.current.intensity = 1.15 + flash * 13;
    if (impactFlash.current) impactFlash.current.opacity = flash * 0.9;
  });

  if (!isCombatCutscene(combat.stage) || !attacker || !defender || !archetype) return null;
  return <group>
    <group ref={arena}>
      <mesh position={[0, -.095, 0]} receiveShadow>
        <boxGeometry args={[5.86, .16, 5.86]} />
        <meshPhysicalMaterial color="#080a0f" metalness={.62} roughness={.19} clearcoat={1} clearcoatRoughness={.12} />
      </mesh>
      {arenaTiles.map(({ x, z, light }) => <mesh key={`${x}-${z}`} position={[(x - 3) * .82, -.008, (z - 3) * .82]} receiveShadow>
        <boxGeometry args={[.805, .028, .805]} />
        <meshPhysicalMaterial color={light ? '#e6e4dd' : '#141820'} metalness={light ? .16 : .42} roughness={light ? .24 : .2} clearcoat={.72} clearcoatRoughness={.18} />
      </mesh>)}
      <mesh position={[0, .012, -2.91]}><boxGeometry args={[5.92, .025, .035]} /><meshBasicMaterial color="#c18a37" transparent opacity={.7} /></mesh>
      <mesh position={[0, .012, 2.91]}><boxGeometry args={[5.92, .025, .035]} /><meshBasicMaterial color="#c18a37" transparent opacity={.7} /></mesh>
      <mesh position={[-2.91, .012, 0]}><boxGeometry args={[.035, .025, 5.92]} /><meshBasicMaterial color="#c18a37" transparent opacity={.7} /></mesh>
      <mesh position={[2.91, .012, 0]}><boxGeometry args={[.035, .025, 5.92]} /><meshBasicMaterial color="#c18a37" transparent opacity={.7} /></mesh>
    </group>
    <mesh position={[0.48, 1.03, 0]} rotation={[0, 0, Math.PI / 4]}>
      <planeGeometry args={[2.8, 2.8]} /><meshBasicMaterial ref={impactFlash} color="#ffe5ab" transparent opacity={0} depthWrite={false} side={2} />
    </mesh>
    <pointLight ref={impactLight} position={[0.48, 1.18, 0]} color="#ffc45b" intensity={1.15} distance={8} />
    <pointLight position={[-1.7, 2.5, 1.6]} color="#ffc45b" intensity={2.8} distance={7} />
    <pointLight position={[1.75, 2.05, -1]} color="#72dfff" intensity={3} distance={6.5} />
    <group position={[-1.28, 0.03, 0.12]}>
      <ChessPiece3D piece={attacker} pieceTheme={pieceTheme} animationLevel={reducedMotion ? 'off' : animationLevel} position={[0, 0, 0]} combatRole="attacker" combatStyle={attacker.type} combatStage={combat.stage} combatDuration={archetype.durationMs} combatImpactMs={archetype.impactMs} />
    </group>
    <group position={[1.28, 0.03, -0.08]} rotation={[0, Math.PI, 0]}>
      <ChessPiece3D piece={defender} pieceTheme={pieceTheme} animationLevel={reducedMotion ? 'off' : animationLevel} position={[0, 0, 0]} combatRole="defender" combatStyle={attacker.type} combatStage={combat.stage} combatDuration={archetype.durationMs} combatImpactMs={archetype.impactMs} />
    </group>
    {!reducedMotion && <group position={[0.48, 0, 0]}><CombatVfx3D kind={archetype.vfx} stage={combat.stage} impactMs={archetype.impactMs} /></group>}
  </group>;
}
