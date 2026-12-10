export const CHESS_EXPERIENCE_LEVELS = [
  {
    id: 'beginner',
    label: 'Novo no xadrez',
    description: 'Quero aprender desde o começo, incluindo movimentos e regras.',
    startingRating: 400,
  },
  {
    id: 'learning',
    label: 'Iniciante',
    description: 'Já conheço os movimentos e as regras básicas.',
    startingRating: 800,
  },
  {
    id: 'regular',
    label: 'Intermediário',
    description: 'Jogo regularmente e conheço táticas e finais comuns.',
    startingRating: 1200,
  },
  {
    id: 'competitive',
    label: 'Avançado',
    description: 'Tenho bastante experiência e jogo partidas competitivas.',
    startingRating: 1600,
  },
] as const;

export type ChessExperienceLevel = typeof CHESS_EXPERIENCE_LEVELS[number]['id'];

export function isChessExperienceLevel(value: unknown): value is ChessExperienceLevel {
  return typeof value === 'string' && CHESS_EXPERIENCE_LEVELS.some((level) => level.id === value);
}

export function startingRatingForExperience(level: ChessExperienceLevel): number {
  return CHESS_EXPERIENCE_LEVELS.find((option) => option.id === level)!.startingRating;
}

