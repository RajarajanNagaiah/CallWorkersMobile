import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import type { WorkerJob } from "../../api/types";
import { listJobs } from "../../api/worker";
import { IconTile, serviceIcon } from "../../components/brand";
import { StarRow } from "../../components/rating";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { tr } from "../../i18n";

export const JOBS_KEY = ["worker", "jobs"] as const;

/** Module 7: the worker's jobs, newest first, with the customer's rating and comment. */
export function JobHistoryScreen() {
  const styles = useStyles();
  const jobs = useQuery<WorkerJob[], ApiError>({ queryKey: JOBS_KEY, queryFn: () => listJobs(50) });

  if (jobs.isPending) return <Loading text={tr("Loading your jobs…")} />;
  const list = jobs.data ?? [];
  const rated = list.filter((j) => j.rating);
  const average = rated.length ? rated.reduce((a, j) => a + j.rating!.stars, 0) / rated.length : null;
  const completed = list.filter((j) => j.jobStatus === "COMPLETED").length;

  return (
    <Screen refreshing={jobs.isRefetching} onRefresh={() => void jobs.refetch()}>
      {jobs.error ? <Banner tone="error" text={jobs.error.message} /> : null}

      <View style={styles.stats}>
        <Stat value={String(completed)} label={tr("completed")} />
        <Stat value={average !== null ? average.toFixed(1) : "—"} label={tr("avg. rating")} />
        <Stat value={String(rated.length)} label={tr("ratings")} />
      </View>
      <Text style={styles.note}>{tr("Based on your latest")}{" "}{list.length} {tr("jobs.")}</Text>

      {list.length === 0 && !jobs.error ? (
        <View style={styles.empty}>
          <IconTile name="clock" size={64} iconSize={30} />
          <Text style={styles.emptyTitle}>{tr("No jobs yet")}</Text>
          <Text style={styles.emptyText}>{tr("Go online to get job offers near you.")}</Text>
        </View>
      ) : null}

      {list.map((j) => {
        const st = jobStatus(j.jobStatus);
        return (
          <View key={j.requestId} style={styles.row}>
            <IconTile name={serviceIcon(j.categoryName)} size={46} />
            <View style={styles.main}>
              <View style={styles.topLine}>
                <Text style={styles.name} numberOfLines={1}>{j.categoryName}</Text>
                <Text style={[styles.chip, st.done ? styles.chipDone : styles.chipOther]}>{st.label}</Text>
              </View>
              <Text style={styles.meta}>{fmt(j.completedAt ?? j.acceptedAt)}</Text>
              {j.rating ? (
                <>
                  <StarRow value={j.rating.stars} size={15} />
                  {j.rating.comment ? <Text style={styles.comment} numberOfLines={3}>“{j.rating.comment}”</Text> : null}
                </>
              ) : st.done ? (
                <Text style={styles.meta}>{tr("Not rated yet")}</Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function jobStatus(s: string) {
  switch (s) {
    case "COMPLETED": return { label: "Completed", done: true };
    case "CANCELLED": return { label: "Cancelled", done: false };
    case "EXPIRED": return { label: "Expired", done: false };
    case "ACCEPTED": case "ON_THE_WAY": case "ARRIVED": case "IN_PROGRESS": return { label: "Current", done: false };
    default: return { label: s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " "), done: false };
  }
}

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
};

const useStyles = makeStyles((c) => ({
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  statValue: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.5, color: c.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: 8, marginBottom: 14 },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 10
  },
  main: { flex: 1, minWidth: 0, gap: 4 },
  topLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  chip: { fontFamily: fonts.extrabold, fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  chipDone: { backgroundColor: c.successBg, color: c.success },
  chipOther: { backgroundColor: c.surfaceAlt, color: c.muted },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  comment: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  empty: { alignItems: "center", gap: 10, paddingVertical: 48 },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: c.muted, textAlign: "center" }
}));
