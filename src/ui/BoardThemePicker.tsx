import { useEffect, useState } from 'react';
import { BOARD_THEME_GROUPS, BOARD_THEMES, useLearningStore } from '../store/useLearningStore';
import type { BoardThemeGroup } from '../store/useLearningStore';

export function BoardThemePicker() {
  const boardTheme = useLearningStore((state) => state.boardTheme);
  const setBoardTheme = useLearningStore((state) => state.setBoardTheme);
  const currentTheme = BOARD_THEMES[boardTheme];
  const [group, setGroup] = useState<BoardThemeGroup>(currentTheme.group);

  useEffect(() => setGroup(currentTheme.group), [currentTheme.group]);

  return <div className="board-theme-picker">
    <label className="board-theme-filter">
      <span>Coleção</span>
      <select value={group} onChange={(event) => setGroup(event.target.value as BoardThemeGroup)}>
        {BOARD_THEME_GROUPS.map((name) => <option value={name} key={name}>{name}</option>)}
      </select>
    </label>
    <div className="board-theme-swatches" role="group" aria-label={`Temas de tabuleiro: ${group}`}>
      {(Object.entries(BOARD_THEMES) as [keyof typeof BOARD_THEMES, (typeof BOARD_THEMES)[keyof typeof BOARD_THEMES]][])
        .filter(([, palette]) => palette.group === group)
        .map(([id, palette]) => <button
          type="button"
          key={id}
          className={boardTheme === id ? 'theme-swatch selected' : 'theme-swatch'}
          aria-label={`Usar tema ${palette.label}`}
          aria-pressed={boardTheme === id}
          title={palette.label}
          onClick={() => setBoardTheme(id)}
        >
          <span className="theme-swatch-chip" aria-hidden="true">
            <i style={{ background: palette.light }} />
            <i style={{ background: palette.dark }} />
          </span>
          <span className="theme-swatch-label">{palette.label.replace(/^(Krikor|ChessBase) · /, '')}</span>
        </button>)}
    </div>
    <p className="board-theme-current" aria-live="polite">Selecionado: <strong>{currentTheme.label}</strong></p>
  </div>;
}
