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

/** The 5 colour choices in the ⚙ menu. Each changes only the accent keys; "contrast" also makes text stronger. */
export type AccentName = "orange" | "blue" | "green" | "purple" | "contrast";

export const ACCENTS: Record<AccentName, { label: string; labelTa: string; swatch: [string, string]; light: Partial<Palette>; dark: Partial<Palette> }> = {
  orange: { label: "MaasilV orange", labelTa: "மாசில் ஆரஞ்சு", swatch: ["#FF8A3D", "#102A43"], light: {}, dark: {} },
  blue: {
    label: "Ocean blue", labelTa: "கடல் நீலம்", swatch: ["#2F80ED", "#0D2B52"],
    light: { accent: "#2F80ED", onAccent: "#FFFFFF", link: "#174E9C", chipBg: "#E8F1FD", chipInk: "#174E9C", primary: "#0D2B52", inverse: "#0D2B52", text: "#0D2B52" },
    dark: { accent: "#5C9DF2", onAccent: "#06182E", primary: "#5C9DF2", link: "#8DBBF7", chipBg: "#12304D", chipInk: "#9CC7F0" }
  },
  green: {
    label: "Leaf green", labelTa: "இலை பச்சை", swatch: ["#2E9E5B", "#123826"],
    light: { accent: "#2E9E5B", onAccent: "#FFFFFF", link: "#1D6B3D", chipBg: "#E6F5EC", chipInk: "#1D6B3D", primary: "#123826", inverse: "#123826", text: "#123826" },
    dark: { accent: "#4CC27C", onAccent: "#06180E", primary: "#4CC27C", link: "#7FD9A3", chipBg: "#133826", chipInk: "#8FE0B0" }
  },
  purple: {
    label: "Jasmine purple", labelTa: "மல்லிகை ஊதா", swatch: ["#8B5CF6", "#2A1B4D"],
    light: { accent: "#7C4DEB", onAccent: "#FFFFFF", link: "#5B34B8", chipBg: "#F1ECFE", chipInk: "#5B34B8", primary: "#2A1B4D", inverse: "#2A1B4D", text: "#2A1B4D" },
    dark: { accent: "#A78BFA", onAccent: "#160B2E", primary: "#A78BFA", link: "#C4B5FD", chipBg: "#2A1F4A", chipInk: "#C4B5FD" }
  },
  contrast: {
    label: "High contrast", labelTa: "அதிக தெளிவு", swatch: ["#FFD400", "#000000"],
    light: { accent: "#FFD400", onAccent: "#000000", link: "#000000", text: "#000000", muted: "#2B2B2B", border: "#000000", primary: "#000000", inverse: "#000000", chipBg: "#FFF3A6", chipInk: "#000000" },
    dark: { accent: "#FFD400", onAccent: "#000000", link: "#FFD400", background: "#000000", surface: "#0D0D0D", surfaceAlt: "#1A1A1A", text: "#FFFFFF", muted: "#E0E0E0", border: "#FFFFFF", primary: "#FFD400", chipBg: "#333000", chipInk: "#FFD400" }
  }
};

export type TextSize = "s" | "m" | "l";
export const TEXT_SCALE: Record<TextSize, number> = { s: 0.9, m: 1, l: 1.15 };

/** Font choices in the ⚙ menu. Plus Jakarta is Latin only (Tamil letters use the phone's Tamil font). */
export type FontStyleName = "jakarta" | "noto" | "hind" | "baloo";
export const FONT_STYLES: Record<FontStyleName, { label: string; map: Record<keyof typeof fonts, string> }> = {
  jakarta: { label: "Plus Jakarta", map: { regular: "PlusJakartaSans_400Regular", medium: "PlusJakartaSans_500Medium", semibold: "PlusJakartaSans_600SemiBold", bold: "PlusJakartaSans_700Bold", extrabold: "PlusJakartaSans_800ExtraBold" } },
  noto: { label: "Noto Sans", map: { regular: "NotoSansTamil_400Regular", medium: "NotoSansTamil_500Medium", semibold: "NotoSansTamil_600SemiBold", bold: "NotoSansTamil_700Bold", extrabold: "NotoSansTamil_800ExtraBold" } },
  hind: { label: "Hind Madurai", map: { regular: "HindMadurai_400Regular", medium: "HindMadurai_500Medium", semibold: "HindMadurai_600SemiBold", bold: "HindMadurai_700Bold", extrabold: "HindMadurai_700Bold" } },
  baloo: { label: "Baloo Thambi", map: { regular: "BalooThambi2_400Regular", medium: "BalooThambi2_500Medium", semibold: "BalooThambi2_600SemiBold", bold: "BalooThambi2_700Bold", extrabold: "BalooThambi2_800ExtraBold" } }
};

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

const paletteCache: Record<string, Palette> = {};
export function paletteFor(name: ThemeName, accent: AccentName): Palette {
  const key = `${name}|${accent}`;
  return (paletteCache[key] ??= { ...palettes[name], ...(ACCENTS[accent] ?? ACCENTS.orange)[name] });
}

/** Current theme for components: `const { colors, dark } = useTheme();` */
export function useTheme() {
  const name = useSettingsStore((s) => s.themeName);
  const accent = useSettingsStore((s) => s.accent);
  return { name, dark: name === "dark", colors: paletteFor(name, accent) };
}

/** Plain helpers for text styles outside makeStyles: `fontSize: scaled(14)`. */
export const useTextScale = () => TEXT_SCALE[useSettingsStore((s) => s.textSize)] ?? 1;

const JAKARTA = new Map(Object.entries(fonts).map(([k, v]) => [v, k as keyof typeof fonts]));

/** Applies the chosen text size and font to every style made with makeStyles. */
function adjust<T>(styles: T, scale: number, font: FontStyleName): T {
  if (scale === 1 && font === "jakarta") return styles;
  const map = FONT_STYLES[font]?.map ?? FONT_STYLES.jakarta.map;
  const out: Record<string, unknown> = {};
  for (const [name, style] of Object.entries(styles as Record<string, unknown>)) {
    if (!style || typeof style !== "object") { out[name] = style; continue; }
    const st = { ...(style as Record<string, unknown>) };
    if (typeof st.fontSize === "number") st.fontSize = Math.round(st.fontSize * scale * 2) / 2;
    if (typeof st.lineHeight === "number") st.lineHeight = Math.round(st.lineHeight * scale);
    if (typeof st.fontFamily === "string" && JAKARTA.has(st.fontFamily)) st.fontFamily = map[JAKARTA.get(st.fontFamily)!];
    out[name] = st;
  }
  return out as T;
}

/**
 * Theme-aware StyleSheet: `const useStyles = makeStyles((c) => ({ box: { backgroundColor: c.surface } }));`
 * then `const styles = useStyles();` inside the component. One StyleSheet per look (theme, colour, text size, font), created once.
 */
export function makeStyles<S extends StyleInput>(factory: (c: Palette, dark: boolean) => S & StyleInput) {
  const cache: Record<string, Readonly<S>> = {};
  return function useStyles(): Readonly<S> {
    const name = useSettingsStore((s) => s.themeName);
    const accent = useSettingsStore((s) => s.accent);
    const size = useSettingsStore((s) => s.textSize);
    const font = useSettingsStore((s) => s.fontStyle);
    const key = `${name}|${accent}|${size}|${font}`;
    return (cache[key] ??= StyleSheet.create(adjust(factory(paletteFor(name, accent), name === "dark"), TEXT_SCALE[size] ?? 1, font)));
  };
}

/** What StyleSheet.create accepts (gives the factory the same literal typing as StyleSheet.create). */
type StyleInput = Parameters<typeof StyleSheet.create>[0];
