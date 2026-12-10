import type { TimeControlSettings } from '../chess/timeControls';
import { createCustomTimeControl, getTimeControlPreset, TIME_CONTROL_PRESETS, type PresetTimeControlId } from '../chess/timeControls';

interface TimeControlPickerProps {
  value: TimeControlSettings;
  onChange: (control: TimeControlSettings) => void;
  disabled?: boolean;
}

const categories = [...new Set(TIME_CONTROL_PRESETS.map((preset) => preset.category))];

export function TimeControlPicker({ value, onChange, disabled = false }: TimeControlPickerProps) {
  const customMinutes = value.id === 'custom' ? value.initialMs / 60_000 : 10;
  const customIncrement = value.id === 'custom' ? value.incrementMs / 1_000 : 0;
  const updateCustom = (minutes: number, increment: number) => onChange(createCustomTimeControl(minutes, increment));

  return <div className="time-control-picker">
    <label className="field-label">Relógio
      <select value={value.id} disabled={disabled} onChange={(event) => {
        const id = event.target.value;
        onChange(id === 'custom' ? createCustomTimeControl(customMinutes, customIncrement) : getTimeControlPreset(id as PresetTimeControlId));
      }}>
        {categories.map((category) => <optgroup label={category} key={category}>{TIME_CONTROL_PRESETS.filter((preset) => preset.category === category).map((preset) => <option value={preset.id} key={preset.id}>{preset.label}</option>)}</optgroup>)}
        <optgroup label="Personalizado"><option value="custom">Configurar tempo…</option></optgroup>
      </select>
    </label>
    {value.id === 'custom' && <div className="custom-time-fields">
      <label>Minutos<input aria-label="Minutos por jogador" type="number" min={1} max={180} step={1} value={customMinutes} disabled={disabled} onChange={(event) => updateCustom(Number(event.target.value), customIncrement)} /></label>
      <span aria-hidden="true">+</span>
      <label>Incremento (s)<input aria-label="Incremento em segundos por lance" type="number" min={0} max={60} step={1} value={customIncrement} disabled={disabled} onChange={(event) => updateCustom(customMinutes, Number(event.target.value))} /></label>
    </div>}
    <small className="time-control-caption">{value.initialMs === 0 ? 'Sem limite de tempo' : `${value.category} · ${value.label} por jogador`}</small>
  </div>;
}
