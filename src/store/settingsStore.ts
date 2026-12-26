import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { DEFAULT_API_URL } from "../config/env";
import { secureStorage } from "../utils/secureStorage";

interface SettingsState {
  /** null = use DEFAULT_API_URL from .env. */
  apiBaseUrlOverride: string | null;
  /** Light / Dark look chosen by the user (top-right sun / moon toggle). Saved on the phone. */
  themeName: "light" | "dark";
  /** true once the stored settings were read (screens wait for it). */
  hydrated: boolean;
  setApiBaseUrlOverride: (url: string | null) => void;
  setThemeName: (name: "light" | "dark") => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      apiBaseUrlOverride: null,
      themeName: "light",
      hydrated: false,
      setApiBaseUrlOverride: (url) => set({ apiBaseUrlOverride: url }),
      setThemeName: (name) => set({ themeName: name })
    }),
    {
      name: "cw.settings",
      storage: createJSONStorage(() => secureStorage),
      partialize: (s) => ({ apiBaseUrlOverride: s.apiBaseUrlOverride, themeName: s.themeName }),
      // Reactive flag (persist.hasHydrated() alone does not re-render the navigator). Also set on read errors.
      onRehydrateStorage: () => () => useSettingsStore.setState({ hydrated: true })
    }
  )
);

export const getApiBaseUrl = (): string => useSettingsStore.getState().apiBaseUrlOverride ?? DEFAULT_API_URL;
