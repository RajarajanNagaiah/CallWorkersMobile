import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { tr } from "../i18n";
import { fonts, makeStyles, useTheme } from "../theme";
import { ActionPopup } from "./ActionPopup";

export interface StepItem {
  /** Short label under the bar ("On way"). */
  label: string;
  /** Longer name in the popup ("On the way"). */
  title: string;
  /** When it happened (ISO); null = not yet. */
  at?: string | null;
  /** Extra line in the popup. */
  sub?: string | null;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

/**
 * The one-line step bar (green = done, orange = now, grey = next). Tapping it opens "Where is the job?":
 * every step with the time it was done, the current one and the ones still to come.
 */
export function StepBar({ steps, current, heading, subheading }: { steps: StepItem[]; current: number; heading?: string; subheading?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${tr("Step")} ${current + 1} / ${steps.length}: ${tr(steps[current]?.title ?? "")}. ${tr("Tap to see all steps")}`}
        onPress={() => setOpen(true)} hitSlop={6} style={({ pressed }) => [styles.wrap, pressed && styles.pressed]}>
        <Text style={styles.tap}>ⓘ {tr("tap")}</Text>
        <View style={styles.bars}>
          {steps.map((s, i) => <View key={s.label} style={[styles.bar, { backgroundColor: i < current ? "#2E9E5B" : i === current ? colors.accent : colors.border }]} />)}
        </View>
        <View style={styles.bars}>
          {steps.map((s, i) => <Text key={s.label} style={[styles.label, i === current && styles.labelNow]} numberOfLines={1}>{tr(s.label)}</Text>)}
        </View>
      </Pressable>

      {open ? (
        <ActionPopup kind="price" onClose={() => setOpen(false)} accessibilityLabel={tr("Where is the job?")}>
          <Text style={styles.title}>{heading ?? tr("Where is the job?")}</Text>
          {subheading ? <Text style={styles.subtitle}>{subheading}</Text> : null}
          <View>
            {steps.map((s, i) => {
              const done = i < current;
              const now = i === current;
              return (
                <View key={s.label} style={styles.row} accessible accessibilityLabel={`${tr(s.title)}: ${done ? tr("done") : now ? tr("now") : tr("next")}${s.at ? ` ${timeOf(s.at)}` : ""}`}>
                  <View style={styles.rail}>
                    <View style={[styles.dot, done && styles.dotDone, now && styles.dotNow]}>
                      <Text style={[styles.dotText, (done || now) && styles.dotTextOn]}>{done ? "✓" : now ? "●" : String(i + 1)}</Text>
                    </View>
                    {i < steps.length - 1 ? <View style={[styles.line, done && styles.lineDone]} /> : null}
                  </View>
                  <View style={styles.rowBody}>
                    <View style={styles.flex}>
                      <Text style={[styles.rowTitle, !done && !now && styles.rowTitleNext, now && styles.rowTitleNow]}>{tr(s.title)}</Text>
                      {s.sub ? <Text style={styles.rowSub}>{s.sub}</Text> : null}
                    </View>
                    <Text style={[styles.time, now && styles.timeNow]}>{s.at ? timeOf(s.at) : now ? tr("now") : ""}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        </ActionPopup>
      ) : null}
    </>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 4 },
  pressed: { opacity: 0.8 },
  tap: { alignSelf: "flex-end", fontFamily: fonts.extrabold, fontSize: 10.5, color: c.link, marginBottom: -2 },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 999 },
  label: { flex: 1, textAlign: "center", fontFamily: fonts.bold, fontSize: 9.5, color: c.muted },
  labelNow: { color: c.text, fontFamily: fonts.extrabold },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text, textAlign: "center" },
  subtitle: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted, textAlign: "center", marginTop: -6 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 12 },
  rail: { width: 30, alignItems: "center" },
  dot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  dotDone: { backgroundColor: "#2E9E5B", borderColor: "#2E9E5B" },
  dotNow: { backgroundColor: c.accent, borderColor: c.accent },
  dotText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.muted },
  dotTextOn: { color: "#FFFFFF" },
  line: { flex: 1, width: 3, minHeight: 14, backgroundColor: c.border },
  lineDone: { backgroundColor: "#2E9E5B" },
  rowBody: { flex: 1, flexDirection: "row", gap: 8, paddingBottom: 12 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 15, color: c.text },
  rowTitleNow: { fontFamily: fonts.extrabold },
  rowTitleNext: { color: c.muted },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  time: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.muted },
  timeNow: { color: c.chipInk }
}));
