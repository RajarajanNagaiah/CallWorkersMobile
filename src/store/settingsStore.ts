import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { DEFAULT_API_URL } from "../config/env";
import type { AccentName, FontStyleName, TextSize } from "../theme";
import { secureStorage } from "../utils/secureStorage";

interface SettingsState {
  /** null = use DEFAULT_API_URL from .env. */
  apiBaseUrlOverride: string | null;
  /** Light / Dark look chosen by the user (top-right sun / moon toggle). Saved on the phone. */
  themeName: "light" | "dark";
  /** ⚙ menu: app language, colour, text size, font. Saved on the phone. */
  language: "en" | "ta";
  /** true once the person chose a language (first-open screen shown only before that). */
  languageChosen: boolean;
  accent: AccentName;
  textSize: TextSize;
  fontStyle: FontStyleName;
  setLanguage: (l: "en" | "ta") => void;
  setAccent: (a: AccentName) => void;
  setTextSize: (t: TextSize) => void;
  setFontStyle: (f: FontStyleName) => void;
  /** Worker ticked "battery saver is off" on the job-alert check screen. */
  alertBatteryChecked: boolean;
  /** Worker opened / confirmed the phone maker's Autostart setting (phone setup guide, 2026-12-31). */
  autostartChecked: boolean;
  /** Worker finished the "So you never miss a job" guide once (shown before going online until then). */
  phoneGuideDone: boolean;
  setAutostartChecked: (v: boolean) => void;
  setPhoneGuideDone: (v: boolean) => void;
  /** true once the stored settings were read (screens wait for it). */
  hydrated: boolean;
  setApiBaseUrlOverride: (url: string | null) => void;
  setThemeName: (name: "light" | "dark") => void;
  setAlertBatteryChecked: (v: boolean) => void;
  /** 🔔 inbox: the newest notification id seen, per "userId:lane" (read / unread is kept on the phone). */
  inboxSeen: Record<string, number>;
  /** The "what the colours mean" card was shown once. */
  colorLegendSeen: boolean;
  /** Admin dashboard view: ⚡ now, 📅 plan ahead or both (default). */
  adminView: "now" | "plan" | "both";
  setAdminView: (v: "now" | "plan" | "both") => void;
  setColorLegendSeen: (v: boolean) => void;
  setInboxSeen: (key: string, id: number) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      apiBaseUrlOverride: null,
      themeName: "light",
      alertBatteryChecked: false,
      autostartChecked: false,
      phoneGuideDone: false,
      language: "en",
      languageChosen: false,
      accent: "orange",
      textSize: "m",
      fontStyle: "jakarta",
      setLanguage: (l) => set({ language: l, languageChosen: true }),
      setAccent: (a) => set({ accent: a }),
      setTextSize: (t) => set({ textSize: t }),
      setFontStyle: (f) => set({ fontStyle: f }),
      hydrated: false,
      setApiBaseUrlOverride: (url) => set({ apiBaseUrlOverride: url }),
      setThemeName: (name) => set({ themeName: name }),
      setAlertBatteryChecked: (v) => set({ alertBatteryChecked: v }),
      setAutostartChecked: (v) => set({ autostartChecked: v }),
      inboxSeen: {},
      colorLegendSeen: false,
      adminView: "both",
      setAdminView: (v) => set({ adminView: v }),
      setColorLegendSeen: (v) => set({ colorLegendSeen: v }),
      setInboxSeen: (key, id) => set((st) => (st.inboxSeen[key] === id ? st : { inboxSeen: { ...st.inboxSeen, [key]: id } })),
      setPhoneGuideDone: (v) => set({ phoneGuideDone: v })
    }),
    {
      name: "cw.settings",
      storage: createJSONStorage(() => secureStorage),
      partialize: (s) => ({
        apiBaseUrlOverride: s.apiBaseUrlOverride, themeName: s.themeName, alertBatteryChecked: s.alertBatteryChecked,
        autostartChecked: s.autostartChecked, phoneGuideDone: s.phoneGuideDone, inboxSeen: s.inboxSeen, colorLegendSeen: s.colorLegendSeen, adminView: s.adminView,
        language: s.language, languageChosen: s.languageChosen, accent: s.accent, textSize: s.textSize, fontStyle: s.fontStyle
      }),
      // Reactive flag (persist.hasHydrated() alone does not re-render the navigator). Also set on read errors.
      onRehydrateStorage: () => () => useSettingsStore.setState({ hydrated: true })
    }
  )
);

export const getApiBaseUrl = (): string => useSettingsStore.getState().apiBaseUrlOverride ?? DEFAULT_API_URL;
