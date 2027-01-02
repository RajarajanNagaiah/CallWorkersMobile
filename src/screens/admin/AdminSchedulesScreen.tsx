import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import {
  adminCancelSchedule, adminResolveScheduleIssue, adminSchedule, adminScheduleCounts, adminScheduleIssues, adminSchedules
} from "../../api/adminSchedules";
import type { ApiError } from "../../api/client";
import type { AdminScheduleCounts, AdminScheduleDetail, AdminScheduleEvent, AdminScheduleRow } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { dayText, slotText } from "../customer/scheduleUi";
import { FilterTabs, ListBox, ListRow, SectionTitle, Sheet, StatTile } from "./adminKit";
import { Chip } from "./adminUi";

/*
 * Scheduled jobs – admin monitor (step 7, 2027-01-01; mockups ScAdminList / ScAdminIssues / ScAdminJob).
 * Needs action first (late, missed, worker cancelled, no prices…): open the job, see its whole story, mark handled.
 * The Excel / PDF report is in Reports → "Scheduled jobs". Customer mobiles are masked.
 */

type Tab = "ISSUES" | "OPEN" | "ALL";

const STATUS_CHIP: Record<string, { text: string; tone: "warning" | "success" | "error" | "muted" | "info" }> = {
  QUOTING: { text: "Waiting for prices", tone: "info" },
  NO_QUOTES: { text: "No prices came", tone: "warning" },
  CONFIRMED: { text: "Worker chosen", tone: "success" },
  COMPLETED: { text: "Completed", tone: "muted" },
  CANCELLED: { text: "Cancelled", tone: "muted" },
  EXPIRED: { text: "Expired", tone: "muted" }
};

/** What each event kind means, in plain words. */
const KIND: Record<string, string> = {
  REQUESTED: "Customer booked for later",
  INVITED: "Workers asked for a price",
  QUOTE_SENT: "Price sent",
  QUOTE_CHANGED: "Price changed",
  QUOTE_WITHDRAWN: "Price taken back",
  NO_QUOTES: "No price came",
  EXPIRED: "Nobody chosen in time",
  CHOSEN: "Worker chosen",
  VISIT_STARTED: "Visit started (booking made)",
  VISIT_DONE: "Visit done",
  LATE: "Worker late",
  MISSED: "Visit missed",
  SKIPPED: "Customer skipped a visit",
  WORKER_CANCELLED: "Worker cancelled a visit",
  WORKER_STOPPED: "Worker stopped the job",
  MOVE_ASKED: "Move asked",
  MOVED: "Visit moved",
  MOVE_DECLINED: "Move declined",
  CANCELLED: "Cancelled",
  RESOLVED: "Handled by admin"
};
const kindText = (k: string) => tr(KIND[k] ?? k);
const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function StatusChip({ status }: { status: string }) {
  const s = STATUS_CHIP[status] ?? { text: status, tone: "muted" as const };
  return <Chip text={s.text} tone={s.tone} />;
}

// ============================================================================ list + issues

type ListProps = NativeStackScreenProps<AdminStackParamList, "AdminSchedules">;

export function AdminSchedulesScreen({ navigation, route }: ListProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>(route.params?.tab ?? "ISSUES");
  const [search, setSearch] = useState("");
  const [resolving, setResolving] = useState<AdminScheduleEvent | null>(null);
  const [note, setNote] = useState("");

  const counts = useQuery<AdminScheduleCounts, ApiError>({ queryKey: ["admin", "schedules", "counts"], queryFn: adminScheduleCounts, refetchInterval: 60_000 });
  const issues = useQuery<AdminScheduleEvent[], ApiError>({
    queryKey: ["admin", "schedules", "issues"], queryFn: adminScheduleIssues, enabled: tab === "ISSUES", refetchInterval: 60_000
  });
  const list = useQuery<AdminScheduleRow[], ApiError>({
    queryKey: ["admin", "schedules", "list", tab, search.trim()], queryFn: () => adminSchedules(tab, search.trim() || undefined), enabled: tab !== "ISSUES"
  });
  const resolve = useMutation<void, ApiError, { id: number; note?: string }>({
    mutationFn: ({ id, note: n }) => adminResolveScheduleIssue(id, n),
    onSuccess: () => {
      setResolving(null);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["admin", "schedules"] });
    }
  });

  const c = counts.data;
  const refreshing = counts.isRefetching || issues.isRefetching || list.isRefetching;

  return (
    <Screen refreshing={refreshing} onRefresh={() => { void counts.refetch(); void (tab === "ISSUES" ? issues.refetch() : list.refetch()); }}>
      {c && !c.ready ? <Banner tone="warning" text={tr("Run the Scheduled Jobs SQL script first.")} /> : null}
      {c && c.ready && !c.enabled ? <Banner text={tr("Booking for later is OFF for customers (More → Scheduled jobs settings). Running jobs go on.")} /> : null}
      {c ? (
        <View style={styles.tiles}>
          <StatTile value={String(c.openIssues)} label={tr("Needs action")} tone={c.openIssues > 0 ? "danger" : "text"} onPress={() => setTab("ISSUES")} />
          <StatTile value={String(c.quoting)} label={tr("Waiting for prices")} onPress={() => setTab("OPEN")} />
          <StatTile value={String(c.confirmed)} label={tr("Running")} tone="success" onPress={() => setTab("OPEN")} />
          <StatTile value={String(c.visitsToday)} label={tr("Visits today")} />
        </View>
      ) : null}

      <FilterTabs<Tab> value={tab} onChange={setTab}
        items={[{ key: "ISSUES", label: "Needs action" }, { key: "OPEN", label: "Open" }, { key: "ALL", label: "All" }]} />

      {tab === "ISSUES" ? (
        <>
          {issues.isPending ? <Loading text={tr("Loading…")} /> : null}
          {issues.error ? <Banner tone="error" text={issues.error.message} /> : null}
          {issues.data && issues.data.length === 0 ? <Banner tone="success" text={tr("Nothing to handle. 👍")} /> : null}
          {issues.data?.length ? (
            <ListBox>
              {issues.data.map((e, i) => (
                <ListRow key={e.eventId} first={i === 0}
                  title={`${kindText(e.kind)} · #${e.seriesId}${e.visitNo ? ` · ${tr("visit {n}", { n: e.visitNo })}` : ""}`}
                  sub={`${e.category ?? ""} · ${when(e.createdAt)}${e.detail ? ` · ${e.detail}` : ""}`}
                  right={<Button title={tr("Handled")} variant="secondary" onPress={() => setResolving(e)} style={styles.smallBtn} />}
                  onPress={() => navigation.navigate("AdminScheduleDetail", { seriesId: e.seriesId })} />
              ))}
            </ListBox>
          ) : null}
        </>
      ) : (
        <>
          <TextField label={tr("Search")} placeholder={tr("Job no., customer, worker, service or area")} value={search} onChangeText={setSearch} />
          {list.isPending ? <Loading text={tr("Loading…")} /> : null}
          {list.error ? <Banner tone="error" text={list.error.message} /> : null}
          {list.data && list.data.length === 0 ? <Banner text={tr("No scheduled jobs here.")} /> : null}
          {list.data?.length ? (
            <ListBox>
              {list.data.map((r, i) => (
                <ListRow key={r.seriesId} first={i === 0}
                  title={`#${r.seriesId} · ${r.category}${r.openIssues > 0 ? ` · ⚠ ${r.openIssues}` : ""}`}
                  sub={`${r.customer} ${r.customerMobile} · ${r.nextVisitDate ? `${dayText(r.nextVisitDate)} ${slotText(r.slotStart, r.slotEnd)}` : r.area ?? ""}` +
                    `${r.worker ? ` · 👷 ${r.worker}` : r.status === "QUOTING" ? ` · ${tr("{q} price(s) / {n} asked", { q: r.quotes, n: r.invited })}` : ""}`}
                  right={<StatusChip status={r.status} />}
                  onPress={() => navigation.navigate("AdminScheduleDetail", { seriesId: r.seriesId })} />
              ))}
            </ListBox>
          ) : null}
        </>
      )}
      <Text style={styles.small}>{tr("Excel / PDF: Reports → Scheduled jobs.")}</Text>

      <Sheet visible={!!resolving} title={tr("Mark as handled")} sub={resolving ? kindText(resolving.kind) : undefined} onClose={() => setResolving(null)}>
        <TextField label={tr("What did you do? (optional)")} value={note} onChangeText={setNote} maxLength={300} tamil />
        <Button title={tr("Handled")} loading={resolve.isPending} onPress={() => resolving && resolve.mutate({ id: resolving.eventId, note: note.trim() || undefined })} />
        {resolve.error ? <Banner tone="error" text={resolve.error.message} /> : null}
      </Sheet>
    </Screen>
  );
}

// ============================================================================ one job's story

type DetailProps = NativeStackScreenProps<AdminStackParamList, "AdminScheduleDetail">;

const VISIT: Record<string, string> = {
  PLANNED: "Planned", BOOKED: "Started", DONE: "Done", SKIPPED: "Skipped", CANCELLED: "Cancelled", MISSED: "Missed", NOT_HOME: "Not home"
};
const QUOTE: Record<string, string> = {
  SENT: "Waiting", CHOSEN: "Chosen", NOT_CHOSEN: "Not chosen", WITHDRAWN: "Taken back", EXPIRED: "Closed"
};

export function AdminScheduleDetailScreen({ route, navigation }: DetailProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { seriesId } = route.params;
  const q = useQuery<AdminScheduleDetail, ApiError>({ queryKey: ["admin", "schedules", "one", seriesId], queryFn: () => adminSchedule(seriesId) });
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [resolveId, setResolveId] = useState<number | null>(null);
  const done = () => {
    setCancelOpen(false);
    setResolveId(null);
    void queryClient.invalidateQueries({ queryKey: ["admin", "schedules"] });
  };
  const cancel = useMutation<void, ApiError, void>({ mutationFn: () => adminCancelSchedule(seriesId, reason.trim()), onSuccess: done });
  const resolve = useMutation<void, ApiError, number>({ mutationFn: (id) => adminResolveScheduleIssue(id), onSuccess: done });

  if (q.isPending) return <Loading text={tr("Loading…")} />;
  const d = q.data;
  if (!d) return <Screen><Banner tone="error" text={q.error?.message ?? tr("Not found.")} /></Screen>;
  const s = d.summary;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}
      footer={d.canCancel ? <Button title={tr("Cancel this job")} variant="secondary" onPress={() => setCancelOpen(true)} /> : undefined}>
      <View style={styles.head}>
        <Text style={styles.h1}>#{s.seriesId} · {s.category}</Text>
        <StatusChip status={s.status} />
      </View>
      <ListBox>
        <ListRow first title={tr("Customer")} sub={`${s.customer} · ${s.customerMobile}${s.area ? ` · ${s.area}` : ""}`} />
        <ListRow title={tr("Worker")} sub={s.worker ? `${s.worker} (#${s.workerId}) · ₹${s.pricePerVisit ?? 0} ${tr("per visit")}` : tr("Not chosen yet")} />
        <ListRow title={tr("When")} sub={`${s.repeatKind} · ${tr("{d} of {n} visits done", { d: s.doneVisits, n: s.totalVisits })}${s.nextVisitDate ? ` · ${tr("next")} ${dayText(s.nextVisitDate)} ${slotText(s.slotStart, s.slotEnd)}` : ""}`} />
        <ListRow title={tr("Job details")} sub={`${d.description}${d.budgetAmount ? ` · ${tr("budget")} ₹${d.budgetAmount}` : ""}`} />
        {d.cancelledBy ? <ListRow title={tr("Cancelled by")} sub={`${d.cancelledBy}${d.cancelReason ? ` · ${d.cancelReason}` : ""}`} /> : null}
      </ListBox>

      <SectionTitle title={`${tr("Visits")} (${d.visits.length})`} />
      <ListBox>
        {d.visits.map((v, i) => (
          <ListRow key={v.visitId} first={i === 0} title={`${v.visitNo}. ${dayText(v.date)} · ${slotText(v.slotStart, v.slotEnd)}`}
            sub={`${tr(VISIT[v.status] ?? v.status)}${v.bookingId ? ` · ${tr("booking")} #${v.bookingId}` : ""}`}
            onPress={v.bookingId ? () => navigation.navigate("AdminDispatch", { bookingId: v.bookingId! }) : undefined} />
        ))}
      </ListBox>

      <SectionTitle title={`${tr("Prices")} (${d.quotes.length} / ${s.invited} ${tr("asked")})`} />
      {d.quotes.length ? (
        <ListBox>
          {d.quotes.map((x, i) => (
            <ListRow key={x.workerId} first={i === 0} title={`${x.worker} · ₹${x.pricePerVisit}`}
              sub={`${tr(QUOTE[x.status] ?? x.status)} · ${x.distanceKm} km${x.message ? ` · “${x.message}”` : ""}`}
              onPress={() => navigation.navigate("AdminWorker", { workerId: x.workerId })} />
          ))}
        </ListBox>
      ) : <Text style={styles.small}>{tr("No prices yet.")}</Text>}

      <SectionTitle title={tr("Story")} />
      <ListBox>
        {d.events.map((e, i) => (
          <ListRow key={e.eventId} first={i === 0}
            title={`${e.needsAction && !e.resolvedAt ? "⚠ " : ""}${kindText(e.kind)}${e.visitNo ? ` · ${tr("visit {n}", { n: e.visitNo })}` : ""}`}
            sub={`${when(e.createdAt)} · ${e.actor ?? e.actorRole}${e.detail ? ` · ${e.detail}` : ""}${e.resolvedAt ? ` · ✓ ${e.resolvedBy ?? ""}` : ""}`}
            right={e.needsAction && !e.resolvedAt ? (
              <Button title={tr("Handled")} variant="secondary" style={styles.smallBtn} loading={resolve.isPending && resolve.variables === e.eventId}
                onPress={() => { setResolveId(e.eventId); resolve.mutate(e.eventId); }} />
            ) : undefined} />
        ))}
      </ListBox>
      {resolve.error && resolveId ? <Banner tone="error" text={resolve.error.message} /> : null}

      <Sheet visible={cancelOpen} title={tr("Cancel this job?")} sub={tr("Remaining visits are cancelled. The customer and the worker see your reason.")} onClose={() => setCancelOpen(false)}>
        <TextField label={tr("Reason (needed)")} value={reason} onChangeText={setReason} maxLength={300} tamil />
        <Button title={tr("Cancel this job")} disabled={reason.trim().length < 3} loading={cancel.isPending} onPress={() => cancel.mutate()} />
        {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  tiles: { flexDirection: "row", gap: 8, marginBottom: 12 },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: c.muted, marginTop: 8 },
  smallBtn: { minHeight: 36, paddingHorizontal: 10 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 },
  h1: { flex: 1, fontFamily: fonts.extrabold, fontSize: 20, color: c.text }
}));
