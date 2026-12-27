import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { Pressable, Text, View } from "react-native";

import { getDashboard, listDispatchBookings, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminBookingLogItem, AdminDashboard, Paged } from "../../api/types";
import { Icon } from "../../components/brand";
import { HomeLayout } from "../../components/HomeLayout";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { AdminTabBar, LinkText, SectionTitle, StatTile, rupees, useNow } from "./adminKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminDash">;

const DASH_KEY = ["admin", "dashboard"] as const;
const LIVE_KEY = ["admin", "dispatch", "live"] as const;

/** Admin home: today's numbers and the bookings being dispatched right now (live via SignalR "DispatchMonitor"). */
export function AdminDashScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const now = useNow(30_000);

  const dash = useQuery<AdminDashboard, ApiError>({ queryKey: DASH_KEY, queryFn: getDashboard, refetchInterval: 60_000 });
  const live = useQuery<Paged<AdminBookingLogItem>, ApiError>({
    queryKey: LIVE_KEY,
    queryFn: () => listDispatchBookings({ status: "SEARCHING", pageSize: 10 }),
    refetchInterval: 15_000
  });

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: DASH_KEY });
    void queryClient.invalidateQueries({ queryKey: LIVE_KEY });
  }, [queryClient]);
  const connection = useRealtimeConnection(refresh);
  useServerEvent("DispatchMonitor", refresh);
  useServerEvent("SafetyAlert", refresh);

  if (dash.isPending) return <Loading text="Loading dashboard…" />;
  const d = dash.data;
  const today = d?.bookingsToday;
  const dateText = new Date(now).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

  return (
    <HomeLayout
      title="Dashboard"
      subtitle={`${dateText} · ${connection === "connected" ? "Live" : "Connecting…"}`}
      avatarIcon={<Icon name="shield" size={22} color={colors.onInverse} />}
      refreshing={dash.isRefetching}
      onRefresh={refresh}
      tabs={<AdminTabBar active="AdminDash" />}
    >
      {dash.error ? <Banner tone="error" text={dash.error.message} /> : null}

      {d && d.openSafetyIncidents > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${d.openSafetyIncidents} open SOS alerts. Open them.`}
          onPress={() => navigation.navigate("AdminSafety")}
          style={({ pressed }) => [styles.sos, pressed && styles.pressed]}
        >
          <Text style={styles.sosBadge}>SOS</Text>
          <Text style={styles.sosText}>{d.openSafetyIncidents} open SOS alert{d.openSafetyIncidents === 1 ? "" : "s"} – tap to handle</Text>
          <Icon name="chevronRight" size={20} color="#FFFFFF" />
        </Pressable>
      ) : null}

      {d ? (
        <>
          <View style={styles.grid}>
            <StatTile value={String(d.onlineWorkers)} label="Online" sub="workers" tone="success" />
            <StatTile value={String(d.busyWorkers)} label="On a job" sub="workers" tone="warning" />
            <StatTile value={String(d.searchingBookings)} label="Searching" sub="right now" tone="link" />
          </View>
          <View style={styles.grid}>
            <StatTile value={String(today?.total ?? 0)} label="Bookings" sub={`${today?.completed ?? 0} done today`} />
            <StatTile value={String(d.pendingApprovals)} label="Approvals" sub="waiting" onPress={() => navigation.replace("AdminHome")} />
            <StatTile value={rupees(d.monthRevenue)} label="Revenue" sub="this month" onPress={() => navigation.replace("AdminMoney")} />
          </View>
        </>
      ) : null}

      <SectionTitle
        title="Live dispatches"
        right={
          <View style={styles.liveRow}>
            <View style={[styles.liveDot, { backgroundColor: connection === "connected" ? colors.success : colors.muted }]} />
            <Text style={[styles.liveText, { color: connection === "connected" ? colors.success : colors.muted }]}>
              {connection === "connected" ? "Live" : "Offline"}
            </Text>
          </View>
        }
      />
      {live.error ? <Banner tone="warning" text={live.error.message} /> : null}
      {live.data && live.data.items.length === 0 ? (
        <Text style={styles.empty}>No booking is searching for a worker right now.</Text>
      ) : null}
      {live.data?.items.map((b) => {
        const started = parseServerTime(b.createdAt);
        const mins = started ? Math.max(0, Math.round((now - started.getTime()) / 60000)) : null;
        return (
          <Pressable
            key={b.bookingId}
            accessibilityRole="button"
            accessibilityLabel={`Booking ${b.bookingId}, ${b.categoryName}, tier ${b.lastTier}`}
            onPress={() => navigation.navigate("AdminDispatch", { bookingId: b.bookingId })}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
          >
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle} numberOfLines={1}>#{b.bookingId} · {b.categoryName}</Text>
              <Chip text={b.lastTier > 0 ? `Tier ${b.lastTier} · ${tierRing(b.lastTier)}` : "Starting"} tone="info" />
            </View>
            <Text style={styles.cardText}>
              {b.invitationsSent} invited · attempt {b.attempts}{mins !== null ? ` · ${mins} min ago` : ""}
            </Text>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(100, Math.max(8, (b.lastTier / 3) * 100))}%` }]} />
            </View>
          </Pressable>
        );
      })}

      {today && today.noWorkerAvailable > 0 ? (
        <View style={styles.alert}>
          <Icon name="alert" size={20} color={colors.warning} />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>{today.noWorkerAvailable} booking{today.noWorkerAvailable === 1 ? "" : "s"} found no worker today.</Text>
            {" "}Check where workers are missing in All bookings.
          </Text>
        </View>
      ) : null}

      {d && d.lowRatingsLast7Days > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate("AdminRatings")} style={styles.alert}>
          <Icon name="star" size={20} color={colors.warning} />
          <Text style={styles.alertText}>
            <Text style={styles.alertBold}>{d.lowRatingsLast7Days} low rating{d.lowRatingsLast7Days === 1 ? "" : "s"} (1–2 ★)</Text> in the last 7 days.
          </Text>
        </Pressable>
      ) : null}

      <SectionTitle title="Today" right={<LinkText text="All bookings" onPress={() => navigation.navigate("AdminBookings")} />} />
      {today ? (
        <View style={styles.chips}>
          <Chip text={`${today.completed} completed`} tone="success" />
          <Chip text={`${today.inProgress} in progress`} tone="info" />
          <Chip text={`${today.cancelled} cancelled`} tone="muted" />
          <Chip text={`${today.noWorkerAvailable} no worker`} tone="warning" />
        </View>
      ) : null}
      {d?.monthAverageRating != null ? (
        <Text style={styles.empty}>Average rating this month: ★ {d.monthAverageRating.toFixed(1)} ({d.monthRatings})</Text>
      ) : null}
    </HomeLayout>
  );
}

const tierRing = (t: number) => (t === 1 ? "0–3 km" : t === 2 ? "3–5 km" : "5–10 km");

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", gap: 8 },
  sos: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, backgroundColor: "#D62828" },
  sosBadge: { fontFamily: fonts.extrabold, fontSize: 15, color: "#FFFFFF" },
  sosText: { flex: 1, fontFamily: fonts.extrabold, fontSize: 14, color: "#FFFFFF" },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 999 },
  liveText: { fontFamily: fonts.extrabold, fontSize: 12 },
  empty: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  card: { gap: 8, padding: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  pressed: { opacity: 0.8 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  cardText: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  track: { height: 6, borderRadius: 999, backgroundColor: c.surfaceAlt, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: c.accent },
  alert: { flexDirection: "row", gap: 10, alignItems: "flex-start", padding: 14, borderRadius: 18, backgroundColor: c.warningBg },
  alertText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.text },
  alertBold: { fontFamily: fonts.extrabold },
  chips: { flexDirection: "row", flexWrap: "wrap", rowGap: 6 }
}));
