import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";

import { getBookingLog, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminBookingLog, AdminSessionLog, AdminTierLog } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { bookingChip, failedCheckText, fmtTime, ListBox, ListRow, maskMobile, SectionTitle, useNow } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminDispatch">;

/**
 * One booking's dispatch: the three search rings (who was invited, what happened) and, for each worker inside a ring,
 * why they were or were not invited. The customer's exact location is not shown here.
 */
export function AdminDispatchScreen({ route }: Props) {
  const { bookingId } = route.params;
  const styles = useStyles();
  const log = useQuery<AdminBookingLog, ApiError>({
    queryKey: ["admin", "dispatch", "log", bookingId],
    queryFn: () => getBookingLog(bookingId),
    refetchInterval: (q) => (q.state.data?.bookingStatus === "SEARCHING" ? 5_000 : false)
  });
  useServerEvent<{ bookingId?: number }>("DispatchMonitor", (e) => {
    if (e?.bookingId === bookingId) void log.refetch();
  });

  if (log.isPending) return <Loading text={tr("Loading dispatch…")} />;
  if (log.error || !log.data) return <Screen><Banner tone="error" text={log.error?.message ?? tr("Not found.")} /></Screen>;

  const b = log.data;
  const session = b.sessions[b.sessions.length - 1] as AdminSessionLog | undefined;

  return (
    <Screen refreshing={log.isRefetching} onRefresh={() => void log.refetch()}>
      <View style={styles.card}>
        <View style={styles.cardTop}>
          <Text style={styles.cardTitle} accessibilityRole="header">#{b.bookingId} · {b.categoryName}</Text>
          {bookingChip(b.bookingStatus)}
        </View>
        <Text style={styles.muted}>
          {b.customerName || tr("Customer")} · +91 {maskMobile(b.customerMobile)} · {fmtTime(parseServerTime(b.createdAt))}
        </Text>
        <Text style={styles.small}>{tr("The exact service location is shown only to the assigned worker after the customer agrees.")}</Text>
        {session?.assignedWorkerName ? <Text style={styles.assigned}>{tr("Assigned:")}{" "}{session.assignedWorkerName}</Text> : null}
      </View>

      {b.sessions.length > 1 ? <Text style={styles.muted}>{tr("Search attempt")}{" "}{session?.attemptNo} {tr("of")}{" "}{b.sessions.length}</Text> : null}

      <SectionTitle title={tr("Search rings")} />
      <View>
        {[1, 2, 3].map((n) => {
          const t = session?.tiers.find((x) => x.tier === n);
          return <TierStep key={n} n={n} tier={t} current={session?.currentTier === n && session.sessionStatus === "SEARCHING"} last={n === 3} />;
        })}
      </View>

      {session?.tiers.length ? (
        [...session.tiers].reverse().map((t) => (
          <View key={t.tier} style={styles.gap}>
            <SectionTitle title={`Workers in Tier ${t.tier}`} />
            {t.candidates.length === 0 ? (
              <Text style={styles.muted}>{tr("No worker was inside this ring.")}</Text>
            ) : (
              <ListBox>
                {t.candidates.map((w, i) => {
                  const inv = session.invitations.find((x) => x.workerId === w.workerId && x.tier === t.tier);
                  return (
                    <ListRow
                      key={w.workerId}
                      first={i === 0}
                      title={`${w.fullName || tr("Worker")} · ${w.distanceKm.toFixed(1)} km`}
                      sub={w.wasInvited ? null : w.failedChecks.map((f) => failedCheckText(f, w.locationAgeSeconds)).join(" · ")}
                      right={
                        w.wasInvited ? (
                          <Chip text={invitationText(inv?.invitationStatus)} tone={inv?.invitationStatus === "ACCEPTED" ? "success" : "info"} />
                        ) : (
                          <Chip text={tr("Not invited")} tone="warning" />
                        )
                      }
                    />
                  );
                })}
              </ListBox>
            )}
          </View>
        ))
      ) : null}

      {b.statusHistory.length ? (
        <>
          <SectionTitle title={tr("Status history")} />
          <ListBox>
            {b.statusHistory.map((h, i) => (
              <ListRow
                key={h.historyId}
                first={i === 0}
                title={`${h.fromStatus ? `${h.fromStatus} → ` : ""}${h.toStatus}`}
                sub={`${fmtTime(parseServerTime(h.at))} · by ${h.changedByRole.toLowerCase()}${h.reason ? ` · ${h.reason}` : ""}`}
              />
            ))}
          </ListBox>
        </>
      ) : null}
    </Screen>
  );
}

function TierStep({ n, tier, current, last }: { n: number; tier?: AdminTierLog; current: boolean; last: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const now = useNow(1000);
  const ring = n === 1 ? "0–3 km" : n === 2 ? "3–5 km" : "5–10 km";
  const deadline = parseServerTime(tier?.deadlineAt);
  const left = deadline ? Math.max(0, Math.round((deadline.getTime() - now) / 1000)) : null;
  const state = current ? "Running" : tier ? outcomeText(tier.tierOutcome) : "Not started";
  const text = tier
    ? `${tier.invitationCount} invited · ${tier.eligibleWorkerCount} eligible${current && left !== null ? ` · ${left} s left` : ""}`
    : "Starts only if nobody accepts";
  return (
    <View style={styles.step}>
      <View style={styles.rail}>
        <View style={[styles.dot, { backgroundColor: current ? colors.accent : tier ? colors.muted : colors.border }, current && styles.dotNow]} />
        {!last ? <View style={styles.line} /> : null}
      </View>
      <View style={styles.stepBody}>
        <View style={styles.cardTop}>
          <Text style={styles.stepTitle}>{tr("Tier")}{" "}{n} · {ring}</Text>
          <Text style={[styles.stepState, { color: current ? colors.link : tier?.tierOutcome === "ACCEPTED" ? colors.success : colors.muted }]}>{state}</Text>
        </View>
        <Text style={styles.muted}>{text}</Text>
      </View>
    </View>
  );
}

const outcomeText = (o: string | null) =>
  o === "ACCEPTED" ? "Accepted" : o === "TIMED_OUT" ? "No accept" : o === "NO_ELIGIBLE_WORKERS" ? "Nobody eligible" : o === "CANCELLED" ? "Cancelled" : "Ended";

const invitationText = (s?: string) =>
  s === "ACCEPTED" ? "Accepted" : s === "DECLINED" ? "Declined" : s === "EXPIRED" ? "No answer" : s === "LOST" ? "Too late" : s === "CANCELLED" ? "Closed" : "Invited";

const useStyles = makeStyles((c) => ({
  card: { gap: 6, padding: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  muted: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  assigned: { fontFamily: fonts.extrabold, fontSize: 14, color: c.success },
  gap: { gap: 10 },
  step: { flexDirection: "row", gap: 12 },
  rail: { alignItems: "center", width: 14 },
  dot: { width: 14, height: 14, borderRadius: 999, marginTop: 3 },
  dotNow: { borderWidth: 4, borderColor: c.chipBg, width: 18, height: 18, marginTop: 1 },
  line: { flex: 1, width: 2, backgroundColor: c.border, marginVertical: 2 },
  stepBody: { flex: 1, paddingBottom: 14 },
  stepTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  stepState: { fontFamily: fonts.extrabold, fontSize: 12 }
}));
