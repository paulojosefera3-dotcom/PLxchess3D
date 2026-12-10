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
    if (arena.current && !reducedMotion) arena.current.rotation.y += delta * (combat.stage === 'COMBAT_INTRO' ? 0.22 : 0.95);
    const flash = combatTimeline.impactTriggered ? Math.max(0, 1 - combatTimeline.impactAgeMs / 330) : 0;
    if (impactLight.current) impactLight.current.intensity = 1.8 + flash * 11;
    if (impactFlash.current) impactFlash.current.opacity = flash * 0.9;
  });

  if (!isCombatCutscene(combat.stage) || !attacker || !defender || !archetype) return null;
  return <group>
    <group ref={arena}>
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <cylinderGeometry args={[2.8, 3.05, 0.17, 64]} /><meshToonMaterial color="#382937" />
      </mesh>
      <mesh position={[0, 0.075, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[2.12, 2.2, 64]} /><meshBasicMaterial color={attacker.color === 'w' ? '#e7b66e' : '#c65a65'} transparent opacity={0.58} side={2} />
      </mesh>
    </group>
    <mesh position={[0, 1.03, 0]} rotation={[0, 0, Math.PI / 4]}>
      <planeGeometry args={[2.8, 2.8]} /><meshBasicMaterial ref={impactFlash} color="#fff4dc" transparent opacity={0} depthWrite={false} side={2} />
    </mesh>
    <pointLight ref={impactLight} position={[0, 1.2, 0]} color={attacker.color === 'w' ? '#ffe3a5' : '#ff657a'} intensity={1.8} distance={8} />
    <pointLight position={[-1.3, 2.6, 0.4]} color={attacker.color === 'w' ? '#ffd89a' : '#ff777f'} intensity={2.1} distance={7} />
    <pointLight position={[1.4, 1.8, -0.3]} color={defender.color === 'w' ? '#f6d69a' : '#bd526b'} intensity={1.5} distance={6} />
    <group position={[-1.28, 0.03, 0.12]}>
      <ChessPiece3D piece={attacker} pieceTheme={pieceTheme} animationLevel={reducedMotion ? 'off' : animationLevel} position={[0, 0, 0]} combatRole="attacker" combatStyle={attacker.type} combatStage={combat.stage} combatDuration={archetype.durationMs} combatImpactMs={archetype.impactMs} />
    </group>
    <group position={[1.28, 0.03, -0.08]} rotation={[0, Math.PI, 0]}>
      <ChessPiece3D piece={defender} pieceTheme={pieceTheme} animationLevel={reducedMotion ? 'off' : animationLevel} position={[0, 0, 0]} combatRole="defender" combatStyle={attacker.type} combatStage={combat.stage} combatDuration={archetype.durationMs} combatImpactMs={archetype.impactMs} />
    </group>
    {!reducedMotion && <CombatVfx3D kind={archetype.vfx} stage={combat.stage} impactMs={archetype.impactMs} />}
  </group>;
}
