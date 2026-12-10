import { useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { useGameStore } from '../store/useGameStore';
import { COMBAT_ARCHETYPES } from '../combat/archetypes';
import { combatTimeline } from '../combat/timeline';
import type { CombatStage } from '../combat/types';
import { useReducedMotion } from './useReducedMotion';

interface CameraMemory {
  returnPosition: Vector3;
  returnTarget: Vector3;
  duelPosition: Vector3;
  duelTarget: Vector3;
}

const smoothStep = (value: number): number => {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
};

export function CameraRig() {
  const camera = useThree((state) => state.camera);
  const stage = useGameStore((state) => state.combat.stage);
  const attacker = useGameStore((state) => state.combat.attacker);
  const controls = useRef<OrbitControlsImpl>(null!);
  const reducedMotion = useReducedMotion();
  const previousStage = useRef<CombatStage | null>(null);
  const memory = useRef<CameraMemory | null>(null);
  const activeArchetype = attacker ? COMBAT_ARCHETYPES[attacker.type] : null;

  useLayoutEffect(() => {
    camera.up.set(0, 1, 0);
    camera.position.set(0, 15, 10);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }, [camera]);

  useFrame(() => {
    const orbit = controls.current;
    const isCinematic = !reducedMotion && (stage === 'COMBAT_INTRO' || stage === 'COMBAT_CLASH' || stage === 'COMBAT_RESOLUTION');
    if (orbit) orbit.enabled = !isCinematic;
    if (reducedMotion && stage.startsWith('COMBAT_')) {
      memory.current = null;
      previousStage.current = stage;
      return;
    }

    if (stage === 'COMBAT_INTRO' && previousStage.current !== 'COMBAT_INTRO' && activeArchetype) {
      const target = orbit?.target.clone() ?? new Vector3(0, 0, 0);
      const duelTarget = new Vector3(0, 0.78, 0);
      const yaw = activeArchetype.camera.yaw;
      const distance = activeArchetype.camera.distance;
      const duelPosition = duelTarget.clone().add(new Vector3(Math.sin(yaw) * distance, activeArchetype.camera.height, Math.cos(yaw) * distance));
      memory.current = { returnPosition: camera.position.clone(), returnTarget: target, duelPosition, duelTarget };
    }

    const shot = memory.current;
    if (shot && stage === 'COMBAT_INTRO') {
      const amount = smoothStep(combatTimeline.elapsedMs / Math.min(680, (activeArchetype?.introMs ?? 680) * 0.9));
      camera.position.lerpVectors(shot.returnPosition, shot.duelPosition, amount);
      const target = shot.returnTarget.clone().lerp(shot.duelTarget, amount);
      orbit?.target.copy(target);
      camera.lookAt(target);
    } else if (shot && stage === 'COMBAT_CLASH') {
      const target = shot.duelTarget.clone();
      const markers = activeArchetype?.impactMarkersMs ?? [activeArchetype?.impactMs ?? 600];
      let cameraPunch = 0;
      for (const marker of markers) {
        const windIn = smoothStep((combatTimeline.elapsedMs - (marker - 300)) / 300);
        const windOut = 1 - smoothStep((combatTimeline.elapsedMs - (marker + 120)) / 390);
        cameraPunch = Math.max(cameraPunch, windIn * windOut);
      }
      const cameraTrack = smoothStep(combatTimeline.elapsedMs / Math.max(1, (activeArchetype?.durationMs ?? 1300) * 0.82));
      target.x += cameraTrack * 0.2;
      const toShot = shot.duelPosition.clone().sub(shot.duelTarget);
      toShot.setLength(Math.max(3.55, toShot.length() - cameraPunch * 0.72));
      camera.position.copy(target).add(toShot);
      const lateral = new Vector3().crossVectors(toShot.clone().normalize(), camera.up).normalize();
      const cameraCut = Math.sin(combatTimeline.elapsedMs * 0.0026) * 0.22;
      camera.position.addScaledVector(lateral, cameraCut);
      orbit?.target.copy(target);
      camera.lookAt(target);
      if (combatTimeline.impactTriggered && activeArchetype) {
        const age = combatTimeline.impactAgeMs;
        const fade = Math.max(0, 1 - age / 340);
        const side = new Vector3().crossVectors(new Vector3().subVectors(target, camera.position).normalize(), camera.up).normalize();
        const jolt = Math.cos(age * 0.062) * fade * activeArchetype.shake;
        camera.position.addScaledVector(side, jolt);
        camera.position.y += Math.cos(age * 0.092) * fade * activeArchetype.shake * 0.58;
        camera.lookAt(target);
        camera.rotateZ(Math.sin(age * 0.055) * fade * activeArchetype.shake * 0.045);
      }
    } else if (shot && stage === 'COMBAT_RESOLUTION') {
      const amount = smoothStep(combatTimeline.elapsedMs / 650);
      camera.position.lerpVectors(shot.duelPosition, shot.returnPosition, amount);
      const target = shot.duelTarget.clone().lerp(shot.returnTarget, amount);
      orbit?.target.copy(target);
      camera.lookAt(target);
    } else if (stage === 'TURN_END' || stage === 'IDLE_SELECTION' || stage === 'GAME_OVER') {
      memory.current = null;
    }
    camera.updateMatrixWorld();
    previousStage.current = stage;
  });

  return <OrbitControls
    ref={controls}
    makeDefault
    target={[0, 0, 0]}
    enableDamping
    dampingFactor={0.08}
    enablePan
    minDistance={8.5}
    maxDistance={26}
    minPolarAngle={0.035}
    maxPolarAngle={Math.PI / 2 - 0.025}
  />;
}
