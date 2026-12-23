import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { approveWorker, getAdminWorker, rejectWorker, suspendWorker, unsuspendWorker } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminWorkerDetail } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Card, Loading, Subtitle, TextField, Title } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { colors, spacing } from "../../theme";
import { approvalChip, confirm, fmtDate, subscriptionChip } from "./adminUi";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminWorker">;
type Action = "approve" | "reject" | "suspend" | "unsuspend";

/** One worker: details, services, subscription and history, with Approve / Reject / Suspend / Unsuspend. */
export function AdminWorkerScreen({ route }: Props) {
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

  if (w.isPending) return <Loading text="Loading worker…" />;
  if (w.error || !w.data) return <Screen><Banner tone="error" text={w.error?.message ?? "Worker not found."} /></Screen>;
  const d = w.data;
  const suspended = !!d.suspension;
  const reasonOk = reason.trim().length >= 5;

  return (
    <Screen refreshing={w.isRefetching} onRefresh={() => void w.refetch()}>
      <Title>{d.fullName || "(no name)"}</Title>
      <Subtitle>+91 {d.mobileNumber} · registered {fmtDate(d.registeredAt)}</Subtitle>
      <View style={styles.chips}>{approvalChip(d)}{subscriptionChip(d.subscriptionStatus)}</View>
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      {/* actions first – this is what the admin came for */}
      {!suspended && !d.isApproved ? <Button title="Approve" loading={act.isPending && act.variables === "approve"} onPress={() => act.mutate("approve")} /> : null}
      {!suspended && d.verificationStatus !== "REJECTED" && mode !== "reject" ? (
        <Button title={d.isApproved ? "Revoke approval (reject)" : "Reject"} variant="secondary" onPress={() => { setMode("reject"); setReason(""); }} />
      ) : null}
      {mode ? (
        <Card>
          <TextField
            label={mode === "reject" ? "Reason (shown to the worker)" : "Reason for suspension"}
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={500}
            hint="At least 5 characters"
          />
          <Button
            title={mode === "reject" ? "Reject worker" : "Suspend worker"}
            variant="danger"
            disabled={!reasonOk}
            loading={act.isPending}
            onPress={() => act.mutate(mode)}
          />
          <Button title="Cancel" variant="link" onPress={() => setMode(null)} />
        </Card>
      ) : null}

      <Card>
        <Row label="Experience" value={d.experienceYears != null ? `${d.experienceYears} years` : "—"} />
        <Row label="Rating" value={d.totalRatings ? `${d.averageRating?.toFixed(1)} ★ (${d.totalRatings})` : "No ratings yet"} />
        <Row label="Availability" value={d.availabilityStatus ?? "—"} />
        <Row label="Subscription" value={`${d.subscriptionStatus ?? "None"}${d.subscriptionExpiryDate ? ` until ${d.subscriptionExpiryDate}` : ""}`} />
        <Row label="Monthly fee" value={d.currentMonthlyFee != null ? `₹${d.currentMonthlyFee}` : "—"} />
        {d.about ? <Text style={styles.about}>{d.about}</Text> : null}
      </Card>

      <Text style={styles.section}>Services ({d.services.length})</Text>
      {d.services.length ? (
        <Text style={styles.services}>{d.services.map((s) => s.categoryName).join(" · ")}</Text>
      ) : (
        <Banner tone="warning" text="No services chosen – this worker will not get any jobs." />
      )}

      {suspended ? (
        <Card>
          <Text style={styles.section}>Suspended</Text>
          <Text style={styles.about}>{d.suspension!.reason}</Text>
          <Subtitle>{fmtDate(d.suspension!.suspendedAt)}{d.suspension!.suspendedByName ? ` by ${d.suspension!.suspendedByName}` : ""}</Subtitle>
          <Button title="Unsuspend" loading={act.isPending && act.variables === "unsuspend"} onPress={() => act.mutate("unsuspend")} />
        </Card>
      ) : mode !== "suspend" ? (
        <Button title="Suspend worker" variant="link" onPress={() => { setMode("suspend"); setReason(""); }} />
      ) : null}

      <Text style={styles.section}>History</Text>
      {d.verificationHistory.length === 0 ? <Subtitle>No decisions yet.</Subtitle> : null}
      {d.verificationHistory.map((h) => (
        <View key={h.historyId} style={styles.hist}>
          <Text style={styles.histTitle}>{h.action} · {h.previousStatus} → {h.newStatus}</Text>
          <Text style={styles.histMeta}>{fmtDate(h.createdAt)}{h.actionByName ? ` · ${h.actionByName}` : ""}</Text>
          {h.remarks ? <Text style={styles.histMeta}>{h.remarks}</Text> : null}
        </View>
      ))}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", marginBottom: spacing.md },
  row: { flexDirection: "row", justifyContent: "space-between", marginBottom: spacing.xs },
  label: { color: colors.muted, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  about: { color: colors.text, fontSize: 15, marginTop: spacing.sm, lineHeight: 21 },
  section: { fontSize: 17, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.xs },
  services: { fontSize: 15, color: colors.text, lineHeight: 22 },
  hist: { borderLeftWidth: 3, borderLeftColor: colors.border, paddingLeft: spacing.sm, marginBottom: spacing.sm },
  histTitle: { fontSize: 14, fontWeight: "700", color: colors.text },
  histMeta: { fontSize: 13, color: colors.muted }
});
