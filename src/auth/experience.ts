export const CHESS_EXPERIENCE_LEVELS = [
  {
    id: 'beginner',
    label: 'Estou começando',
    description: 'Ainda estou aprendendo movimentos e regras.',
    startingRating: 700,
  },
  {
    id: 'learning',
    label: 'Conheço o básico',
    description: 'Sei jogar uma partida e estou aprendendo táticas.',
    startingRating: 900,
  },
  {
    id: 'regular',
    label: 'Jogo com frequência',
    description: 'Já conheço aberturas, táticas e finais comuns.',
    startingRating: 1200,
  },
  {
    id: 'competitive',
    label: 'Tenho experiência competitiva',
    description: 'Jogo em clubes, torneios ou partidas ranqueadas.',
    startingRating: 1500,
  },
] as const;

export type ChessExperienceLevel = typeof CHESS_EXPERIENCE_LEVELS[number]['id'];

export function isChessExperienceLevel(value: unknown): value is ChessExperienceLevel {
  return typeof value === 'string' && CHESS_EXPERIENCE_LEVELS.some((level) => level.id === value);
}

export function startingRatingForExperience(level: ChessExperienceLevel): number {
  return CHESS_EXPERIENCE_LEVELS.find((option) => option.id === level)!.startingRating;
}

