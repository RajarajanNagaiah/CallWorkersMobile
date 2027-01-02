import { useMemo, useState } from "react";
import { PanResponder, Text, View, type LayoutChangeEvent } from "react-native";

import { fonts, makeStyles, useTheme } from "../theme";

/**
 * A slider with the value in a bubble above the knob (2027-01-01: no typing in admin settings).
 * Drag anywhere on the track, or tap to jump. Built on PanResponder – no extra native library.
 */
export function ValueSlider({ min, max, step = 1, value, onChange, format, color = "#2F80ED", accessibilityLabel }: {
  min: number; max: number; step?: number; value: number; onChange: (v: number) => void;
  format?: (v: number) => string; color?: string; accessibilityLabel: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  // The knob and bubble let touches through, so locationX is always measured on the track itself.
  const pan = useMemo(() => {
    const at = (px: number) => {
      if (width <= 0) return;
      const ratio = Math.min(1, Math.max(0, px / width));
      const raw = min + ratio * (max - min);
      const v = Math.min(max, Math.max(min, Math.round((raw - min) / step) * step + min));
      onChange(Number(v.toFixed(2)));
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => at(e.nativeEvent.locationX),
      onPanResponderMove: (e) => at(e.nativeEvent.locationX)
    });
  }, [width, min, max, step, onChange]);

  const ratio = max > min ? (Math.min(max, Math.max(min, value)) - min) / (max - min) : 0;
  const x = ratio * width;
  const text = format ? format(value) : String(value);
  const nudge = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));

  return (
    <View accessible accessibilityRole="adjustable" accessibilityLabel={accessibilityLabel} accessibilityValue={{ min, max, now: value, text }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => nudge(e.nativeEvent.actionName === "increment" ? step : -step)} style={styles.wrap}>
      <View style={styles.bubbleRow}>
        <View pointerEvents="none" style={[styles.bubble, { backgroundColor: color, left: Math.max(0, Math.min(width - 96, x - 48)) }]}>
          <Text style={styles.bubbleText} numberOfLines={1}>{text}</Text>
        </View>
      </View>
      <View style={styles.touch} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers}>
        <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.surfaceAlt }]} />
        <View pointerEvents="none" style={[styles.fill, { width: x, backgroundColor: color }]} />
        <View pointerEvents="none" style={[styles.knob, { left: x - 16, borderColor: color }]} />
      </View>
      <View style={styles.ends}>
        <Text style={styles.end}>{format ? format(min) : min}</Text>
        <Text style={styles.end}>{format ? format(max) : max}</Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { paddingVertical: 4 },
  bubbleRow: { height: 46 },
  bubble: { position: "absolute", top: 0, width: 96, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  bubbleText: { fontFamily: fonts.extrabold, fontSize: 17, color: "#FFFFFF" },
  touch: { height: 40, justifyContent: "center" },
  track: { position: "absolute", left: 0, right: 0, height: 8, borderRadius: 4 },
  fill: { position: "absolute", left: 0, height: 8, borderRadius: 4 },
  knob: { position: "absolute", width: 32, height: 32, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 4 },
  ends: { flexDirection: "row", justifyContent: "space-between" },
  end: { fontFamily: fonts.medium, fontSize: 11, color: c.muted }
}));
