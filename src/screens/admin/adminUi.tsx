import type { ReactNode } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";

import type { AdminWorkerListItem } from "../../api/types";
import { fonts, makeStyles, type Palette, useTheme } from "../../theme";
import { tr } from "../../i18n";

/** Promise wrapper around a two-button Alert. */
export const confirm = (title: string, message: string, ok: string, destructive = false) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(tr(title), tr(message), [
      { text: tr("Cancel"), style: "cancel", onPress: () => resolve(false) },
      { text: tr(ok), style: destructive ? "destructive" : "default", onPress: () => resolve(true) }
    ], { cancelable: true, onDismiss: () => resolve(false) })
  );

type Tone = "warning" | "success" | "error" | "muted" | "info";
const tones = (c: Palette): Record<Tone, { bg: string; fg: string }> => ({
  warning: { bg: c.warningBg, fg: c.warning },
  success: { bg: c.successBg, fg: c.success },
  error: { bg: c.errorBg, fg: c.danger },
  info: { bg: c.infoBg, fg: c.text },
  muted: { bg: c.surfaceAlt, fg: c.muted }
});

export function Chip({ text, tone }: { text: string; tone: Tone }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = tones(colors)[tone];
  return <Text style={[styles.chip, { backgroundColor: t.bg, color: t.fg }]}>{tr(text)}</Text>;
}

/** The one label an admin needs first: approval state (suspension wins). */
export function approvalChip(w: { verificationStatus: string; isApproved: boolean; isSuspended?: boolean; suspension?: unknown }) {
  if (w.isSuspended || w.suspension) return <Chip text={tr("Suspended")} tone="error" />;
  if (w.isApproved) return <Chip text={tr("Approved")} tone="success" />;
  if (w.verificationStatus === "REJECTED") return <Chip text={tr("Rejected")} tone="error" />;
  return <Chip text={tr("Waiting for approval")} tone="warning" />;
}

export function subscriptionChip(status: string | null) {
  switch (status) {
    case "ACTIVE": return <Chip text={tr("Paid")} tone="success" />;
    case "EXPIRED": return <Chip text={tr("Expired")} tone="error" />;
    case "PENDING": return <Chip text={tr("Not paid")} tone="muted" />;
    case null: case undefined: return <Chip text={tr("No plan")} tone="muted" />;
    default: return <Chip text={status} tone="muted" />;
  }
}

export function WorkerRow({ w, onPress, right }: { w: AdminWorkerListItem; onPress: () => void; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        <Text style={styles.name} numberOfLines={1}>{w.fullName || tr("(no name)")}</Text>
        <Text style={styles.mobile}>+91 {w.mobileNumber} · {w.activeServiceCount} {tr("service")}{w.activeServiceCount === 1 ? "" : "s"}</Text>
        <View style={styles.chips}>
          {approvalChip(w)}
          {subscriptionChip(w.subscriptionStatus)}
        </View>
      </Pressable>
      {right}
    </View>
  );
}

/** Compact orange "Approve" button for list rows. */
export function ApproveButton({ loading, onPress }: { loading: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading }}
      disabled={loading}
      onPress={onPress}
      style={({ pressed }) => [styles.approve, pressed && styles.pressed]}
    >
      {loading ? <ActivityIndicator color={colors.onAccent} /> : <Text style={styles.approveText}>{tr("Approve")}</Text>}
    </Pressable>
  );
}

export const fmtDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const useStyles = makeStyles((c) => ({
  chip: {
    fontFamily: fonts.extrabold,
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    marginRight: 6
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 20,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 12,
    marginBottom: 10
  },
  pressed: { opacity: 0.8 },
  rowMain: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  mobile: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, marginTop: 2 },
  chips: { flexDirection: "row", marginTop: 6, flexWrap: "wrap" },
  approve: { height: 44, minWidth: 96, paddingHorizontal: 16, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.accent },
  approveText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.onAccent }
}));
