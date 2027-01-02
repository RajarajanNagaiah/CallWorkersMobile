import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { adminReviewScope, adminScopeReports, adminStrikeAlerts, adminListStrikes, adminVoidStrike } from "../../api/priceLock";
import type { AdminScopeReport, StrikeAlert, WorkerStrike } from "../../api/types";
import { BookingPhoto, SCOPE_REASON_TEXT } from "../../components/PriceLock";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { FilterTabs, ListBox, ListRow, Sheet } from "./adminKit";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminStrikes">;
type Tab = "alerts" | "strikes" | "reports";

const REASON_TEXT: Record<string, string> = {
  LATE_START: "Did not tap “On the way” in time",
  ABANDONED: "Left the job",
  ADMIN: "Added by admin",
  SCHEDULE_CANCEL: "Dropped a scheduled visit late",
  SCHEDULE_NO_SHOW: "Did not come to a scheduled visit"
};

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Admin: worker strikes (late start → job moved), workers with many strikes, and "Job is different" reports to review. */
export function AdminStrikesScreen({ navigation }: Props) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("alerts");
  const [voiding, setVoiding] = useState<WorkerStrike | null>(null);
  const [reviewing, setReviewing] = useState<AdminScopeReport | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const alerts = useQuery<StrikeAlert[], ApiError>({ queryKey: ["admin", "strikes", "alerts"], queryFn: adminStrikeAlerts });
  const strikes = useQuery<WorkerStrike[], ApiError>({ queryKey: ["admin", "strikes", "list"], queryFn: () => adminListStrikes(30), enabled: tab === "strikes" });
  const reports = useQuery<AdminScopeReport[], ApiError>({ queryKey: ["admin", "scope-reports"], queryFn: () => adminScopeReports(true), enabled: tab === "reports" });

  const voidStrike = useMutation<void, ApiError, { id: number; reason: string }>({
    mutationFn: (v) => adminVoidStrike(v.id, v.reason),
    onSuccess: () => {
      setVoiding(null);
      setNotice("Strike removed.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "strikes"] });
    }
  });
  const review = useMutation<void, ApiError, { id: number; note: string }>({
    mutationFn: (v) => adminReviewScope(v.id, v.note),
    onSuccess: () => {
      setReviewing(null);
      setNotice("Report marked as reviewed.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "scope-reports"] });
    }
  });

  const active = tab === "alerts" ? alerts : tab === "strikes" ? strikes : reports;

  return (
    <Screen refreshing={active.isRefetching} onRefresh={() => void active.refetch()}>
      {notice ? <Banner tone="success" text={notice} /> : null}
      <FilterTabs<Tab>
        items={[{ key: "alerts", label: `Warnings${alerts.data?.length ? ` (${alerts.data.length})` : ""}` }, { key: "strikes", label: "All strikes" }, { key: "reports", label: "Job is different" }]}
        value={tab} onChange={(t) => { setNotice(null); setTab(t); }} />
      {active.error ? <Banner tone="error" text={active.error.message} /> : null}
      {active.isPending ? <Loading text={tr("Loading…")} /> : null}

      {tab === "alerts" && alerts.data ? (
        alerts.data.length ? (
          <>
            <Text style={styles.hint}>{tr("Workers with many strikes in the last 30 days. Open the worker to call, warn or suspend.")}</Text>
            <ListBox>
              {alerts.data.map((a, i) => (
                <ListRow key={a.workerId} first={i === 0} title={a.workerName ?? `Worker #${a.workerId}`}
                  sub={`${a.strikes30Days} strikes · last ${when(a.lastStrikeAt)}${a.workerMobile ? ` · ${a.workerMobile}` : ""}`}
                  right={a.isSuspended ? <Chip text={tr("Suspended")} tone="error" /> : <Chip text={`${a.strikes30Days}`} tone="warning" />}
                  onPress={() => navigation.navigate("AdminWorker", { workerId: a.workerId })} />
              ))}
            </ListBox>
          </>
        ) : <Text style={styles.hint}>{tr("No worker has reached the warning count.")}</Text>
      ) : null}

      {tab === "strikes" && strikes.data ? (
        strikes.data.length ? (
          <ListBox>
            {strikes.data.map((s, i) => (
              <ListRow key={s.strikeId} first={i === 0} title={`${s.workerName ?? `Worker #${s.workerId}`} · ${REASON_TEXT[s.reason] ?? s.reason}`}
                sub={`${when(s.createdAt)}${s.bookingId ? ` · booking #${s.bookingId}` : ""}${s.note ? ` · ${s.note}` : ""}${s.voided ? ` · removed: ${s.voidReason ?? ""}` : ""}`}
                right={s.voided ? <Chip text={tr("Removed")} tone="muted" /> : undefined}
                onPress={s.voided ? undefined : () => { setText(""); voidStrike.reset(); setVoiding(s); }} />
            ))}
          </ListBox>
        ) : <Text style={styles.hint}>{tr("No strikes in the last 30 days.")}</Text>
      ) : null}

      {tab === "reports" && reports.data ? (
        reports.data.length ? (
          <>
            <Text style={styles.hint}>{tr("The price never changes on these. Check that workers do not use “Job is different” to push customers.")}</Text>
            {reports.data.map((r) => (
              <View key={r.reportId} style={styles.card}>
                <View style={styles.cardHead}>
                  <Text style={styles.title}>{r.categoryName ?? tr("Job")} {tr("· booking #")}{r.bookingId}</Text>
                  <Chip text={r.status === "OPEN" ? tr("Waiting") : r.status === "ENDED" ? tr("Ended (travel)") : r.status === "DESCRIBED_ONLY" ? tr("Described work") : r.status} tone={r.status === "ENDED" ? "warning" : "info"} />
                </View>
                <Text style={styles.body}>{r.workerName ?? `Worker #${r.workerId}`}: {SCOPE_REASON_TEXT[r.reason] ?? r.reason}{r.note ? ` – “${r.note}”` : ""}</Text>
                {r.attachmentId ? <BookingPhoto bookingId={r.bookingId} attachmentId={r.attachmentId} label={tr("Photo of the work")} /> : null}
                <Text style={styles.hint}>{when(r.reportedAt)}{r.answeredAt ? ` · answered ${when(r.answeredAt)}` : ""}</Text>
                <View style={styles.row}>
                  <Button title={tr("Open booking")} variant="secondary" onPress={() => navigation.navigate("AdminDispatch", { bookingId: r.bookingId })} style={styles.flex} />
                  <Button title={tr("Mark reviewed")} onPress={() => { setText(""); review.reset(); setReviewing(r); }} style={styles.flex} />
                </View>
              </View>
            ))}
          </>
        ) : <Text style={styles.hint}>{tr("No reports waiting for review.")}</Text>
      ) : null}

      <Sheet visible={!!voiding} onClose={() => setVoiding(null)} title={tr("Remove this strike?")}
        sub={voiding ? `${voiding.workerName ?? tr("Worker")} · ${REASON_TEXT[voiding.reason] ?? voiding.reason} · ${when(voiding.createdAt)}` : undefined}>
        <TextField label={tr("Why remove it? (kept in the record)")} value={text} onChangeText={setText} maxLength={300} />
        {voidStrike.error ? <Banner tone="error" text={voidStrike.error.message} /> : null}
        <Button title={tr("Remove strike")} variant="danger" disabled={text.trim().length < 3} loading={voidStrike.isPending}
          onPress={() => voiding && voidStrike.mutate({ id: voiding.strikeId, reason: text.trim() })} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setVoiding(null)} />
      </Sheet>

      <Sheet visible={!!reviewing} onClose={() => setReviewing(null)} title={tr("Mark as reviewed")}
        sub={reviewing ? `Booking #${reviewing.bookingId} · ${reviewing.workerName ?? tr("Worker")}` : undefined}>
        <TextField label={tr("Your note")} placeholder={tr("e.g. Genuine – bigger leak than described")} value={text} onChangeText={setText} maxLength={500} />
        {review.error ? <Banner tone="error" text={review.error.message} /> : null}
        <Button title={tr("Save")} disabled={text.trim().length < 2} loading={review.isPending}
          onPress={() => reviewing && review.mutate({ id: reviewing.reportId, note: text.trim() })} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setReviewing(null)} />
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8 },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  card: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { flex: 1, fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  body: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, color: c.text }
}));
