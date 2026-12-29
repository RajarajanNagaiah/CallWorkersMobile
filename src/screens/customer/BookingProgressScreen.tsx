import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Alert, Animated, Easing, Linking, Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { cancelBooking, getBooking, isFinalStatus } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, BookingStatusEvent, DispatchProgressEvent, SearchSupply, WorkerAssignedEvent } from "../../api/types";
import { Icon, type IconName } from "../../components/brand";
import { Banner, Button, Loading } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { CustomerStackParamList } from "../../navigation/types";
import { pollEvery, useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Avatar, Panel, ServiceChip } from "./customerUi";
import { LocationConsentCard } from "./LocationConsentCard";
import { PaymentCard } from "./PaymentCard";
import { RatingCard } from "./RatingCard";
import { PriceChangeCard } from "./PriceChangeCard";
import { QuotesPanel } from "./QuotesPanel";
import { FixedPriceSearching, MaterialBillsCard, ScopeReportCard } from "./PriceLockCards";
import { money, PriceBreakdown } from "../../components/PriceLock";
import { RetryCard } from "./RetryCard";
import { SOS_AFTER_CLOSE_MS, SosButton } from "../../components/Sos";
import { TrackingCard } from "./TrackingCard";

type Props = NativeStackScreenProps<CustomerStackParamList, "BookingProgress">;

/**
 * Dispatch progress for one booking. The REST API is the truth; SignalR messages only trigger a re-read.
 * Polling continues slowly as a safety net (5 s while searching even when SignalR is connected is cheap and
 * keeps the countdown honest if a message is lost).
 */
export function BookingProgressScreen({ route, navigation }: Props) {
  const styles = useStyles();
  const { bookingId } = route.params;
  const queryClient = useQueryClient();
  const key = ["booking", bookingId] as const;
  const [openedAt] = useState(() => Date.now());

  const booking = useQuery<Booking, ApiError>({
    queryKey: key,
    queryFn: () => getBooking(bookingId),
    staleTime: 0,
    // Every change is also pushed by SignalR: fast polling only while that connection is down.
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (!status || status === "SEARCHING") return pollEvery(5_000, 15_000)();
      return isFinalStatus(status) ? false : pollEvery(15_000, 30_000)();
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
  const lateCancel = (b.lifecycleStatus === "WORKER_ON_THE_WAY" || b.lifecycleStatus === "WORKER_ARRIVED")
    && (b.price?.travelCharge ?? 0) > 0;

  const confirmCancel = () =>
    Alert.alert(
      "Cancel this booking?",
      b.status === "SEARCHING"
        ? "The search for a worker will stop."
        : lateCancel
          ? `The worker is already on the way. The travel charge ${money(b.price!.travelCharge!)} is to be paid.`
          : "The assigned worker will be released.",
      [
        { text: "Keep it", style: "cancel" },
        { text: "Cancel booking", style: "destructive", onPress: () => cancel.mutate() }
      ]
    );

  // SOS: while a worker is assigned and for 2 hours after the booking closes (same rule as the server).
  const closedAtMs = b.closedAt ? new Date(b.closedAt).getTime() : null;
  const sosOpen = b.status === "ASSIGNED"
    || (!!b.worker && closedAtMs !== null && openedAt - closedAtMs < SOS_AFTER_CLOSE_MS);

  return (
    <Screen
      refreshing={pulling}
      onRefresh={() => {
        setPulling(true);
        void booking.refetch().finally(() => setPulling(false));
      }}
    >
      <View style={styles.refRow}>
        <ServiceChip name={b.categoryName} />
        <Text style={styles.ref}>Booking #{b.bookingId}</Text>
        {sosOpen ? (
          <View style={styles.sos}>
            <SosButton context={{ bookingId: b.bookingId, categoryName: b.categoryName, otherName: b.worker?.fullName, role: "CUSTOMER" }} />
          </View>
        ) : null}
      </View>

      {b.status === "SEARCHING" ? <Searching booking={b} updatedAt={booking.dataUpdatedAt} /> : null}
      {b.status === "SEARCHING" && b.price ? (b.price.pricingMode === 3 ? <FixedPriceSearching booking={b} /> : <QuotesPanel booking={b} />) : null}
      {b.status === "ASSIGNED" && b.price?.pendingChange ? <PriceChangeCard booking={b} /> : null}
      {b.status === "ASSIGNED" ? <ScopeReportCard booking={b} /> : null}
      {b.status === "ASSIGNED" ? <MaterialBillsCard booking={b} /> : null}
      {b.status === "ASSIGNED" ? <Assigned booking={b} /> : null}
      {b.status === "NO_WORKER_AVAILABLE" ? (
        <StatusPanel icon="clock" tone="warning" title={noWorkerText(b).title} text={`${searchedFor(b)}${noWorkerText(b).text}`}>
          <RetryCard booking={b} />
          <Button title="Start a new request" variant="link" onPress={() => navigation.navigate("SelectCategory")} />
        </StatusPanel>
      ) : null}
      {b.status === "CANCELLED" ? (
        <StatusPanel icon="close" tone="muted" title="Booking cancelled" text={lastReason(b) ?? "This booking was cancelled."}>
          {!b.worker ? <RetryCard booking={b} /> : null}
          {b.price?.cancellationCharge && !b.payments?.length ? (
            <Banner tone="warning" text={`You cancelled after the worker set off. Travel charge to pay: ${money(b.price.cancellationCharge)}.`} />
          ) : null}
        </StatusPanel>
      ) : null}
      {b.status === "COMPLETED" ? (
        <StatusPanel icon="check" tone="success" title={b.price?.visitOnly ? "Visit completed" : "Service completed"}
          text={b.price?.visitOnly
            ? `The work was not done. Pay only the ${b.price.travelCharge != null ? "travel" : "visit"} charge ${money(b.price.finalAmount ?? b.price.travelCharge ?? b.price.visitCharge ?? 0)} to the worker.`
            : `${b.worker?.fullName ? `${b.worker.fullName} has completed the work. ` : ""}${(b.price?.totalToPay ?? b.price?.finalAmount) != null ? `Amount to pay the worker: ${money((b.price?.totalToPay ?? b.price?.finalAmount)!)}. ` : ""}Thank you for using MaasilV.`}>
          {b.price && b.price.labourAmount != null ? <PriceBreakdown price={b.price} title="Bill" /> : null}
        </StatusPanel>
      ) : null}
      {(b.status === "COMPLETED" || b.status === "CANCELLED") && b.payments?.length
        ? b.payments.map((p) => <PaymentCard key={p.paymentId} payment={p} />) : null}
      {b.status === "COMPLETED" ? <RatingCard booking={b} /> : null}

      {booking.error ? <Banner tone="warning" text={`Could not refresh: ${booking.error.message}`} /> : null}
      {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}

      {canCancel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: cancel.isPending }}
          disabled={cancel.isPending}
          onPress={confirmCancel}
          style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
        >
          <Text style={styles.cancelText}>{cancel.isPending ? "Cancelling…" : "Cancel booking"}</Text>
        </Pressable>
      ) : null}
      {isFinalStatus(b.status) ? (
        <Button title="Back to home" variant="secondary" onPress={() => navigation.popToTop()} style={styles.gap} />
      ) : null}

      <Timeline booking={b} />
      <Text style={styles.live}>{liveText(live)}</Text>
    </Screen>
  );
}

/** Result card for the final states (no worker, cancelled, completed). */
function StatusPanel({ icon, tone, title, text, children }: {
  icon: IconName; tone: "success" | "warning" | "muted"; title: string; text: string; children?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const bg = tone === "success" ? colors.successBg : tone === "warning" ? colors.warningBg : colors.surfaceAlt;
  const fg = tone === "success" ? colors.success : tone === "warning" ? colors.warning : colors.muted;
  return (
    <Panel>
      <View style={styles.statusHead}>
        <View style={[styles.statusIcon, { backgroundColor: bg }]}>
          <Icon name={icon} size={22} color={fg} strokeWidth={2.4} />
        </View>
        <Text style={styles.statusTitle} accessibilityRole="header">{title}</Text>
      </View>
      <Text style={styles.statusText}>{text}</Text>
      {children}
    </Panel>
  );
}

function Searching({ booking, updatedAt }: { booking: Booking; updatedAt: number }) {
  const styles = useStyles();
  const d = booking.dispatch;
  // Countdown from the server's "seconds left" (not the phone clock, which may be wrong).
  const deadline = d?.secondsLeftInTier != null ? updatedAt + d.secondsLeftInTier * 1000 : null;
  const seconds = useSecondsLeft(deadline);
  const searched = useSecondsSince(d?.secondsSearched != null ? updatedAt - d.secondsSearched * 1000 : null);
  const total = d?.totalTiers || 3;
  const starting = !d || d.currentTier === 0;
  const service = booking.categoryName.toLowerCase();
  // Nobody free yet: the server keeps looking (minimum search time) – say why, so it never looks like no search.
  const waiting = starting && searched !== null && searched >= 3 ? waitingText(d?.supply, service) : null;

  return (
    <View style={styles.searching}>
      <PulseCountdown seconds={starting ? null : seconds} />
      <View style={styles.searchText}>
        <Text style={styles.searchTitle} accessibilityRole="header" accessibilityLiveRegion="polite">
          {waiting ? waiting.title : starting ? "Starting the search…" : `Asking ${service} workers ${fmtKm(d.searchFromKm)}–${fmtKm(d.searchToKm)} km away`}
        </Text>
        <Text style={styles.searchSub}>
          {waiting ? waiting.sub : starting ? "Looking near your location." : booking.price
            ? `Step ${d.currentTier} of ${total} · workers send their price, you choose`
            : `Step ${d.currentTier} of ${total} · the first worker to accept gets your job`}
        </Text>
        {searched !== null && (!starting || waiting) ? (
          <Text style={styles.searchSub} accessibilityLabel={`Searching for ${searched} seconds. Workers coming online now can still get your job.`}>
            Searching for {clock(searched)} · workers coming online now can still get your job
          </Text>
        ) : null}
      </View>
      <View style={styles.tiers} accessibilityRole="list">
        {Array.from({ length: total }, (_, i) => {
          const t = d?.tiers.find((x) => x.tier === i + 1);
          const active = d?.currentTier === i + 1 && !t?.outcome;
          const done = !!t?.outcome;
          return (
            <View key={i} style={[styles.tier, active && styles.tierActive]} accessible
              accessibilityLabel={`${t ? `${fmtKm(t.fromKm)} to ${fmtKm(t.toKm)} kilometres` : `Step ${i + 1}`}: ${t ? tierOutcome(t.outcome, t.workersInvited) : "next"}`}>
              <View style={[styles.tierNum, active && styles.tierNumActive]}>
                <Text style={[styles.tierNumText, active && styles.tierNumTextActive]}>{i + 1}</Text>
              </View>
              <Text style={[styles.tierKm, done && styles.tierKmDone]}>{t ? `${fmtKm(t.fromKm)}–${fmtKm(t.toKm)} km` : `Step ${i + 1}`}</Text>
              <Text style={[styles.tierNote, active && styles.tierNoteActive]} numberOfLines={1}>
                {t ? tierOutcome(t.outcome, t.workersInvited) : "next, if needed"}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Rings around the countdown; the outer ring pulses unless the phone asks for less motion. */
function PulseCountdown({ seconds }: { seconds: number | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.25] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] });

  return (
    <View style={styles.pulseBox} accessible accessibilityRole="timer"
      accessibilityLabel={seconds !== null ? `${seconds} seconds left in this step` : "Starting the search"}>
      <Animated.View style={[styles.pulseRing, { opacity, transform: [{ scale }] }]} />
      <Svg width={280} height={280} style={styles.pulseSvg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Circle cx={140} cy={140} r={134} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
        <Circle cx={140} cy={140} r={94} fill={colors.ringFill} stroke={colors.accent} strokeWidth={2} />
        <Circle cx={140} cy={140} r={56} fill={colors.surfaceAlt} stroke={colors.ring} strokeWidth={1.5} />
        <Circle cx={74} cy={88} r={7} fill={colors.accent} />
        <Circle cx={222} cy={160} r={7} fill={colors.accent} />
        <Circle cx={170} cy={54} r={7} fill={colors.accent} />
        <Circle cx={108} cy={112} r={6} fill={colors.dot} />
        <Circle cx={262} cy={92} r={5} fill={colors.dot} />
        <Circle cx={26} cy={152} r={5} fill={colors.dot} />
      </Svg>
      <View style={styles.pulseCenter}>
        <Text style={styles.pulseSeconds}>{seconds !== null ? `${seconds}s` : "…"}</Text>
        <Text style={styles.pulseLabel}>{seconds !== null ? "this step" : "starting"}</Text>
      </View>
    </View>
  );
}

function Assigned({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const w = booking.worker;
  // The exact point shared by GPS / map (kept for this screen; null = the search point was shared).
  const [sharedPoint, setSharedPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [changing, setChanging] = useState(false);
  const awaitingConsent = booking.lifecycleStatus === "AWAITING_CUSTOMER_LOCATION_CONSENT";
  const canCorrect = !awaitingConsent && booking.allowedActions.includes("SHARE_LOCATION");
  const firstName = w?.fullName.split(/\s+/)[0] ?? "The worker";

  return (
    <>
      <View style={styles.assignedBanner} accessibilityRole="alert">
        <View style={styles.assignedTick}>
          <Icon name="check" size={20} color={colors.background} strokeWidth={2.6} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.assignedTitle}>Worker assigned</Text>
          <Text style={styles.assignedSub}>{firstName} accepted your {booking.categoryName} job</Text>
          {booking.price && (booking.price.agreedAmount != null || booking.price.visitCharge != null) ? (
            <Text style={styles.assignedSub}>
              {booking.price.agreedAmount != null
                ? `${booking.price.priceLocked ? "Locked price" : "Agreed price"} ${money(booking.price.agreedAmount)}`
                : "Price at the place"}
              {booking.price.agreedAmount == null && booking.price.visitCharge != null
                ? ` · ${booking.price.travelCharge != null ? "travel" : "visit"} ${money(booking.price.visitCharge)}` : ""}
            </Text>
          ) : null}
        </View>
      </View>
      {booking.price && booking.price.labourAmount != null ? <PriceBreakdown price={booking.price} /> : null}

      {w ? (
        <Panel>
          <View style={styles.workerRow}>
            <Avatar name={w.fullName} />
            <View style={styles.flex}>
              <Text style={styles.workerName}>{w.fullName}</Text>
              <Text style={styles.meta}>
                {w.averageRating != null && w.totalRatings > 0
                  ? `★ ${w.averageRating.toFixed(1)} · ${w.totalRatings} ratings`
                  : "New worker"}
              </Text>
            </View>
          </View>
          {w.mobileNumber ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Call ${w.fullName}, ${w.mobileNumber}`}
              onPress={() => void Linking.openURL(`tel:${w.mobileNumber}`)}
              style={({ pressed }) => [styles.callBtn, pressed && styles.pressed]}
            >
              <Icon name="phone" size={18} color={colors.text} />
              <Text style={styles.callText}>Call {firstName}</Text>
            </Pressable>
          ) : null}
        </Panel>
      ) : null}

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
  const styles = useStyles();
  if (!booking.timeline?.length) return null;
  return (
    <View style={styles.timeline}>
      <Text style={styles.sectionTitle} accessibilityRole="header">Timeline</Text>
      {booking.timeline.map((t, i) => (
        <View key={`${t.at}-${i}`} style={styles.timelineRow}>
          <Text style={styles.timelineTime}>{new Date(t.at).toLocaleTimeString()}</Text>
          <Text style={styles.timelineText}>
            {humanize(t.lifecycleStatus)}
            {t.reason ? ` – ${t.reason}` : ""}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Seconds since a moment taken from the server ("searched for N s" when the data arrived), ticking every second. */
function useSecondsSince(start: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (start === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [start]);
  return start === null ? null : Math.max(0, Math.floor((now - start) / 1000));
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function useSecondsLeft(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

/** While nobody is free: busy, offline, or nobody has joined near the place yet (from the server's live count). */
function waitingText(supply: SearchSupply | null | undefined, service: string) {
  switch (supply?.state) {
    case "ALL_BUSY":
      return {
        title: supply.online === 1 ? `The ${service} worker near you is busy` : `All ${supply.online} ${service} workers near you are busy`,
        sub: "Waiting for one to be free – the first one who is gets your job."
      };
    case "ALL_OFFLINE":
      return { title: `${cap(service)} workers near you are offline`, sub: "Still looking – anyone who comes online now gets your job." };
    case "NONE_JOINED":
      return { title: `No ${service} worker near you yet`, sub: "Still looking for a little longer." };
    default:
      return { title: `Looking for a free ${service} worker`, sub: "Still looking near your location." };
  }
}

/** Title and text after a search without a worker, by the server's reason (older searches: the general text). */
function noWorkerText(b: Booking) {
  const service = b.categoryName.toLowerCase();
  switch (b.dispatch?.noWorkerReason) {
    case "ALL_BUSY":
      return { title: "All workers are busy", text: `Every ${service} worker near you is busy with another job right now. Please try again in a few minutes.` };
    case "ALL_OFFLINE":
      return { title: "Workers are offline right now", text: `No ${service} worker within ${maxKm(b)} km is online at the moment. Please try again later.` };
    case "NONE_JOINED":
      return { title: "No worker in your area yet", text: `No ${service} worker has joined within ${maxKm(b)} km yet. We are adding workers in more areas.` };
    default:
      return { title: "No worker available", text: `No available worker within ${maxKm(b)} km accepted in time. Your request is saved – search again in a few minutes.` };
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "We searched for 1 min. " from the server's search length (nothing for an older API). */
const searchedFor = (b: Booking) => {
  const s = b.dispatch?.secondsSearched;
  if (s == null || s < 5) return "";
  return s < 60 ? `We searched for ${s} seconds. ` : `We searched for ${clock(s)} min. `;
};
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

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  refRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 16 },
  ref: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: c.muted },
  sos: { marginLeft: 4 },
  pressed: { opacity: 0.88 },
  gap: { marginBottom: 14 },
  // searching
  searching: { gap: 14, marginBottom: 14 },
  pulseBox: { height: 284, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 220, height: 220, borderRadius: 999, borderWidth: 2, borderColor: c.accent },
  pulseSvg: { position: "absolute" },
  pulseCenter: {
    width: 108,
    height: 108,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: "#102A43",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4
  },
  pulseSeconds: { fontFamily: fonts.extrabold, fontSize: 32, letterSpacing: -1, color: c.text },
  pulseLabel: { fontFamily: fonts.bold, fontSize: 11, color: c.muted, marginTop: 2 },
  searchText: { gap: 6, alignItems: "center" },
  searchTitle: { fontFamily: fonts.extrabold, fontSize: 21, lineHeight: 26, letterSpacing: -0.4, color: c.text, textAlign: "center" },
  searchSub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted, textAlign: "center" },
  tiers: { gap: 8 },
  tier: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  tierActive: { backgroundColor: c.chipBg, borderWidth: 2, borderColor: c.accent },
  tierNum: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  tierNumActive: { backgroundColor: c.accent, borderColor: c.accent },
  tierNumText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.muted },
  tierNumTextActive: { color: c.onAccent },
  tierKm: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  tierKmDone: { color: c.muted },
  tierNote: { flex: 1, textAlign: "right", fontFamily: fonts.semibold, fontSize: 13, color: c.muted },
  tierNoteActive: { color: c.chipInk },
  // assigned
  assignedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    backgroundColor: c.successBg,
    marginBottom: 14
  },
  assignedTick: { width: 36, height: 36, borderRadius: 999, backgroundColor: c.success, alignItems: "center", justifyContent: "center" },
  assignedTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  assignedSub: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  workerRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  workerName: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, marginTop: 3 },
  callBtn: {
    height: 50,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  callText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  // final states
  statusHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  statusTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.3, color: c.text },
  statusText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: c.muted },
  cancelBtn: {
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
    marginBottom: 14
  },
  cancelText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.danger },
  // timeline
  timeline: { gap: 6, padding: 16, borderRadius: 22, backgroundColor: c.surfaceAlt, marginBottom: 8 },
  sectionTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text, marginBottom: 4 },
  timelineRow: { flexDirection: "row", gap: 8 },
  timelineTime: { width: 90, fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  timelineText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, color: c.text },
  live: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center", marginTop: 8 }
}));
