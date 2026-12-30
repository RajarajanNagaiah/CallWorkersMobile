import { Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { fonts, makeStyles, useTheme } from "../theme";
import { tr } from "../i18n";

const STAR = "m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z";
const LABELS = ["", "Poor", "Below average", "Okay", "Good", "Excellent"];

function Star({ filled, size }: { filled: boolean; size: number }) {
  const { colors } = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={STAR} fill={filled ? colors.accent : "none"} stroke={filled ? colors.accent : colors.border} strokeWidth={1.8} strokeLinejoin="round" />
    </Svg>
  );
}

/** Read-only stars, e.g. "★★★★☆" for 4. */
export function StarRow({ value, size = 16 }: { value: number; size?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.row} accessible accessibilityLabel={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} filled={n <= value} size={size} />)}
    </View>
  );
}

/** Five big tappable stars with the meaning of the chosen value under them. */
export function StarPicker({ value, onChange, disabled }: { value: number; onChange: (stars: number) => void; disabled?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.picker}>
      <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={tr("Rating")}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${n} star${n === 1 ? "" : "s"}, ${LABELS[n]}`}
            accessibilityState={{ checked: value === n, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(n)}
            hitSlop={4}
            style={styles.tap}
          >
            <Star filled={n <= value} size={40} />
          </Pressable>
        ))}
      </View>
      <Text style={styles.label}>{value ? LABELS[value] : tr("Tap a star")}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", alignItems: "center", gap: 2 },
  picker: { alignItems: "center", gap: 6 },
  tap: { padding: 4 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: c.muted }
}));
