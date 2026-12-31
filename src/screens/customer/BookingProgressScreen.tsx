import type { NativeStackNavigationProp, NativeStackScreenProps } from "@react-navigation/native-stack";
import { useNavigation } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Alert, Animated, Easing, Pressable, Text, View } from "react-native";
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
import { ActionPopup, PendingStrip, type PopupKind } from "../../components/ActionPopup";
import { PaymentCard } from "./PaymentCard";
import { RatingCard } from "./RatingCard";
import { PriceChangeCard } from "./PriceChangeCard";
import { QuotesPanel } from "./QuotesPanel";
import { FixedPriceSearching, MaterialBillsCard, ScopeReportCard } from "./PriceLockCards";
import { money, PriceBreakdown } from "../../components/PriceLock";
import { RetryCard } from "./RetryCard";
import { SOS_AFTER_CLOSE_MS, SosButton } from "../../components/Sos";
import { TripView } from "./TripView";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { tr } from "../../i18n";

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
  /** Popups put off with "Later" (shown as strips at the top). */
  const [later, setLater] = useState<string[]>([]);
  const [detailsOpen, setDetailsOpen] = useState(false);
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

  if (booking.isPending) return <Loading text={tr("Loading your booking…")} />;
  if (booking.error && !booking.data) {
    return (
      <Screen>
        <Banner tone="error" text={booking.error.message} />
        <Button title={tr("Try again")} onPress={() => booking.refetch()} />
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

  // Popups: anything that needs the customer's answer comes to the front, one at a time (most urgent first).
  const pendingPayments = (b.payments ?? []).filter((p) => p.customerAnswer == null && !["PAID", "WAIVED", "DISPUTED", "NOT_PAID"].includes(p.status));
  const canRate = b.status === "COMPLETED" && !b.rating && b.allowedActions.includes("RATE");
  const billsPending = (b.price?.materialBills ?? []).some((x) => x.status === "PENDING");
  const popups: { key: string; kind: PopupKind; title: string; sub?: string; node: ReactNode }[] = [];
  const change = b.price?.pendingChange;
  if (b.status === "ASSIGNED" && change)
    popups.push({ key: `change-${change.changeId}`, kind: "urgent", title: tr("Price change – needs your answer"),
      sub: `${change.oldAmount != null ? `${money(change.oldAmount)} → ` : ""}${money(change.newAmount)}`, node: <PriceChangeCard booking={b} /> });
  const scope = b.price?.scopeReport;
  if (b.status === "ASSIGNED" && scope && scope.status === "OPEN")
    popups.push({ key: `scope-${scope.reportId}`, kind: "urgent", title: tr("The job is different"), sub: tr("Choose what to do"), node: <ScopeReportCard booking={b} /> });
  if (b.status === "ASSIGNED" && billsPending)
    popups.push({ key: `bills-${(b.price?.materialBills ?? []).filter((x) => x.status === "PENDING").map((x) => x.billId).join("-")}`, kind: "price",
      title: tr("Materials bill to check"), sub: tr("Approve or refuse"), node: <MaterialBillsCard booking={b} /> });
  if (b.status === "COMPLETED" && (pendingPayments.length > 0 || canRate))
    popups.push({ key: `done-${b.bookingId}`, kind: "done", title: tr("Job done – pay and rate"), sub: b.worker?.fullName,
      node: (
        <>
          <DoneSteps step={pendingPayments.length > 0 ? 1 : 2} />
          {pendingPayments.length > 0
            ? pendingPayments.map((p) => <PaymentCard key={p.paymentId} payment={p} />)
            : <RatingCard booking={b} />}
        </>
      ) });
  const openPopups = popups.filter((p) => !later.includes(p.key));
  const waitingPopups = popups.filter((p) => later.includes(p.key));
  const currentPopup = openPopups[0] ?? null;

  // SOS: while a worker is assigned and for 2 hours after the booking closes (same rule as the server).
  const closedAtMs = b.closedAt ? new Date(b.closedAt).getTime() : null;
  const sosOpen = b.status === "ASSIGNED"
    || (!!b.worker && closedAtMs !== null && openedAt - closedAtMs < SOS_AFTER_CLOSE_MS);

  const sos = sosOpen ? (
    <SosButton context={{ bookingId: b.bookingId, categoryName: b.categoryName, otherName: b.worker?.fullName, role: "CUSTOMER" }} />
  ) : null;
  const strips = waitingPopups.map((p) => (
    <PendingStrip key={p.key} kind={p.kind} title={p.title} sub={p.sub} onOpen={() => setLater((l) => l.filter((k) => k !== p.key))} />
  ));
  const popupLayer = currentPopup ? (
    <ActionPopup kind={currentPopup.kind} accessibilityLabel={currentPopup.title}
      queue={openPopups.length > 1 ? `1 / ${openPopups.length}` : null}
      onLater={() => setLater((l) => [...l, currentPopup.key])}>
      {currentPopup.node}
    </ActionPopup>
  ) : null;
  const details = (
    <>
      <Timeline booking={b} />
      {b.status === "ASSIGNED" && b.price?.materialBills?.length ? <MaterialBillsCard booking={b} /> : null}
      <Text style={styles.live}>{liveText(live)}</Text>
    </>
  );

  // Worker assigned → done: one screen (map + small sheet), everything else in popups.
  if (b.status === "ASSIGNED") {
    return (
      <TripView booking={b} popupLayer={popupLayer} strips={strips} details={details} sos={sos}
        canCancel={canCancel} cancelling={cancel.isPending} onCancel={confirmCancel} />
    );
  }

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
        <Text style={styles.ref}>{tr("Booking #")}{b.bookingId}</Text>
        {sos ? <View style={styles.sos}>{sos}</View> : null}
      </View>

      {b.status === "SEARCHING" ? <Searching booking={b} updatedAt={booking.dataUpdatedAt} /> : null}
      {b.status === "SEARCHING" && b.price ? (b.price.pricingMode === 3 ? <FixedPriceSearching booking={b} /> : <QuotesPanel booking={b} />) : null}
      {strips}
      {popupLayer}
      {b.status === "NO_WORKER_AVAILABLE" ? (
        <StatusPanel icon="clock" tone="warning" title={noWorkerText(b).title} text={`${searchedFor(b)}${noWorkerText(b).text}`}>
          <RetryCard booking={b} />
          <Button title={tr("Start a new request")} variant="link" onPress={() => navigation.navigate("SelectCategory")} />
        </StatusPanel>
      ) : null}
      {b.status === "CANCELLED" ? (
        <StatusPanel icon="close" tone="muted" title={tr("Booking cancelled")} text={lastReason(b) ?? tr("This booking was cancelled.")}>
          {!b.worker ? <RetryCard booking={b} /> : null}
          {b.price?.cancellationCharge && !b.payments?.length ? (
            <Banner tone="warning" text={`You cancelled after the worker set off. Travel charge to pay: ${money(b.price.cancellationCharge)}.`} />
          ) : null}
        </StatusPanel>
      ) : null}
      {b.status === "COMPLETED" ? <DoneSummary booking={b} /> : null}
      {(b.status === "COMPLETED" || b.status === "CANCELLED") && b.payments?.length
        ? b.payments.filter((p) => p.status !== "PAID" && !pendingPayments.includes(p)).map((p) => <PaymentCard key={p.paymentId} payment={p} />) : null}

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
          <Text style={styles.cancelText}>{cancel.isPending ? tr("Cancelling…") : tr("Cancel booking")}</Text>
        </Pressable>
      ) : null}
      {isFinalStatus(b.status) ? (
        <Button title={tr("Back to home")} variant="secondary" onPress={() => navigation.popToTop()} style={styles.gap} />
      ) : null}

      {b.status !== "SEARCHING" ? (
        <Pressable accessibilityRole="button" onPress={() => setDetailsOpen(true)} hitSlop={8} style={styles.detailsLink}>
          <Text style={styles.detailsText}>ⓘ {tr("Details & timeline")}</Text>
        </Pressable>
      ) : null}
      {detailsOpen ? (
        <ActionPopup kind="menu" onClose={() => setDetailsOpen(false)} accessibilityLabel={tr("Details & timeline")}>
          {details}
        </ActionPopup>
      ) : null}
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
  // How much longer the search waits for someone to come online (server time, counted down here).
  const waitLeft = useSecondsLeft(starting && d?.waitSecondsLeft != null ? updatedAt + d.waitSecondsLeft * 1000 : null);
  // Same worker again: tier 1 is the chosen worker's own time.
  const askedFirst = useBookingDraft((st) => st.askedFirst);
  const askingHim = askedFirst?.bookingId === booking.bookingId && d?.currentTier === 1 ? askedFirst.name : null;

  return (
    <View style={styles.searching}>
      <PulseCountdown seconds={starting ? null : seconds} />
      <View style={styles.searchText}>
        <Text style={styles.searchTitle} accessibilityRole="header" accessibilityLiveRegion="polite">
          {waiting ? waiting.title : `${tr("Finding")} ${service} ${tr("near you")}`}
        </Text>
        <Text style={styles.searchSub}>
          {askingHim ? `🔁 ${tr("Asking {name} first", { name: askingHim })}` : waiting ? waiting.sub : starting ? tr("Looking near your location.")
            : `${fmtKm(d.searchFromKm)}–${fmtKm(d.searchToKm)} km · ${(() => { const t = d.tiers.find((x) => x.tier === d.currentTier); return t && t.workersInvited > 0 ? `${t.workersInvited} ${tr("asked")}` : tr("searching"); })()}`}
        </Text>
      </View>
      {waiting && waitLeft !== null && waitLeft > 0 ? (
        <View style={styles.waitPill} accessible accessibilityRole="timer" accessibilityLabel={`${tr("Still waiting for a worker")} ${waitLeft} s`}>
          <Text style={styles.waitPillText}>⏱ {Math.floor(waitLeft / 60)}:{String(waitLeft % 60).padStart(2, "0")} · {tr("still waiting")}</Text>
        </View>
      ) : null}
      <View style={styles.segs} accessible accessibilityLabel={`${tr("Step")} ${d?.currentTier ?? 1} / ${total}`}>
        {Array.from({ length: total }, (_, i) => {
          const t = d?.tiers.find((x) => x.tier === i + 1);
          const active = d?.currentTier === i + 1 && !t?.outcome;
          return <View key={i} style={[styles.segBar, active && styles.segBarNow, !!t?.outcome && styles.segBarDone]} />;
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
      accessibilityLabel={seconds !== null ? `${seconds} seconds left in this step` : tr("Starting the search")}>
      <Animated.View style={[styles.pulseRing, { opacity, transform: [{ scale }] }]} />
      <Svg width={230} height={230} viewBox="0 0 280 280" style={styles.pulseSvg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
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
        <Text style={styles.pulseLabel}>{seconds !== null ? tr("this step") : tr("starting")}</Text>
      </View>
    </View>
  );
}

/** "Job done · step 1 of 2": two short bars above the popup (pay first, then rate). */
function DoneSteps({ step }: { step: 1 | 2 }) {
  const styles = useStyles();
  return (
    <View style={styles.doneSteps}>
      <View style={styles.doneBars}>
        <View style={[styles.doneBar, styles.doneBarOn]} />
        <View style={[styles.doneBar, step === 2 && styles.doneBarOn]} />
      </View>
      <Text style={styles.doneStepText}>{tr("Job done")} · {tr("step")} {step} / 2</Text>
      <Text style={styles.doneStepTitle}>{step === 1 ? tr("Pay the worker") : tr("Rate the work")}</Text>
    </View>
  );
}

/** After the job: one clean screen – tick, worker and stars, bill, payment. */
function DoneSummary({ booking: b }: { booking: Booking }) {
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const paid = (b.payments ?? []).find((p) => p.status === "PAID");
  const total = b.price?.totalToPay ?? b.price?.finalAmount ?? null;
  return (
    <View style={styles.done}>
      <View style={styles.doneHead}>
        <View style={styles.doneTick}><Text style={styles.doneTickText}>✓</Text></View>
        <Text style={styles.doneTitle} accessibilityRole="header">{b.price?.visitOnly ? tr("Visit completed") : tr("Service completed")}</Text>
        {b.price?.visitOnly ? <Text style={styles.doneSub}>{tr("The work was not done. Pay only the travel charge.")}</Text> : null}
      </View>
      {b.worker ? (
        <View style={styles.doneWorker}>
          <Avatar name={b.worker.fullName} size={44} />
          <View style={styles.flex}>
            <Text style={styles.workerName} numberOfLines={1}>{b.worker.fullName}</Text>
            {b.rating ? (
              <Text style={styles.doneStars}>{"★".repeat(b.rating.stars)}<Text style={styles.doneStarsOff}>{"★".repeat(5 - b.rating.stars)}</Text></Text>
            ) : <Text style={styles.meta}>{tr("Not rated yet")}</Text>}
          </View>
        </View>
      ) : null}
      {b.price && b.price.labourAmount != null ? <PriceBreakdown price={b.price} title={tr("Bill")} /> : total != null ? (
        <View style={styles.doneTotal}><Text style={styles.workerName}>{tr("Total")}</Text><Text style={styles.doneAmount}>{money(total)}</Text></View>
      ) : null}
      {paid ? (
        <Text style={styles.donePaid}>✓ {money(paid.paidAmount ?? 0)} {paid.paidMethod === "UPI" ? tr("paid by UPI") : tr("paid in cash")}</Text>
      ) : null}
      {b.worker && b.rating && b.rating.stars >= 4 && !b.price?.visitOnly ? (
        <Button title={`🔁 ${tr("Same worker again")}`} variant="secondary"
          onPress={() => navigation.navigate("SameWorker", { bookingId: b.bookingId })} />
      ) : null}
    </View>
  );
}

function Timeline({ booking }: { booking: Booking }) {
  const styles = useStyles();
  if (!booking.timeline?.length) return null;
  return (
    <View style={styles.timeline}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{tr("Timeline")}</Text>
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
  pulseBox: { height: 234, alignItems: "center", justifyContent: "center" },
  pulseRing: { position: "absolute", width: 180, height: 180, borderRadius: 999, borderWidth: 2, borderColor: c.accent },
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
  live: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center", marginTop: 8 },
  detailsLink: { alignSelf: "center", minHeight: 40, justifyContent: "center", paddingHorizontal: 12 },
  detailsText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  waitPill: { alignSelf: "center", minHeight: 32, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: c.surfaceAlt },
  waitPillText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  segs: { flexDirection: "row", gap: 6, justifyContent: "center" },
  seg: { flex: 1, alignItems: "center", gap: 5 },
  segBar: { width: 34, height: 6, borderRadius: 999, backgroundColor: c.border },
  segBarNow: { backgroundColor: c.accent },
  segBarDone: { backgroundColor: c.muted },
  segText: { fontFamily: fonts.bold, fontSize: 11.5, color: c.muted },
  segTextNow: { fontFamily: fonts.extrabold, color: c.text },
  doneSteps: { alignItems: "center", gap: 4 },
  doneBars: { flexDirection: "row", gap: 6, marginBottom: 2 },
  doneBar: { width: 26, height: 6, borderRadius: 999, backgroundColor: c.border },
  doneBarOn: { backgroundColor: "#2E9E5B" },
  doneStepText: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.muted },
  doneStepTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  done: { gap: 14, marginBottom: 14 },
  doneHead: { alignItems: "center", gap: 8 },
  doneTick: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", backgroundColor: "#2E9E5B" },
  doneTickText: { fontFamily: fonts.extrabold, fontSize: 38, color: "#FFFFFF" },
  doneTitle: { fontFamily: fonts.extrabold, fontSize: 23, color: c.text, textAlign: "center" },
  doneSub: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
  doneWorker: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  doneStars: { fontSize: 15, letterSpacing: 1, color: "#FFB020" },
  doneStarsOff: { color: c.border },
  doneTotal: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 14, borderRadius: 18, backgroundColor: c.surfaceAlt },
  doneAmount: { fontFamily: fonts.extrabold, fontSize: 24, color: c.text },
  donePaid: { alignSelf: "flex-start", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, overflow: "hidden", fontFamily: fonts.extrabold, fontSize: 13, color: c.success, backgroundColor: c.successBg }
}));
