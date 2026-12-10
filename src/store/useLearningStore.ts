import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type BoardTheme =
  | 'violet' | 'green' | 'blue' | 'walnut' | 'mono' | 'burgundy' | 'stone'
  | 'ice-sea' | 'bubblegum' | 'red'
  | 'krikor-wood' | 'krikor-blue' | 'krikor-green' | 'krikor-gray' | 'krikor-pink'
  | 'chessbase-blue' | 'chessbase-gray' | 'chessbase-wood'
  | 'amboyna' | 'birds-eye' | 'special-walnut'
  | 'community-green' | 'community-blue-white' | 'community-brown-beige';
export type PieceTheme = 'classic' | 'napoleonic' | 'medieval';
export type BoardThemeGroup = 'Clássicos' | 'Temas inspirados' | 'Coleção GM Krikor' | 'Estilo ChessBase' | 'Madeiras especiais' | 'Comunidade';

type BoardThemePalette = {
  label: string;
  group: BoardThemeGroup;
  light: string;
  dark: string;
  frame: string;
  edge: string;
  texture?: 'wood' | 'birdseye';
  edgePattern?: 'zebra';
};

export const BOARD_THEME_GROUPS: BoardThemeGroup[] = ['Clássicos', 'Temas inspirados', 'Coleção GM Krikor', 'Estilo ChessBase', 'Madeiras especiais', 'Comunidade'];

export const BOARD_THEMES: Record<BoardTheme, BoardThemePalette> = {
  violet: { label: 'Roxo real', group: 'Clássicos', light: '#eee9e5', dark: '#887bb6', frame: '#302735', edge: '#957044' },
  green: { label: 'Floresta', group: 'Clássicos', light: '#e9e4d0', dark: '#75956c', frame: '#25372b', edge: '#846345' },
  blue: { label: 'Safira', group: 'Clássicos', light: '#e7e8e8', dark: '#668ca6', frame: '#202d37', edge: '#687d8a' },
  walnut: { label: 'Nogueira', group: 'Clássicos', light: '#e8d1ad', dark: '#9b6948', frame: '#38271f', edge: '#90603e', texture: 'wood' },
  mono: { label: 'Carvão', group: 'Clássicos', light: '#b8b8b8', dark: '#57575e', frame: '#28282d', edge: '#67676b' },
  burgundy: { label: 'Borgonha', group: 'Clássicos', light: '#e9dfd1', dark: '#7b3543', frame: '#38242a', edge: '#80513c' },
  stone: { label: 'Pedra medieval', group: 'Clássicos', light: '#d8d0bf', dark: '#777366', frame: '#34332e', edge: '#8b795a' },
  'ice-sea': { label: 'Mar Gelado', group: 'Temas inspirados', light: '#e8f2f2', dark: '#7baebc', frame: '#1e3940', edge: '#6c9da8' },
  bubblegum: { label: 'Chiclete', group: 'Temas inspirados', light: '#fff0f4', dark: '#e38ab0', frame: '#452536', edge: '#bd6489' },
  red: { label: 'Vermelho', group: 'Temas inspirados', light: '#f2e8e1', dark: '#c84e53', frame: '#3d2526', edge: '#97403d' },
  'krikor-wood': { label: 'Krikor · Madeira', group: 'Coleção GM Krikor', light: '#ead3a6', dark: '#a67447', frame: '#39271b', edge: '#9b7045', texture: 'wood' },
  'krikor-blue': { label: 'Krikor · Azul', group: 'Coleção GM Krikor', light: '#e4e8e9', dark: '#7599b5', frame: '#263441', edge: '#718ca0' },
  'krikor-green': { label: 'Krikor · Verde', group: 'Coleção GM Krikor', light: '#e8e5cf', dark: '#789366', frame: '#29382b', edge: '#8b704c' },
  'krikor-gray': { label: 'Krikor · Cinza', group: 'Coleção GM Krikor', light: '#e1e0dc', dark: '#8a8b90', frame: '#303034', edge: '#74757a' },
  'krikor-pink': { label: 'Krikor · Rosa', group: 'Coleção GM Krikor', light: '#f0e4e5', dark: '#bd8297', frame: '#392731', edge: '#916272' },
  'chessbase-blue': { label: 'ChessBase · Azul', group: 'Estilo ChessBase', light: '#e5eaf0', dark: '#6685a5', frame: '#243141', edge: '#6e8195' },
  'chessbase-gray': { label: 'ChessBase · Cinza', group: 'Estilo ChessBase', light: '#e4e4e2', dark: '#85898c', frame: '#303234', edge: '#74777a' },
  'chessbase-wood': { label: 'ChessBase · Madeira', group: 'Estilo ChessBase', light: '#ead9ba', dark: '#a17a50', frame: '#38291e', edge: '#856448', texture: 'wood' },
  amboyna: { label: 'Amboyna · Borda Zebra', group: 'Madeiras especiais', light: '#e8c995', dark: '#925a32', frame: '#33251d', edge: '#a77749', texture: 'wood', edgePattern: 'zebra' },
  'birds-eye': { label: "Bird's eye", group: 'Madeiras especiais', light: '#ead9b2', dark: '#9c7048', frame: '#352a20', edge: '#92724f', texture: 'birdseye' },
  'special-walnut': { label: 'Nogueira Especial', group: 'Madeiras especiais', light: '#dfc49c', dark: '#664633', frame: '#29221d', edge: '#725039', texture: 'wood' },
  'community-green': { label: 'Verde Padrão', group: 'Comunidade', light: '#eeeedd', dark: '#779952', frame: '#29382a', edge: '#817147' },
  'community-blue-white': { label: 'Azul e Branco', group: 'Comunidade', light: '#f4f4ed', dark: '#779bc1', frame: '#253142', edge: '#7489a1' },
  'community-brown-beige': { label: 'Marrom e Bege', group: 'Comunidade', light: '#f0dfbd', dark: '#99704d', frame: '#3b2b20', edge: '#836142', texture: 'wood' },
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
