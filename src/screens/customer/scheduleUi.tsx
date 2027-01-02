import { Pressable, Text } from "react-native";

import type { RepeatKind, ScheduleSummary } from "../../api/types";
import { tr } from "../../i18n";
import { fonts, makeStyles } from "../../theme";

/* Scheduled jobs: date / time helpers and the choice chip, shared by the customer and worker screens (2027-01-01). */

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const REPEAT_LABEL: Record<RepeatKind, string> = {
  ONCE: "Once", DAILY: "Daily", WEEKLY: "Weekly", MONTHLY: "Monthly", QUARTERLY: "Every 3 months", HALF_YEARLY: "Every 6 months", YEARLY: "Yearly"
};
export const SLOTS = [
  { key: "M", label: "Morning", start: 9, end: 12 },
  { key: "A", label: "Afternoon", start: 12, end: 16 },
  { key: "E", label: "Evening", start: 16, end: 20 },
  { key: "D", label: "Whole day", start: 6, end: 22 }   // weddings, halls, catering
] as const;
export const monthKey = (s: string) => s.slice(0, 7);
export const monthText = (s: string) => parseDate(`${s}-01`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
export const EXACT_HOURS = Array.from({ length: 16 }, (_, i) => i + 6);   // 6 am … 9 pm, one-hour slot

const pad = (n: number) => String(n).padStart(2, "0");
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hhmm = (h: number) => `${pad(h)}:00`;
export const hourText = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? " am" : " pm"}`;
export const parseDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};
export const dayText = (s: string) => parseDate(s).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
export const slotText = (a: string, b: string) => `${hourText(Number(a.slice(0, 2)))}–${hourText(Number(b.slice(0, 2)))}`;
const daysText = (bits: number | null) => WEEKDAYS.filter((_, i) => ((bits ?? 0) & (1 << i)) !== 0).map((d) => tr(d)).join(", ");

export function repeatText(s: Pick<ScheduleSummary, "repeatKind" | "repeatDays" | "totalVisits">) {
  if (s.repeatKind === "ONCE") return tr("One time");
  const how = s.repeatKind === "WEEKLY" ? tr("Every week: {days}", { days: daysText(s.repeatDays) }) : tr(REPEAT_LABEL[s.repeatKind as RepeatKind] ?? s.repeatKind);
  return `${how} · ${tr("{n} visits", { n: s.totalVisits })}`;
}

export function Chip({ text, selected, disabled, onPress }: { text: string; selected?: boolean; disabled?: boolean; onPress: () => void }) {
  const styles = useChipStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected, disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.chip, selected && styles.chipOn, disabled && styles.dim, pressed && styles.pressed]}>
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{text}</Text>
    </Pressable>
  );
}

const useChipStyles = makeStyles((c) => ({
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  chipTextOn: { color: c.onAccent },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.85 }
}));
