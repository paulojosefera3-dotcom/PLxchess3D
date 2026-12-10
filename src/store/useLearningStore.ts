import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type BoardTheme = 'violet' | 'green' | 'blue' | 'walnut' | 'mono' | 'burgundy' | 'stone';
export type PieceTheme = 'classic' | 'napoleonic' | 'medieval';

export const BOARD_THEMES: Record<BoardTheme, { label: string; light: string; dark: string }> = {
  violet: { label: 'Roxo real', light: '#eee9e5', dark: '#887bb6' },
  green: { label: 'Floresta', light: '#e9e4d0', dark: '#75956c' },
  blue: { label: 'Safira', light: '#e7e8e8', dark: '#668ca6' },
  walnut: { label: 'Nogueira', light: '#e8d1ad', dark: '#9b6948' },
  mono: { label: 'Carvão', light: '#b8b8b8', dark: '#57575e' },
  burgundy: { label: 'Borgonha', light: '#e9dfd1', dark: '#7b3543' },
  stone: { label: 'Pedra medieval', light: '#d8d0bf', dark: '#777366' },
};

interface LearningStore {
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  showCoordinates: boolean;
  showLegalMoves: boolean;
  highlightLastMove: boolean;
  highlightOpponentTheme: boolean;
  resultAnimations: boolean;
  pieceAnimation: 'off' | 'low' | 'medium' | 'high';
  soundEnabled: boolean;
  soundTheme: 'classic' | 'soft' | 'off';
  completedLessons: string[];
  completedPlanDays: number[];
  solvedPuzzleIds: string[];
  dailySolvedDate: string | null;
  setBoardTheme: (theme: BoardTheme) => void;
  setPieceTheme: (theme: PieceTheme) => void;
  setPreference: <K extends 'showCoordinates' | 'showLegalMoves' | 'highlightLastMove' | 'highlightOpponentTheme' | 'resultAnimations' | 'soundEnabled'>(key: K, value: boolean) => void;
  setPieceAnimation: (value: LearningStore['pieceAnimation']) => void;
  setSoundTheme: (value: LearningStore['soundTheme']) => void;
  completeLesson: (id: string) => void;
  completePlanDay: (day: number) => void;
  solvePuzzle: (id: string, daily?: boolean) => void;
}

const today = () => new Date().toISOString().slice(0, 10);

export const useLearningStore = create<LearningStore>()(persist((set) => ({
  boardTheme: 'violet',
  pieceTheme: 'classic',
  showCoordinates: true,
  showLegalMoves: true,
  highlightLastMove: true,
  highlightOpponentTheme: true,
  resultAnimations: true,
  pieceAnimation: 'medium',
  soundEnabled: true,
  soundTheme: 'classic',
  completedLessons: [],
  completedPlanDays: [],
  solvedPuzzleIds: [],
  dailySolvedDate: null,
  setBoardTheme: (boardTheme) => set({ boardTheme }),
  setPieceTheme: (pieceTheme) => set({ pieceTheme }),
  setPreference: (key, value) => set({ [key]: value } as Pick<LearningStore, typeof key>),
  setPieceAnimation: (pieceAnimation) => set({ pieceAnimation }),
  setSoundTheme: (soundTheme) => set({ soundTheme, soundEnabled: soundTheme !== 'off' }),
  completeLesson: (id) => set((state) => ({ completedLessons: state.completedLessons.includes(id) ? state.completedLessons : [...state.completedLessons, id] })),
  completePlanDay: (day) => set((state) => ({ completedPlanDays: state.completedPlanDays.includes(day) ? state.completedPlanDays : [...state.completedPlanDays, day] })),
  solvePuzzle: (id, daily = false) => set((state) => ({ solvedPuzzleIds: state.solvedPuzzleIds.includes(id) ? state.solvedPuzzleIds : [...state.solvedPuzzleIds, id], dailySolvedDate: daily ? today() : state.dailySolvedDate })),
}), {
  name: 'chessbound.learning.v1',
}));
