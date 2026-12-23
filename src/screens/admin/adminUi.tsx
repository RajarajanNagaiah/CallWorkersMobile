import { Alert, Pressable, StyleSheet, Text, View } from "react-native";

import type { AdminWorkerListItem } from "../../api/types";
import { colors, radius, spacing } from "../../theme";

/** Promise wrapper around a two-button Alert. */
export const confirm = (title: string, message: string, ok: string, destructive = false) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: ok, style: destructive ? "destructive" : "default", onPress: () => resolve(true) }
    ], { cancelable: true, onDismiss: () => resolve(false) })
  );

type Tone = "warning" | "success" | "error" | "muted" | "info";
const TONES: Record<Tone, { bg: string; fg: string }> = {
  warning: { bg: "#FFF4E5", fg: "#B25E00" },
  success: { bg: "#E8F5E9", fg: "#2E7D32" },
  error: { bg: "#FDECEA", fg: "#C62828" },
  info: { bg: "#E8F1F8", fg: "#102A43" },
  muted: { bg: "#EEF1F4", fg: "#52606D" }
};

export function Chip({ text, tone }: { text: string; tone: Tone }) {
  const t = TONES[tone];
  return <Text style={[styles.chip, { backgroundColor: t.bg, color: t.fg }]}>{text}</Text>;
}

/** The one label an admin needs first: approval state (suspension wins). */
export function approvalChip(w: { verificationStatus: string; isApproved: boolean; isSuspended?: boolean; suspension?: unknown }) {
  if (w.isSuspended || w.suspension) return <Chip text="Suspended" tone="error" />;
  if (w.isApproved) return <Chip text="Approved" tone="success" />;
  if (w.verificationStatus === "REJECTED") return <Chip text="Rejected" tone="error" />;
  return <Chip text="Waiting for approval" tone="warning" />;
}

export function subscriptionChip(status: string | null) {
  switch (status) {
    case "ACTIVE": return <Chip text="Paid" tone="success" />;
    case "EXPIRED": return <Chip text="Expired" tone="error" />;
    case "PENDING": return <Chip text="Not paid" tone="muted" />;
    case null: case undefined: return <Chip text="No plan" tone="muted" />;
    default: return <Chip text={status} tone="muted" />;
  }
}

export function WorkerRow({ w, onPress, right }: { w: AdminWorkerListItem; onPress: () => void; right?: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowMain}>
        <Text style={styles.name} numberOfLines={1}>{w.fullName || "(no name)"}</Text>
        <Text style={styles.mobile}>+91 {w.mobileNumber} · {w.activeServiceCount} service{w.activeServiceCount === 1 ? "" : "s"}</Text>
        <View style={styles.chips}>
          {approvalChip(w)}
          {subscriptionChip(w.subscriptionStatus)}
        </View>
      </View>
      {right}
    </Pressable>
  );
}

export const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const styles = StyleSheet.create({
  chip: { fontSize: 12, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: "hidden", marginRight: 6 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm
  },
  pressed: { opacity: 0.8 },
  rowMain: { flex: 1, marginRight: spacing.sm },
  name: { fontSize: 16, fontWeight: "700", color: colors.text },
  mobile: { fontSize: 14, color: colors.muted, marginTop: 2 },
  chips: { flexDirection: "row", marginTop: 6, flexWrap: "wrap" }
});
