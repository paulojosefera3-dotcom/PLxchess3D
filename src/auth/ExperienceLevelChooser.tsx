import { CHESS_EXPERIENCE_LEVELS, type ChessExperienceLevel } from './experience';

interface ExperienceLevelChooserProps {
  value: ChessExperienceLevel | '';
  onChange: (level: ChessExperienceLevel) => void;
  disabled?: boolean;
}

export function ExperienceLevelChooser({ value, onChange, disabled = false }: ExperienceLevelChooserProps) {
  return <fieldset className="experience-chooser" disabled={disabled}>
    <legend>Como você se sente jogando xadrez?</legend>
    <p className="experience-chooser-intro">Vamos usar sua resposta para estimar seu rating inicial e encontrar partidas mais equilibradas.</p>
    <div className="experience-level-options">
      {CHESS_EXPERIENCE_LEVELS.map((level) => <label className={'experience-level-option' + (value === level.id ? ' selected' : '')} key={level.id}>
        <input type="radio" name="chess-experience-level" value={level.id} required checked={value === level.id} onChange={() => onChange(level.id)} />
        <span className="experience-level-copy"><strong>{level.label}</strong><small>{level.description}</small></span>
        <span className="experience-rating"><strong>{level.startingRating}</strong><small>INICIAL</small></span>
      </label>)}
    </div>
    <small className="experience-rating-note">É uma estimativa do PLxchess3D, não um rating oficial da FIDE. O valor evolui conforme seus resultados.</small>
  </fieldset>;
}

