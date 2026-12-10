export const TIME_CONTROL_PRESETS = [
  { id: 'none', category: 'Sem relógio', label: 'Sem tempo', initialMs: 0, incrementMs: 0 },
  { id: 'ultrabullet-30-0', category: 'Ultrabullet', label: '30 s + 0', initialMs: 30_000, incrementMs: 0 },
  { id: 'bullet-1-0', category: 'Bullet', label: '1 + 0', initialMs: 60_000, incrementMs: 0 },
  { id: 'bullet-1-1', category: 'Bullet', label: '1 + 1', initialMs: 60_000, incrementMs: 1_000 },
  { id: 'bullet-2-1', category: 'Bullet', label: '2 + 1', initialMs: 120_000, incrementMs: 1_000 },
  { id: 'blitz-3-0', category: 'Blitz', label: '3 + 0', initialMs: 180_000, incrementMs: 0 },
  { id: 'blitz-3-2', category: 'Blitz', label: '3 + 2', initialMs: 180_000, incrementMs: 2_000 },
  { id: 'blitz-5-0', category: 'Blitz', label: '5 + 0', initialMs: 300_000, incrementMs: 0 },
  { id: 'blitz-5-3', category: 'Blitz', label: '5 + 3', initialMs: 300_000, incrementMs: 3_000 },
  { id: 'blitz-5-5', category: 'Blitz', label: '5 + 5', initialMs: 300_000, incrementMs: 5_000 },
  { id: 'rapid-10-0', category: 'Rápidas', label: '10 + 0', initialMs: 600_000, incrementMs: 0 },
  { id: 'rapid-10-5', category: 'Rápidas', label: '10 + 5', initialMs: 600_000, incrementMs: 5_000 },
  { id: 'rapid-15-10', category: 'Rápidas', label: '15 + 10', initialMs: 900_000, incrementMs: 10_000 },
  { id: 'rapid-30-0', category: 'Rápidas', label: '30 + 0', initialMs: 1_800_000, incrementMs: 0 },
  { id: 'classical-30-20', category: 'Clássicas', label: '30 + 20', initialMs: 1_800_000, incrementMs: 20_000 },
  { id: 'classical-60-0', category: 'Clássicas', label: '60 + 0', initialMs: 3_600_000, incrementMs: 0 },
  { id: 'classical-90-30', category: 'Clássicas', label: '90 + 30', initialMs: 5_400_000, incrementMs: 30_000 },
] as const;

export type PresetTimeControlId = (typeof TIME_CONTROL_PRESETS)[number]['id'];
export type TimeControlId = PresetTimeControlId | 'custom';
export interface TimeControlSettings {
  id: TimeControlId;
  category: string;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const NO_TIME_CONTROL: TimeControlSettings = { ...TIME_CONTROL_PRESETS[0] };

export function getTimeControlPreset(id: PresetTimeControlId): TimeControlSettings {
  const preset = TIME_CONTROL_PRESETS.find((item) => item.id === id);
  return { ...(preset ?? TIME_CONTROL_PRESETS[0]) };
}

export function createCustomTimeControl(minutes: number, incrementSeconds: number): TimeControlSettings {
  const safeMinutes = Math.min(180, Math.max(1, Math.floor(Number.isFinite(minutes) ? minutes : 10)));
  const safeIncrement = Math.min(60, Math.max(0, Math.floor(Number.isFinite(incrementSeconds) ? incrementSeconds : 0)));
  return {
    id: 'custom',
    category: 'Personalizado',
    label: `${safeMinutes} min + ${safeIncrement} s`,
    initialMs: safeMinutes * 60_000,
    incrementMs: safeIncrement * 1_000,
  };
}

export function parseTimeControl(value: unknown): TimeControlSettings | null {
  if (typeof value !== 'object' || value === null || !('id' in value)) return null;
  const id = value.id;
  if (id === 'custom') {
    if (!('initialMs' in value) || !('incrementMs' in value)) return null;
    const initialMs = value.initialMs;
    const incrementMs = value.incrementMs;
    if (typeof initialMs !== 'number' || typeof incrementMs !== 'number' || !Number.isInteger(initialMs) || !Number.isInteger(incrementMs)) return null;
    if (initialMs < 60_000 || initialMs > 10_800_000 || initialMs % 60_000 !== 0 || incrementMs < 0 || incrementMs > 60_000 || incrementMs % 1_000 !== 0) return null;
    return createCustomTimeControl(initialMs / 60_000, incrementMs / 1_000);
  }
  const preset = TIME_CONTROL_PRESETS.find((item) => item.id === id);
  return preset ? { ...preset } : null;
}
