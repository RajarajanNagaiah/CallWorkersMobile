import { StyleSheet } from "react-native";

import { useSettingsStore } from "./store/settingsStore";

/**
 * MaasilV theme – "Nearby Pulse" (approved mockups 2026-12-24).
 * Brand: navy #102A43 + orange #FF8A3D. Light and dark palettes share the same keys, so a screen only
 * reads `colors.<key>` and follows the user's Light / Dark choice (Settings store, saved on the phone).
 *
 * Text colours below meet 4.5:1 on their backgrounds. Orange #FF8A3D is a FILL (buttons, dots, rings):
 * on white it is 2.3:1, so orange text in the light theme uses `link` (#A84A0F) instead.
 */
const light = {
  /** Brand ink: headings, icons, outlines, spinners. */
  primary: "#102A43",
  primaryDark: "#0B1E30",
  /** Brand orange fill (primary buttons, the pulse dot). Text on it: `onAccent`. */
  accent: "#FF8A3D",
  onAccent: "#102A43",
  background: "#FFFFFF",
  /** Cards and inputs. */
  surface: "#FFFFFF",
  /** Soft panels: hero card, toggles, info rows. */
  surfaceAlt: "#F3F6F9",
  text: "#102A43",
  muted: "#52667A",
  border: "#E1E7EE",
  /** Strong "selected" card (e.g. the main role card). */
  inverse: "#102A43",
  onInverse: "#FFFFFF",
  link: "#A84A0F",
  chipBg: "#FFF1E7",
  chipInk: "#A84A0F",
  ring: "rgba(16,42,67,0.18)",
  ringFill: "rgba(255,138,61,0.06)",
  dot: "#B5C2CF",
  danger: "#C62828",
  success: "#2E7D32",
  warning: "#9A5B00",
  infoBg: "#EAF2FA",
  errorBg: "#FDECEA",
  successBg: "#E8F5E9",
  warningBg: "#FFF4E5",
  shadow: "rgba(16,42,67,0.12)"
};

export type Palette = typeof light;

const dark: Palette = {
  primary: "#FF8A3D",
  primaryDark: "#FFB27D",
  accent: "#FF8A3D",
  onAccent: "#0B1622",
  background: "#0B1622",
  surface: "#162B45",
  surfaceAlt: "#12233A",
  text: "#EEF3F8",
  muted: "#A3B4C6",
  border: "#244060",
  inverse: "#EEF3F8",
  onInverse: "#102A43",
  link: "#FF8A3D",
  chipBg: "#3A2414",
  chipInk: "#FFB27D",
  ring: "rgba(238,243,248,0.22)",
  ringFill: "rgba(255,138,61,0.06)",
  dot: "#5D7896",
  danger: "#FF7A7A",
  success: "#5CD39A",
  warning: "#F5B841",
  infoBg: "#13304D",
  errorBg: "#3D1A1D",
  successBg: "#133826",
  warningBg: "#3A2A12",
  shadow: "rgba(0,0,0,0.45)"
};

export type ThemeName = "light" | "dark";

export const palettes: Record<ThemeName, Palette> = { light, dark };

/** Plus Jakarta Sans, loaded in App.tsx. Android needs one family per weight (fontWeight alone does not switch). */
export const fonts = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold"
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };

/** Current theme for components: `const { colors, dark } = useTheme();` */
export function useTheme() {
  const name = useSettingsStore((s) => s.themeName);
  return { name, dark: name === "dark", colors: palettes[name] };
}

/**
 * Theme-aware StyleSheet: `const useStyles = makeStyles((c) => ({ box: { backgroundColor: c.surface } }));`
 * then `const styles = useStyles();` inside the component. One StyleSheet per theme, created once.
 */
export function makeStyles<S extends StyleInput>(factory: (c: Palette, dark: boolean) => S & StyleInput) {
  const cache: Partial<Record<ThemeName, Readonly<S>>> = {};
  return function useStyles(): Readonly<S> {
    const name = useSettingsStore((s) => s.themeName);
    return (cache[name] ??= StyleSheet.create(factory(palettes[name], name === "dark")));
  };
}

/** What StyleSheet.create accepts (gives the factory the same literal typing as StyleSheet.create). */
type StyleInput = Parameters<typeof StyleSheet.create>[0];
