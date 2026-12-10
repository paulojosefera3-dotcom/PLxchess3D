import type { CombatStage } from './types';

export const combatTimeline = {
  stage: null as CombatStage | null,
  elapsedMs: 0,
  frozen: false,
  hitstopRemaining: 0,
  impactTriggered: false,
  impactAgeMs: 0,
  impactIndex: 0,
};

export function advanceCombatTimeline(stage: CombatStage, deltaSeconds: number, impactMs: number, hitstopMs: number, impactMarkersMs: readonly number[] = [impactMs]): void {
  if (stage !== combatTimeline.stage) {
    combatTimeline.stage = stage;
    combatTimeline.elapsedMs = 0;
    combatTimeline.frozen = false;
    combatTimeline.hitstopRemaining = 0;
    combatTimeline.impactTriggered = false;
    combatTimeline.impactAgeMs = 0;
    combatTimeline.impactIndex = 0;
  }
  const deltaMs = Math.min(deltaSeconds, .05) * 1000;
  if (stage === 'COMBAT_CLASH' && combatTimeline.impactIndex < impactMarkersMs.length && combatTimeline.elapsedMs >= impactMarkersMs[combatTimeline.impactIndex]!) {
    combatTimeline.impactTriggered = true;
    combatTimeline.impactIndex += 1;
    combatTimeline.impactAgeMs = 0;
    combatTimeline.hitstopRemaining = hitstopMs;
  }
  if (combatTimeline.impactTriggered) combatTimeline.impactAgeMs += deltaMs;
  if (combatTimeline.hitstopRemaining > 0) {
    combatTimeline.frozen = true;
    combatTimeline.hitstopRemaining = Math.max(0, combatTimeline.hitstopRemaining - deltaMs);
    return;
  }
  combatTimeline.frozen = false;
  combatTimeline.elapsedMs += deltaMs;
}
