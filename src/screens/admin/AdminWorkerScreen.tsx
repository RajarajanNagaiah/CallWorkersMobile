import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from "react-native";

import { approveWorker, getAdminWorker, rejectWorker, suspendWorker, unsuspendWorker } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminWorkerDetail } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Icon } from "../../components/brand";
import { Banner, Button, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { approvalChip, confirm, fmtDate, subscriptionChip } from "./adminUi";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminWorker">;
type Action = "approve" | "reject" | "suspend" | "unsuspend";

/** One worker: details, services, subscription and history, with Approve / Reject / Suspend / Unsuspend. */
export function AdminWorkerScreen({ route }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { workerId } = route.params;
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<"reject" | "suspend" | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const w = useQuery<AdminWorkerDetail, ApiError>({
    queryKey: ["admin", "worker", workerId],
    queryFn: () => getAdminWorker(workerId)
  });

  const act = useMutation<string | null, ApiError, Action>({
    mutationFn: async (a) => {
      const name = w.data?.fullName || w.data?.mobileNumber || "worker";
      switch (a) {
        case "approve":
          if (!(await confirm(`Approve ${name}?`, "The worker can receive jobs once the subscription is paid.", "Approve"))) return null;
          await approveWorker(workerId);
          return `${name} approved.`;
        case "reject":
          await rejectWorker(workerId, reason);
          return `${name} rejected. The worker sees your reason.`;
        case "suspend":
          if (!(await confirm(`Suspend ${name}?`, "The worker is logged out and stops receiving jobs.", "Suspend", true))) return null;
          await suspendWorker(workerId, reason);
          return `${name} suspended.`;
        case "unsuspend":
          await unsuspendWorker(workerId);
          return `${name} can log in again.`;
      }
    },
    onMutate: () => setNotice(null),
    onSuccess: (t) => {
      if (!t) return;
      setNotice({ tone: "success", text: t });
      setMode(null);
      setReason("");
    },
    onError: (e) => setNotice({ tone: "error", text: e.fieldErrors.reason?.[0] ?? e.message }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin"] })
  });

  if (w.isPending) return <Loading text={tr("Loading worker…")} />;
  if (w.error || !w.data) return <Screen><Banner tone="error" text={w.error?.message ?? tr("Worker not found.")} /></Screen>;
  const d = w.data;
  const suspended = !!d.suspension;
  const reasonOk = reason.trim().length >= 5;

  const name = d.fullName || "(no name)";
  const initials = (d.fullName || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
  const canApprove = !suspended && !d.isApproved;
  const canReject = !suspended && d.verificationStatus !== "REJECTED";

  return (
    <Screen refreshing={w.isRefetching} onRefresh={() => void w.refetch()}>
      <View style={styles.head}>
        <View style={styles.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={styles.flex}>
          <Text style={styles.name} accessibilityRole="header">{name}</Text>
          <Text style={styles.sub}>+91 {d.mobileNumber} {tr("· registered")}{" "}{fmtDate(d.registeredAt)}</Text>
          <View style={styles.chips}>{approvalChip(d)}{subscriptionChip(d.subscriptionStatus)}</View>
        </View>
      </View>
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      {/* actions first – this is what the admin came for */}
      {canApprove || canReject ? (
        <View style={styles.actions}>
          {canApprove ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy: act.isPending && act.variables === "approve" }}
              disabled={act.isPending}
              onPress={() => act.mutate("approve")}
              style={({ pressed }) => [styles.approve, pressed && styles.pressed, act.isPending && styles.dim]}
            >
              <Icon name="check" size={20} color={colors.onAccent} strokeWidth={2.6} />
              <Text style={styles.approveText}>{act.isPending && act.variables === "approve" ? tr("Approving…") : tr("Approve")}</Text>
            </Pressable>
          ) : null}
          {canReject ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => { setMode("reject"); setReason(""); }}
              style={({ pressed }) => [styles.reject, !canApprove && styles.rejectWide, pressed && styles.pressed]}
            >
              <Text style={styles.rejectText}>{d.isApproved ? tr("Revoke approval") : tr("Reject")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.details}>
        <Row label={tr("Experience")} value={d.experienceYears != null ? `${d.experienceYears} years` : "—"} />
        <Row label={tr("Rating")} value={d.totalRatings ? `${d.averageRating?.toFixed(1)} ★ (${d.totalRatings})` : "No ratings yet"} />
        <Row label={tr("Availability")} value={d.availabilityStatus ?? "—"} />
        <Row label={tr("Subscription")} value={`${d.subscriptionStatus ?? "None"}${d.subscriptionExpiryDate ? ` until ${d.subscriptionExpiryDate}` : ""}`} />
        <Row label={tr("Monthly fee")} value={d.currentMonthlyFee != null ? `₹${d.currentMonthlyFee}` : "—"} last />
      </View>
      {d.about ? <Text style={styles.about}>{d.about}</Text> : null}

      <Text style={styles.section} accessibilityRole="header">{tr("Services (")}{d.services.length})</Text>
      {d.services.length ? (
        <View style={styles.serviceChips}>
          {d.services.map((sv) => (
            <Text key={sv.categoryName} style={styles.serviceChip}>{sv.categoryName}</Text>
          ))}
        </View>
      ) : (
        <Banner tone="warning" text={tr("No services chosen – this worker will not get any jobs.")} />
      )}

      {suspended ? (
        <View style={styles.suspended}>
          <Text style={styles.suspendedTitle}>{tr("Suspended")}</Text>
          <Text style={styles.about}>{d.suspension!.reason}</Text>
          <Text style={styles.sub}>{fmtDate(d.suspension!.suspendedAt)}{d.suspension!.suspendedByName ? ` by ${d.suspension!.suspendedByName}` : ""}</Text>
          <Button title={tr("Unsuspend")} loading={act.isPending && act.variables === "unsuspend"} onPress={() => act.mutate("unsuspend")} />
        </View>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">{tr("History")}</Text>
      {d.verificationHistory.length === 0 ? <Text style={styles.sub}>{tr("No decisions yet.")}</Text> : null}
      {d.verificationHistory.map((h) => (
        <View key={h.historyId} style={styles.hist}>
          <Text style={styles.histTitle}>{h.action} · {h.previousStatus} → {h.newStatus}</Text>
          <Text style={styles.histMeta}>{fmtDate(h.createdAt)}{h.actionByName ? ` · ${h.actionByName}` : ""}</Text>
          {h.remarks ? <Text style={styles.histMeta}>{h.remarks}</Text> : null}
        </View>
      ))}

      {!suspended ? (
        <Button title={tr("Suspend worker")} variant="link" onPress={() => { setMode("suspend"); setReason(""); }} style={styles.suspendLink} />
      ) : null}

      {/* Reject / suspend: the reason is asked in a bottom sheet (shown to the worker for a rejection). */}
      <Modal visible={mode !== null} transparent animationType="slide" onRequestClose={() => setMode(null)}>
        <KeyboardAvoidingView style={styles.sheetWrap} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={styles.backdrop} accessibilityLabel={tr("Close")} onPress={() => setMode(null)} />
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.grabber} />
            <View style={styles.sheetHead}>
              <View style={styles.sheetIcon}>
                <Icon name="close" size={22} color={colors.danger} strokeWidth={2.4} />
              </View>
              <Text style={styles.sheetTitle} accessibilityRole="header">
                {mode === "suspend" ? `Suspend ${name}?` : `Reject ${name}?`}
              </Text>
            </View>
            <Text style={styles.sheetText}>
              {mode === "suspend"
                ? tr("The worker is logged out and stops receiving jobs until you unsuspend them.")
                : tr("The worker gets a notification with your reason, so tell them what to fix.")}
            </Text>
            <Text style={styles.label} nativeID="reasonLabel">{mode === "suspend" ? tr("Reason for suspension") : tr("Reason (shown to the worker)")}</Text>
            <TextInput
              accessibilityLabelledBy="reasonLabel"
              accessibilityLabel={mode === "suspend" ? tr("Reason for suspension") : tr("Reason shown to the worker")}
              style={styles.reason}
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={500}
              autoFocus
              placeholder={tr("At least 5 characters")}
              placeholderTextColor={colors.muted}
            />
            <Text style={styles.hint}>{tr("5 to 500 characters")}</Text>
            {notice?.tone === "error" ? <Banner tone="error" text={notice.text} /> : null}
            <Button
              title={mode === "suspend" ? tr("Suspend worker") : tr("Reject worker")}
              variant="danger"
              disabled={!reasonOk}
              loading={act.isPending}
              onPress={() => mode && act.mutate(mode)}
            />
            <Button title={tr("Cancel")} variant="link" onPress={() => setMode(null)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.rowLine]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.6 },
  head: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 16 },
  avatar: { width: 60, height: 60, borderRadius: 999, backgroundColor: c.chipBg, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 21, color: c.chipInk },
  name: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.5, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, marginTop: 2 },
  chips: { flexDirection: "row", flexWrap: "wrap", marginTop: 6 },
  actions: { flexDirection: "row", gap: 10, marginBottom: 16 },
  approve: { flex: 2, height: 54, borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: c.accent },
  approveText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.onAccent },
  reject: { flex: 1, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.border },
  rejectWide: { flex: 1 },
  rejectText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.danger },
  details: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 46 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: c.border },
  rowLabel: { fontFamily: fonts.regular, fontSize: 14, color: c.muted },
  rowValue: { flexShrink: 1, textAlign: "right", fontFamily: fonts.bold, fontSize: 14, color: c.text },
  about: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: c.text, marginBottom: 8 },
  section: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text, marginTop: 12, marginBottom: 8 },
  serviceChips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  serviceChip: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: c.chipInk,
    backgroundColor: c.chipBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    overflow: "hidden"
  },
  suspended: { gap: 8, padding: 16, borderRadius: 22, backgroundColor: c.errorBg, marginTop: 16 },
  suspendedTitle: { fontFamily: fonts.extrabold, fontSize: 17, color: c.danger },
  hist: { borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: 10, marginBottom: 10 },
  histTitle: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  histMeta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  suspendLink: { alignSelf: "center", marginTop: 8 },
  sheetWrap: { flex: 1, justifyContent: "flex-end" },
  backdrop: { ...{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }, backgroundColor: "rgba(4,12,22,0.55)" },
  sheet: {
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: c.surface
  },
  grabber: { alignSelf: "center", width: 44, height: 5, borderRadius: 999, backgroundColor: c.border },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  sheetIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: c.errorBg, alignItems: "center", justifyContent: "center" },
  sheetTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.3, color: c.text },
  sheetText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: c.muted },
  label: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  reason: {
    minHeight: 96,
    textAlignVertical: "top",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: c.accent,
    backgroundColor: c.surface,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: c.text
  },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: c.muted }
}));
