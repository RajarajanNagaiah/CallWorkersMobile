import { useCallback } from "react";

import { useSettingsStore } from "../store/settingsStore";
import { TA } from "./ta";

export type Lang = "en" | "ta";
type Vars = Record<string, string | number | null | undefined>;

const fill = (text: string, vars?: Vars) =>
  vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] == null ? "" : String(vars[k]))) : text;

/**
 * Translate an English UI text. The English text is the key, so a missing Tamil line simply shows English.
 * Variables: tr("{n} workers online", { n: 3 }).
 */
export function translate(lang: Lang, en: string, vars?: Vars): string {
  return fill(lang === "ta" ? TA[en] ?? en : en, vars);
}

/** Outside components (alerts, notifications built in the app). */
export const tr = (en: string, vars?: Vars) => translate(useSettingsStore.getState().language, en, vars);

/** In components: `const t = useT(); <Text>{t("Find a worker")}</Text>`. Re-renders when the language changes. */
export function useT() {
  const lang = useSettingsStore((s) => s.language);
  return useCallback((en: string, vars?: Vars) => translate(lang, en, vars), [lang]);
}

export const useLang = () => useSettingsStore((s) => s.language);
