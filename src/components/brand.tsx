import { useNavigation } from "@react-navigation/native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

import { SettingsMenuButton } from "./SettingsMenu";
import { fonts, makeStyles, useTheme } from "../theme";
import { tr } from "../i18n";

/* ------------------------------------------------------------------ icons (stroke, 24×24) */

const ICONS = {
  dashboard: ["M4 4h7v7H4z", "M13 4h7v7h-7z", "M4 13h7v7H4z", "M13 13h7v7h-7z"],
  users: ["M16 21a6 6 0 0 0-12 0", "M10 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21a5 5 0 0 0-5-5", "M16 4.2a4 4 0 0 1 0 7.6"],
  chart: ["M4 20V11", "M10 20V5", "M16 20v-8", "M3 20h18"],
  rupee: ["M7 4h11", "M7 9h11", "M7 4c5 0 7.5 1.6 7.5 5S12 14 7 14l8 7"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  star: ["M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"],
  list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  log: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
  alert: ["M12 9v4", "M12 17h.01", "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"],
  sun: ["M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"],
  moon: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"],
  home: ["M3 10.5 12 3l9 7.5", "M5 9.5V21h14V9.5", "M10 21v-6h4v6"],
  wrench: ["M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"],
  shield: ["M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z"],
  arrowRight: ["M5 12h14M13 6l6 6-6 6"],
  arrowLeft: ["M19 12H5M11 6l-6 6 6 6"],
  check: ["M20 6 9 17l-5-5"],
  bolt: ["M13 2 4 14h7l-1 8 9-12h-7z"],
  clock: ["M12 7v5l3 2"],
  calendar: ["M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", "M16 3v4M8 3v4M4 10h16"],
  droplet: ["M12 2.7S6 9.2 6 13.7a6 6 0 0 0 12 0C18 9.2 12 2.7 12 2.7z"],
  snowflake: ["M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10"],
  washer: ["M4 3h16v18H4z", "M8 7h.01", "M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  brush: ["M18 2l4 4-9.5 9.5-4-4z", "M8.5 11.5 5 15c-1.5 1.5-1 4-3 5 3 1 6 0 7-2l3.5-3.5"],
  search: ["M20 20l-3.5-3.5", "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z"],
  phone: ["M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"],
  pin: ["M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z", "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  crosshair: ["M12 1v3M12 20v3M1 12h3M20 12h3", "M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  navigate: ["m3 11 19-9-9 19-2-8z"],
  close: ["M18 6 6 18M6 6l12 12"],
  chevronRight: ["m9 18 6-6-6-6"],
  lock: ["M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2z", "M8 11V7a4 4 0 0 1 8 0v4"],
  bell: ["M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9", "M10.3 21a1.9 1.9 0 0 0 3.4 0"],
  hourglass: ["M6 2h12M6 22h12M7 2v4a5 5 0 0 0 10 0V2M7 22v-4a5 5 0 0 1 10 0v4"],
  shieldCheck: ["M12 3 4 6v6c0 5 3.4 8.4 8 9 4.6-.6 8-4 8-9V6z", "m9 12 2 2 4-4"],
  user: ["M20 21a8 8 0 0 0-16 0", "M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "m16 17 5-5-5-5", "M21 12H9"],
  camera: ["M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z", "M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"],
  image: ["M4 4h16v16H4z", "m4 16 5-5 4 4 3-3 4 4", "M15 9h.01"],
  mic: ["M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z", "M5 11a7 7 0 0 0 14 0", "M12 18v3"],
  play: ["M7 4v16l13-8z"],
  pause: ["M7 4h3v16H7z", "M14 4h3v16h-3z"],
  stop: ["M6 6h12v12H6z"],
  trash: ["M4 7h16", "M10 11v6M14 11v6", "M6 7l1 13h10l1-13", "M9 7V4h6v3"],
  plus: ["M12 5v14M5 12h14"],
  info: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M12 16v-4", "M12 8h.01"],
  gear: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"]
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 22, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {name === "sun" ? <Circle cx={12} cy={12} r={4} /> : null}
      {name === "clock" ? <Circle cx={12} cy={12} r={9} /> : null}
      {ICONS[name].map((d) => <Path key={d} d={d} />)}
    </Svg>
  );
}

/** Picks a fitting icon from a service name (falls back to the wrench). */
export function serviceIcon(name: string): IconName {
  const n = name.toLowerCase();
  if (/electric|wiring|light|fan/.test(n)) return "bolt";
  if (/plumb|pipe|tap|water|tank/.test(n)) return "droplet";
  if (/\bac\b|a\.c|air ?con|cool|fridge|refrigerat/.test(n)) return "snowflake";
  if (/wash|laundry/.test(n)) return "washer";
  if (/paint|clean/.test(n)) return "brush";
  return "wrench";
}

/** Rounded square with an icon on the soft orange tint (service and section icons). */
export function IconTile({ name, size = 46, iconSize = 22 }: { name: IconName; size?: number; iconSize?: number }) {
  const { colors } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: colors.chipBg, alignItems: "center", justifyContent: "center" }}>
      <Icon name={name} size={iconSize} color={colors.chipInk} />
    </View>
  );
}

/** Vertical progress list: done steps get a green tick, the current one an orange dot. */
export function ProgressSteps({ steps }: { steps: { label: string; state: "done" | "now" | "next"; tag?: string }[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View accessibilityRole="list">
      {steps.map((s) => (
        <View key={s.label} style={styles.stepRow} accessible accessibilityLabel={`${s.label}: ${s.state === "done" ? tr("done") : s.state === "now" ? tr("now") : tr("next")}`}>
          <View style={[styles.stepDot, s.state === "done" && styles.stepDotDone, s.state === "now" && styles.stepDotNow]}>
            {s.state === "done" ? <Icon name="check" size={12} color={colors.background} strokeWidth={3.4} /> : null}
          </View>
          <Text style={[styles.stepLabel, s.state === "now" && styles.stepLabelNow, s.state === "done" && styles.stepLabelDone]}>{s.label}</Text>
          {s.tag ? <Text style={[styles.stepTag, s.state === "now" && styles.stepTagNow]}>{s.tag}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ logo */

/** The rising-swoosh mark; the short stroke follows the theme ink (navy / white). */
export function BrandMark({ size = 34 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 1024 1024" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="mvSwoosh" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#F26A1B" />
          <Stop offset="1" stopColor="#FFA552" />
        </LinearGradient>
      </Defs>
      <G transform="translate(512 512) scale(1.0484) translate(-540 -558)">
        <Path d="M120 600 L270 556 L400 772 L346 870 Z" fill={colors.text} />
        <Path d="M346 870 C450 600 660 330 960 196 C660 430 530 640 432 792 Z" fill="url(#mvSwoosh)" />
      </G>
    </Svg>
  );
}

/** Mark + "MaasilV" wordmark (the V in brand orange). */
export function BrandLogo() {
  const styles = useStyles();
  return (
    <View style={styles.logo} accessible accessibilityRole="header" accessibilityLabel={tr("MaasilV")}>
      <BrandMark />
      <Text style={styles.wordmark}>
        {tr("Maasil")}<Text style={styles.wordmarkV}>V</Text>
      </Text>
    </View>
  );
}

/* ------------------------------------------------------------------ light / dark toggle */

/** Top-right ⚙: language, Day / Night, colours, text size, font (was the sun / moon toggle). */
export function ThemeToggle() {
  return <SettingsMenuButton />;
}

/* ------------------------------------------------------------------ header back button */

/** Round, clearly visible back button for every navigation header (replaces the thin default arrow). */
export function HeaderBackButton() {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("Back")}
      onPress={() => navigation.goBack()}
      hitSlop={8}
      style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
    >
      <Icon name="arrowLeft" size={20} color={colors.text} strokeWidth={2.4} />
    </Pressable>
  );
}

/* ------------------------------------------------------------------ pulse rings (3 / 5 / 10 km) */

/** Signature artwork: the dispatch tiers as rings around the customer, nearby workers as dots. */
export function PulseRings({ width, height }: { width: number; height: number }) {
  const { colors } = useTheme();
  const cx = width / 2;
  const cy = height * 0.53;
  const s = Math.min(width / 350, height / 252);
  const dot = (x: number, y: number, r: number, fill: string) => <Circle cx={cx + x * s} cy={cy + y * s} r={r} fill={fill} />;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={cx} cy={cy} r={148 * s} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
      <Circle cx={cx} cy={cy} r={98 * s} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
      <Circle cx={cx} cy={cy} r={52 * s} fill={colors.ringFill} stroke={colors.ring} strokeWidth={1.5} />
      <Circle cx={cx} cy={cy} r={26 * s} fill={colors.accent} opacity={0.16} />
      <Path d={`M${cx + 39 * s} ${cy - 30 * s} L${cx} ${cy}`} stroke={colors.accent} strokeWidth={2} strokeLinecap="round" strokeDasharray="2 5" />
      <Circle cx={cx} cy={cy} r={12} fill={colors.accent} stroke={colors.surfaceAlt} strokeWidth={4} />
      {dot(39, -30, 7, colors.text)}
      {dot(-39, 26, 7, colors.text)}
      {dot(-79, -56, 6, colors.dot)}
      {dot(93, 34, 6, colors.dot)}
      {dot(125, -64, 5, colors.dot)}
      {dot(-131, 56, 5, colors.dot)}
    </Svg>
  );
}

/** Faint rings in a corner of the login steps. */
export function CornerRings() {
  const { colors } = useTheme();
  return (
    <Svg width={260} height={260} style={{ position: "absolute", right: -120, top: 96 }} pointerEvents="none"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Circle cx={130} cy={130} r={126} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
      <Circle cx={130} cy={130} r={84} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
      <Circle cx={130} cy={130} r={44} fill={colors.ringFill} stroke={colors.ring} strokeWidth={1.5} />
    </Svg>
  );
}

/** "Step 1 of 2" bars. */
export function StepBars({ step, total }: { step: number; total: number }) {
  const styles = useStyles();
  return (
    <View style={styles.steps} accessible accessibilityLabel={`Step ${step} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={[styles.stepBar, i < step && styles.stepBarOn]} />
      ))}
      <Text style={styles.stepText}>{tr("Step")}{" "}{step} {tr("of")}{" "}{total}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  logo: { flexDirection: "row", alignItems: "center", gap: 8 },
  wordmark: { fontFamily: fonts.extrabold, fontSize: 21, letterSpacing: -0.4, color: c.text },
  wordmarkV: { color: c.accent },
  toggle: {
    flexDirection: "row",
    padding: 4,
    gap: 2,
    borderRadius: 999,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  toggleOption: { width: 44, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  toggleOptionOn: {
    backgroundColor: c.surface,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2
  },
  back: {
    width: 42,
    height: 42,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    marginRight: 10
  },
  backPressed: { backgroundColor: c.chipBg, borderColor: c.accent },
  steps: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepBar: { width: 28, height: 6, borderRadius: 999, backgroundColor: c.border },
  stepBarOn: { backgroundColor: c.accent },
  stepText: { marginLeft: 6, fontFamily: fonts.bold, fontSize: 12, color: c.muted },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 36 },
  stepDot: { width: 22, height: 22, borderRadius: 999, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  stepDotDone: { backgroundColor: c.success, borderColor: c.success },
  stepDotNow: { backgroundColor: c.accent, borderColor: c.chipBg, borderWidth: 5 },
  stepLabel: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: c.muted },
  stepLabelNow: { fontFamily: fonts.extrabold, color: c.text },
  stepLabelDone: { fontFamily: fonts.semibold },
  stepTag: { fontFamily: fonts.bold, fontSize: 12, color: c.muted },
  stepTagNow: { color: c.chipInk }
}));
