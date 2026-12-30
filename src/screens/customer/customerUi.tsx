import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useInPopup } from "../../components/ActionPopup";

import { Icon, IconTile, serviceIcon, type IconName } from "../../components/brand";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

/** Drawn street-map background ("Nearby Pulse"): a picture only – never a real place. */
export function MapArt({ width, height, pin = true }: { width: number; height: number; pin?: boolean }) {
  const { colors, dark } = useTheme();
  const road = dark ? "#1D3A58" : "#FFFFFF";
  const cx = width / 2;
  const cy = height * 0.42;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={`M-10 ${height * 0.28} C${width * 0.26} ${height * 0.22} ${width * 0.5} ${height * 0.38} ${width + 10} ${height * 0.18}`} stroke={road} strokeWidth={14} fill="none" />
      <Path d={`M${width * 0.18} -10 C${width * 0.23} ${height * 0.32} ${width * 0.2} ${height * 0.65} ${width * 0.28} ${height + 10}`} stroke={road} strokeWidth={10} fill="none" />
      <Path d={`M-10 ${height * 0.75} C${width * 0.34} ${height * 0.65} ${width * 0.66} ${height * 0.8} ${width + 10} ${height * 0.64}`} stroke={road} strokeWidth={10} fill="none" />
      <Path d={`M${width * 0.75} -10 C${width * 0.71} ${height * 0.38} ${width * 0.77} ${height * 0.65} ${width * 0.71} ${height + 10}`} stroke={road} strokeWidth={8} fill="none" />
      {pin ? (
        <>
          <Circle cx={cx} cy={cy} r={46} fill={colors.ringFill} stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 6" />
          <Path d={`M${cx} ${cy + 18} C${cx} ${cy + 18} ${cx - 17} ${cy + 2} ${cx - 17} ${cy - 10} a17 17 0 0 1 34 0 C${cx + 17} ${cy + 2} ${cx} ${cy + 18} ${cx} ${cy + 18}z`} fill={colors.accent} />
          <Circle cx={cx} cy={cy - 11} r={6} fill="#102A43" />
        </>
      ) : null}
    </Svg>
  );
}

/** Small "Electrician" pill with the service icon. */
export function ServiceChip({ name }: { name: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.chip}>
      <Icon name={serviceIcon(name)} size={15} color={colors.chipInk} strokeWidth={2.2} />
      <Text style={styles.chipText}>{name}</Text>
    </View>
  );
}

/** Rounded panel used for cards on the redesigned customer screens. */
export function Panel({ children, style, highlight }: { children: ReactNode; style?: ViewStyle; highlight?: boolean }) {
  const styles = useStyles();
  // Inside a popup the popup is the card: no second border or background.
  const inPopup = useInPopup();
  if (inPopup) return <View style={[styles.panelBare, style]}>{children}</View>;
  return <View style={[styles.panel, highlight && styles.panelHighlight, style]}>{children}</View>;
}

/** Icon + title row at the top of a panel. */
export function PanelTitle({ icon, title }: { icon: IconName; title: string }) {
  const styles = useStyles();
  return (
    <View style={styles.panelTitleRow}>
      <IconTile name={icon} size={38} iconSize={20} />
      <Text style={styles.panelTitle} accessibilityRole="header">{title}</Text>
    </View>
  );
}

/** Two equal choice buttons ("Use my location" / "Choose on map"). */
export function ChoiceButton({ icon, title, selected, loading, onPress }: {
  icon: IconName; title: string; selected?: boolean; loading?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, busy: !!loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.choice, selected && styles.choiceOn, pressed && styles.pressed, loading && styles.dim]}
    >
      <Icon name={icon} size={18} color={selected ? colors.chipInk : colors.text} strokeWidth={2.2} />
      <Text style={[styles.choiceText, selected && styles.choiceTextOn]} numberOfLines={1}>{loading ? tr("Reading GPS…") : title}</Text>
    </Pressable>
  );
}

/** Round initials avatar. */
export function Avatar({ name, size = 56 }: { name: string; size?: number }) {
  const styles = useStyles();
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
  return (
    <View style={[styles.avatar, { width: size, height: size }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[styles.avatarText, { fontSize: size * 0.34 }]}>{initials}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  chip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.chipBg
  },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: c.chipInk },
  panel: { gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginBottom: 14 },
  panelHighlight: { borderWidth: 2, borderColor: c.accent },
  panelBare: { gap: 12 },
  panelTitleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  panelTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.3, color: c.text },
  choice: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 8,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border
  },
  choiceOn: { backgroundColor: c.chipBg, borderWidth: 2, borderColor: c.accent },
  choiceText: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  choiceTextOn: { color: c.chipInk },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.7 },
  avatar: { borderRadius: 999, backgroundColor: c.inverse, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.extrabold, color: c.onInverse }
}));
