import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getBookingLog, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminActivityItem, AdminBookingLog } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { bookingChip } from "./adminKit";
import { ActivityDetailPopup, actionLabel, detailsSummary, roleIcon, roleLabel } from "./trackingKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminTrackBooking">;

const dur = (ms: number | null) => {
  if (ms === null || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
const ms = (iso: string | null | undefined) => parseServerTime(iso)?.getTime() ?? null;
const clock = (iso: string) =>
  parseServerTime(iso)?.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) ?? "—";

/** One booking from start to end: every action and system event in order, with who did it. */
export function AdminTrackBookingScreen({ route, navigation }: Props) {
  const { bookingId } = route.params;
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState<AdminActivityItem | null>(null);
  const log = useQuery<AdminBookingLog, ApiError>({
    queryKey: ["admin", "track", "booking", bookingId],
    queryFn: () => getBookingLog(bookingId),
    refetchInterval: (q) => (q.state.data?.bookingStatus === "SEARCHING" || q.state.data?.bookingStatus === "ASSIGNED" ? 10_000 : false)
  });

  if (log.isPending) return <Loading text={tr("Loading…")} />;
  if (log.error || !log.data) {
    return (
      <Screen>
        <Banner tone="error" text={log.error?.status === 404 ? `${tr("No booking")} #${bookingId}` : log.error?.message ?? tr("Could not load.")} />
      </Screen>
    );
  }
  const b = log.data;
  const acts = b.activities ?? [];
  const assigned = [...b.sessions].reverse().find((x) => x.assignedWorkerName || x.assignedWorkerId);
  const workerId = assigned?.assignedWorkerId ?? acts.find((a) => a.workerId)?.workerId ?? null;
  const workerName = assigned?.assignedWorkerName ?? acts.find((a) => a.workerName)?.workerName ?? null;
  const firstAssigned = b.sessions.map((x) => ms(x.assignedAt)).filter((x): x is number => x !== null).sort((x, y) => x - y)[0] ?? null;
  const start = ms(b.createdAt);
  const end = acts.length ? ms(acts[acts.length - 1].occurredAt) : ms(b.closedAt);
  const lastTier = Math.max(0, ...b.sessions.map((x) => x.currentTier));
  const fails = acts.filter((a) => !a.succeeded).length;

  return (
    <Screen refreshing={log.isRefetching} onRefresh={() => void log.refetch()}>
      <View style={styles.head}>
        <View style={styles.headMain}>
          <Text style={styles.headTitle}>#{b.bookingId} · {b.categoryName}</Text>
          <Text style={styles.headSub}>
            👤 {b.customerName ?? tr("Customer")}{b.customerMobile ? ` ${b.customerMobile}` : ""}
            {workerId ? `  ·  🧰 ${workerName ?? tr("Worker")} #${workerId}` : ""}
          </Text>
        </View>
        {bookingChip(b.bookingStatus)}
      </View>
      <View style={styles.sums}>
        <Sum n={dur(start !== null && end !== null ? end - start : null)} label={tr("Total time")} />
        <Sum n={dur(start !== null && firstAssigned !== null ? firstAssigned - start : null)} label={tr("To find a worker")} />
        <Sum n={lastTier ? `Tier ${lastTier}` : "—"} label={`${b.sessions.length} ${tr("search(es)")}`} />
        <Sum n={String(fails)} label={tr("Failures")} color={fails ? colors.danger : undefined} />
      </View>
      {acts.length === 0 ? <Banner tone="info" text={tr("No activity recorded for this booking.")} /> : null}
      <View>
        {acts.map((a, i) => {
          const sys = a.actorRole === "SYSTEM";
          const dot = !a.succeeded ? colors.danger : sys && a.action.startsWith("DISPATCH_") && a.action !== "DISPATCH_WORKER_ASSIGNED" ? colors.accent : sys ? colors.muted : "#2E9E5B";
          const who = sys ? tr("System") : `${a.actorName ?? roleLabel(a.actorRole)}${a.actorRole === "WORKER" && a.workerId ? ` #${a.workerId}` : ""}`;
          const extra = [!a.succeeded ? [a.statusCode, a.resultCode].filter(Boolean).join(" ") : null, detailsSummary(a.details), a.durationMs != null && !sys ? `${a.durationMs} ms` : null].filter(Boolean).join(" · ");
          return (
            <Pressable key={a.activityId} accessibilityRole="button" onPress={() => setOpen(a)} style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
              <Text style={styles.time}>{clock(a.occurredAt)}</Text>
              <View style={styles.rail}>
                <View style={[styles.dot, { backgroundColor: dot }]} />
                {i < acts.length - 1 ? <View style={styles.railLine} /> : null}
              </View>
              <View style={styles.lineMain}>
                <Text style={styles.lineTitle}>{actionLabel(a)}</Text>
                <Text style={styles.lineSub}>{roleIcon(a.actorRole)} {who}{extra ? ` · ${extra}` : ""}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {acts.length >= 300 ? <Banner tone="info" text={tr("Showing the first 300 events. Use the list with this booking # for all.")} /> : null}
      <Button title={`🛰 ${tr("Search rings & who was asked")}`} variant="secondary" onPress={() => navigation.navigate("AdminDispatch", { bookingId })} />
      <Button title={`☰ ${tr("Open in the tracking list")}`} variant="secondary" onPress={() => navigation.navigate("AdminActivity", { bookingId, range: "all" })} />

      {open ? (
        <ActivityDetailPopup
          item={open}
          onClose={() => setOpen(null)}
          onWorker={(id) => { setOpen(null); navigation.navigate("AdminActivity", { workerId: id }); }}
          onMobile={(m) => { setOpen(null); navigation.navigate("AdminActivity", { mobileNumber: m }); }}
        />
      ) : null}
    </Screen>
  );
}

function Sum({ n, label, color }: { n: string; label: string; color?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.sum}>
      <Text style={[styles.sumN, color ? { color } : null]} numberOfLines={1}>{n}</Text>
      <Text style={styles.sumL} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", gap: 10, alignItems: "center", padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  headMain: { flex: 1, minWidth: 0 },
  headTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  headSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  sums: { flexDirection: "row", gap: 6 },
  sum: { flex: 1, paddingVertical: 7, paddingHorizontal: 8, borderRadius: 12, backgroundColor: c.surfaceAlt },
  sumN: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  sumL: { fontFamily: fonts.regular, fontSize: 10.5, color: c.muted },
  line: { flexDirection: "row", gap: 10, minHeight: 46 },
  pressed: { opacity: 0.7 },
  time: { width: 62, textAlign: "right", paddingTop: 2, fontFamily: fonts.bold, fontSize: 11, color: c.muted },
  rail: { width: 14, alignItems: "center" },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 4 },
  railLine: { flex: 1, width: 2, backgroundColor: c.border },
  lineMain: { flex: 1, minWidth: 0, paddingBottom: 8 },
  lineTitle: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  lineSub: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted }
}));
