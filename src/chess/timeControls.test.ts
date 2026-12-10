import { describe, expect, it } from 'vitest';
import { createCustomTimeControl, parseTimeControl, TIME_CONTROL_PRESETS } from './timeControls';

describe('controles de tempo', () => {
  it('fornece presets distintos de Sem tempo a Clássicas', () => {
    expect(TIME_CONTROL_PRESETS.some((preset) => preset.id === 'bullet-1-0')).toBe(true);
    expect(TIME_CONTROL_PRESETS.some((preset) => preset.id === 'blitz-3-2')).toBe(true);
    expect(TIME_CONTROL_PRESETS.some((preset) => preset.id === 'rapid-15-10')).toBe(true);
    expect(TIME_CONTROL_PRESETS.some((preset) => preset.id === 'classical-90-30')).toBe(true);
  });

  it('limita controles personalizados entre 1 e 180 minutos e até 60 segundos de incremento', () => {
    expect(createCustomTimeControl(240, 90)).toMatchObject({ initialMs: 10_800_000, incrementMs: 60_000, label: '180 min + 60 s' });
    expect(parseTimeControl({ id: 'custom', initialMs: 300_000, incrementMs: 3_000 })).toMatchObject({ id: 'custom', label: '5 min + 3 s' });
  });

  it('rejeita relógios personalizados fora dos limites do protocolo', () => {
    expect(parseTimeControl({ id: 'custom', initialMs: 0, incrementMs: 0 })).toBeNull();
    expect(parseTimeControl({ id: 'custom', initialMs: 60_000, incrementMs: 61_000 })).toBeNull();
    expect(parseTimeControl({ id: 'invented', initialMs: 60_000, incrementMs: 0 })).toBeNull();
  });
});
