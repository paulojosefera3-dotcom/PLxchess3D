import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PlayerProfile } from './types';

interface ProfileStore {
  profile: PlayerProfile | null;
  setProfile: (profile: PlayerProfile) => void;
  clearProfile: () => void;
  updateProfile: (profile: PlayerProfile) => void;
}

export const useProfileStore = create<ProfileStore>()(persist((set) => ({
  profile: null,
  setProfile: (profile) => set({ profile }),
  clearProfile: () => set({ profile: null }),
  updateProfile: (profile) => set({ profile }),
}), { name: 'chessbound.profile.v1', storage: createJSONStorage(() => localStorage), partialize: (state) => ({ profile: state.profile }) }));
