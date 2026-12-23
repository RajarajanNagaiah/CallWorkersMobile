import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alert, Linking, StyleSheet, Text, View } from "react-native";

import { cancelBooking, getBooking, isFinalStatus } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, BookingStatusEvent, DispatchProgressEvent, WorkerAssignedEvent } from "../../api/types";
import { Banner, Button, Card, Loading, Subtitle, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { CustomerStackParamList } from "../../navigation/types";
import { useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { colors, radius, spacing } from "../../theme";
import { LocationConsentCard } from "./LocationConsentCard";
import { TrackingCard } from "./TrackingCard";

type Props = NativeStackScreenProps<CustomerStackParamList, "BookingProgress">;

/**
 * Dispatch progress for one booking. The REST API is the truth; SignalR messages only trigger a re-read.
 * Polling continues slowly as a safety net (5 s while searching even when SignalR is connected is cheap and
 * keeps the countdown honest if a message is lost).
 */
export function BookingProgressScreen({ route, navigation }: Props) {
  const { bookingId } = route.params;
  const queryClient = useQueryClient();
  const key = ["booking", bookingId] as const;

  const booking = useQuery<Booking, ApiError>({
    queryKey: key,
    queryFn: () => getBooking(bookingId),
    staleTime: 0,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (!status) return 5_000;
      if (status === "SEARCHING") return 5_000;
      return isFinalStatus(status) ? false : 15_000;
    }
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
  };

  const live = useRealtimeConnection(refresh);
  const [pulling, setPulling] = useState(false);
  const mine = (e: { bookingId: number }) => e.bookingId === bookingId;
  useServerEvent<DispatchProgressEvent>("DispatchProgress", (e) => mine(e) && refresh());
  useServerEvent<WorkerAssignedEvent>("WorkerAssigned", (e) => mine(e) && refresh());
  useServerEvent<BookingStatusEvent>("BookingStatusChanged", (e) => mine(e) && refresh());

  const cancel = useMutation<Booking, ApiError, void>({
    mutationFn: () => cancelBooking(bookingId, "Cancelled by customer in the app"),
    onSuccess: (b) => {
      queryClient.setQueryData(key, b);
      void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
    },
    // 409 BOOKING_ALREADY_ASSIGNED: a worker accepted at the same moment → show the assignment.
    onError: () => refresh()
  });

  if (booking.isPending) return <Loading text="Loading your booking…" />;
  if (booking.error && !booking.data) {
    return (
      <Screen>
        <Banner tone="error" text={booking.error.message} />
        <Button title="Try again" onPress={() => booking.refetch()} />
      </Screen>
    );
  }

  const b = booking.data;
  const canCancel = b.allowedActions.includes("CANCEL");

  const confirmCancel = () =>
    Alert.alert(
      "Cancel this booking?",
      b.status === "SEARCHING" ? "The search for a worker will stop." : "The assigned worker will be released.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel booking", style: "destructive", onPress: () => cancel.mutate() }
      ]
    );

  return (
    <Screen
      refreshing={pulling}
      onRefresh={() => {
        setPulling(true);
        void booking.refetch().finally(() => setPulling(false));
      }}
    >
      <Text style={styles.ref}>Booking #{b.bookingId} · {b.categoryName}</Text>

      {b.status === "SEARCHING" ? <Searching booking={b} updatedAt={booking.dataUpdatedAt} /> : null}
      {b.status === "ASSIGNED" ? <Assigned booking={b} /> : null}
      {b.status === "NO_WORKER_AVAILABLE" ? (
        <Card>
          <Title>No worker available</Title>
          <Subtitle>
            No available worker within {maxKm(b)} km accepted in time. Please try again in a few minutes.
          </Subtitle>
          <Button title="Try again" onPress={() => navigation.navigate("SelectCategory")} />
        </Card>
      ) : null}
      {b.status === "CANCELLED" ? (
        <Card>
          <Title>Booking cancelled</Title>
          <Subtitle>{lastReason(b) ?? "This booking was cancelled."}</Subtitle>
        </Card>
      ) : null}
      {b.status === "COMPLETED" ? (
        <Card>
          <Title>Service completed</Title>
          <Subtitle>
            {b.worker?.fullName ? `${b.worker.fullName} has completed the work. ` : ""}Thank you for using MaasilV.
          </Subtitle>
        </Card>
      ) : null}

      {booking.error ? <Banner tone="warning" text={`Could not refresh: ${booking.error.message}`} /> : null}
      {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}

      {canCancel ? (
        <Button title="Cancel booking" variant="danger" onPress={confirmCancel} loading={cancel.isPending} style={styles.gap} />
      ) : null}
      {isFinalStatus(b.status) ? (
        <Button title="Back to home" variant="secondary" onPress={() => navigation.popToTop()} style={styles.gap} />
      ) : null}

      <Timeline booking={b} />
      <Text style={styles.live}>{liveText(live)}</Text>
    </Screen>
  );
}

function Searching({ booking, updatedAt }: { booking: Booking; updatedAt: number }) {
  const d = booking.dispatch;
  // Countdown from the server's "seconds left" (not the phone clock, which may be wrong).
  const deadline = d?.secondsLeftInTier != null ? updatedAt + d.secondsLeftInTier * 1000 : null;
  const seconds = useSecondsLeft(deadline);

  return (
    <Card>
      <Title>Finding a worker…</Title>
      {!d || d.currentTier === 0 ? (
        <Subtitle>Starting the search near your location.</Subtitle>
      ) : (
        <>
          <Subtitle>
            Asking available workers {fmtKm(d.searchFromKm)}–{fmtKm(d.searchToKm)} km away (step {d.currentTier} of{" "}
            {d.totalTiers}).
          </Subtitle>
          {seconds !== null ? <Text style={styles.countdown}>{seconds}s</Text> : null}
        </>
      )}
      {d ? (
        <View style={styles.tiers}>
          {Array.from({ length: d.totalTiers || 3 }, (_, i) => {
            const t = d.tiers.find((x) => x.tier === i + 1);
            const active = d.currentTier === i + 1 && !t?.outcome;
            return (
              <View key={i} style={[styles.tier, active && styles.tierActive, !!t?.outcome && styles.tierDone]}>
                <Text style={[styles.tierText, active && styles.tierTextActive]}>
                  {t ? `${fmtKm(t.fromKm)}–${fmtKm(t.toKm)} km` : `Step ${i + 1}`}
                </Text>
                <Text style={styles.tierSub}>{t ? tierOutcome(t.outcome, t.workersInvited) : "waiting"}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
}

function Assigned({ booking }: { booking: Booking }) {
  const w = booking.worker;
  // The exact point shared by GPS / map (kept for this screen; null = the search point was shared).
  const [sharedPoint, setSharedPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [changing, setChanging] = useState(false);
  const awaitingConsent = booking.lifecycleStatus === "AWAITING_CUSTOMER_LOCATION_CONSENT";
  const canCorrect = !awaitingConsent && booking.allowedActions.includes("SHARE_LOCATION");

  return (
    <>
      <Card>
        <Title>Worker assigned</Title>
        {w ? (
          <>
            <Text style={styles.workerName}>{w.fullName}</Text>
            <Text style={styles.meta}>
              {w.averageRating != null && w.totalRatings > 0 ? `★ ${w.averageRating.toFixed(1)} (${w.totalRatings})` : "New worker"}
            </Text>
          </>
        ) : null}
        {awaitingConsent && w?.mobileNumber ? (
          <Button
            title={`Call ${w.mobileNumber}`}
            variant="secondary"
            onPress={() => void Linking.openURL(`tel:${w.mobileNumber}`)}
            style={styles.gap}
          />
        ) : null}
      </Card>

      {awaitingConsent ? (
        <LocationConsentCard booking={booking} onShared={setSharedPoint} />
      ) : (
        <TrackingCard booking={booking} sharedPoint={sharedPoint} />
      )}

      {canCorrect && !changing ? (
        <Button title="Change the work location" variant="link" onPress={() => setChanging(true)} style={styles.gap} />
      ) : null}
      {canCorrect && changing ? (
        <LocationConsentCard
          booking={booking}
          correction
          onShared={(p) => {
            setSharedPoint(p);
            setChanging(false);
          }}
        />
      ) : null}
    </>
  );
}

function Timeline({ booking }: { booking: Booking }) {
  if (!booking.timeline?.length) return null;
  return (
    <Card>
      <Text style={styles.sectionTitle}>Timeline</Text>
      {booking.timeline.map((t, i) => (
        <View key={`${t.at}-${i}`} style={styles.timelineRow}>
          <Text style={styles.timelineTime}>{new Date(t.at).toLocaleTimeString()}</Text>
          <Text style={styles.timelineText}>
            {humanize(t.lifecycleStatus)}
            {t.reason ? ` – ${t.reason}` : ""}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function useSecondsLeft(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

const fmtKm = (km: number | null) => (km == null ? "?" : Number.isInteger(km) ? `${km}` : km.toFixed(1));
const maxKm = (b: Booking) => fmtKm(b.dispatch?.tiers.at(-1)?.toKm ?? 10);
const lastReason = (b: Booking) => [...(b.timeline ?? [])].reverse().find((t) => t.reason)?.reason ?? null;
const humanize = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function tierOutcome(outcome: string | null, invited: number) {
  switch (outcome) {
    case null:
      return invited > 0 ? `asked ${invited}` : "searching";
    case "ACCEPTED":
      return "accepted";
    case "TIMED_OUT":
      return `no answer (${invited})`;
    case "NO_ELIGIBLE_WORKERS":
      return "none nearby";
    default:
      return humanize(outcome);
  }
}

function liveText(state: string) {
  switch (state) {
    case "connected":
      return "● Live updates on";
    case "connecting":
    case "reconnecting":
      return "○ Connecting to live updates…";
    default:
      return "○ Live updates off – refreshing every few seconds";
  }
}

const styles = StyleSheet.create({
  ref: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  countdown: { fontSize: 32, fontWeight: "700", color: colors.primary, marginBottom: spacing.sm },
  tiers: { flexDirection: "row", gap: spacing.sm },
  tier: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm,
    alignItems: "center"
  },
  tierActive: { borderColor: colors.primary, backgroundColor: colors.infoBg },
  tierDone: { opacity: 0.6 },
  tierText: { fontSize: 13, fontWeight: "600", color: colors.text },
  tierTextActive: { color: colors.primaryDark },
  tierSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  workerName: { fontSize: 20, fontWeight: "700", color: colors.text },
  meta: { fontSize: 14, color: colors.muted, marginBottom: spacing.md },
  gap: { marginBottom: spacing.md },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: colors.text, marginBottom: spacing.sm },
  timelineRow: { flexDirection: "row", marginBottom: spacing.xs },
  timelineTime: { width: 90, fontSize: 13, color: colors.muted },
  timelineText: { flex: 1, fontSize: 13, color: colors.text },
  live: { fontSize: 12, color: colors.muted, textAlign: "center", marginTop: spacing.sm }
});
