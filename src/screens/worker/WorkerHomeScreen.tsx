import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, Text, Vibration, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { ApiError } from "../../api/client";
import { devMockPay, getWorkerAccess, getWorkerProfile } from "../../api/profile";
import type {
  AcceptInvitationResponse,
  AssignmentConfirmedEvent,
  InvitationClosedEvent,
  InvitationReceivedEvent,
  QuoteActionResponse,
  SendQuoteRequest,
  WorkerAccess,
  WorkerAvailability,
  WorkerInvitation,
  WorkerJob,
  PaymentView,
  WorkerProfile,
  WorkerQuote
} from "../../api/types";
import {
  acceptInvitation,
  answerCounter,
  declineInvitation,
  getActiveJob,
  getAvailability,
  getMyQuotes,
  getOpenInvitations,
  listJobs,
  sendQuote
} from "../../api/worker";
import { LocationAccessCard } from "../../components/LocationAccessCard";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { SosButton } from "../../components/Sos";
import { Icon, ProgressSteps } from "../../components/brand";
import { HomeLayout, LogoutButton } from "../../components/HomeLayout";
import { Banner, Button, Loading } from "../../components/ui";
import { unregisterForPush } from "../../notifications/push";
import { isProductionBuild } from "../../config/env";
import { paySubscription, type PayOutcome } from "../../payments/checkout";
import type { WorkerStackParamList } from "../../navigation/types";
import { JOBS_KEY } from "./JobHistoryScreen";
import { WorkerMapHome } from "./WorkerMapHome";
import { pollEvery, useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import {
  ensureOnlineTracking,
  goOffline,
  goOnline,
  isBusyStatus,
  isOnlineStatus,
  offlineErrorText
} from "../../worker/goOnline";
import { LocationError } from "../../utils/location";
import { isOnlineTracking, setTrackingMode, stopOnlineTracking, useTrackingStatus } from "../../worker/onlineTracking";
import { DemandPopup, PhoneSetupPopup, shouldShowPhoneGuide } from "./WorkerToolPopups";
import { money } from "../../components/PriceLock";
import { ActionPopup, PendingStrip } from "../../components/ActionPopup";
import { IncomingJobModal } from "./IncomingJobModal";
import { WorkerQuoteCard } from "./WorkerQuoteCard";
import { WorkerJobCard, WorkerJobScreen } from "./WorkerJobCard";
import { WorkerPaymentCard } from "./WorkerPaymentCard";
import { getWorkerPayments } from "../../api/jobPayments";
import { tr } from "../../i18n";
import { useJobSettings } from "../../components/JobDetails";
import { getWorkerScheduleNewCount } from "../../api/schedules";
import { useInboxUnread } from "../InboxScreen";

type Props = NativeStackScreenProps<WorkerStackParamList, "WorkerHome">;

const INVITATIONS_KEY = ["worker", "invitations"] as const;
const QUOTES_KEY = ["worker", "quotes"] as const;
const JOB_KEY = ["worker", "job"] as const;
const AVAILABILITY_KEY = ["worker", "availability"] as const;

/**
 * Worker start screen: account state, Online/Offline, incoming job invitations (Accept/Decline) and the current job.
 * The server decides everything (eligibility, first acceptance wins); the app only shows and asks.
 * Invitations arrive by SignalR (instant) and by polling every 4 s while online (safety net).
 */
export function WorkerHomeScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  // Scheduled jobs (2027-01-01): the menu icon shows only while the admin switch is on; a dot for unopened requests.
  const scheduleOn = !!useJobSettings().data?.scheduleEnabled;
  const inbox = useInboxUnread();
  const scheduleNew = useQuery<number, ApiError>({
    queryKey: ["worker", "schedules", "new-count"],
    queryFn: getWorkerScheduleNewCount,
    enabled: scheduleOn,
    refetchInterval: 120_000
  });
  const signOut = useAuthStore((s) => s.signOut);
  const setWorkerAccess = useAuthStore((s) => s.setWorkerAccess);
  const tracking = useTrackingStatus();

  const access = useQuery<WorkerAccess, ApiError>({ queryKey: ["worker", "access"], queryFn: getWorkerAccess });
  const profile = useQuery<WorkerProfile, ApiError>({ queryKey: ["worker", "profile"], queryFn: getWorkerProfile });
  const ready = access.data?.nextStep === "READY";

  const availability = useQuery<WorkerAvailability, ApiError>({
    queryKey: AVAILABILITY_KEY,
    queryFn: getAvailability,
    enabled: ready,
    refetchInterval: 60_000
  });
  const online = isOnlineStatus(availability.data);
  const busy = isBusyStatus(availability.data);
  /** Worker tools popup opened from the screen (a push opens one through route params). */
  const [ownToolPopup, setOwnToolPopup] = useState<"phone" | "demand" | null>(null);

  // Payment confirmation: customers pay the worker directly; payments he has not answered are shown on top.
  const payments = useQuery<PaymentView[], ApiError>({ queryKey: ["worker", "payments", "open"], queryFn: () => getWorkerPayments(true), retry: 1 });
  const duePayments = (payments.data ?? []).filter((p) => p.status === "DUE" && p.workerAnswer !== "RECEIVED");
  /** Payments put off with "Later" (strips); the first other one opens as a popup. */
  const [laterPay, setLaterPay] = useState<number[]>([]);
  const payFront = duePayments.find((p) => !laterPay.includes(p.paymentId));
  const paymentCards = duePayments.filter((p) => laterPay.includes(p.paymentId)).map((p) => (
    <PendingStrip key={p.paymentId} kind="done" title={`${tr("Did you get paid?")} ${p.amountDue != null ? money(p.amountDue) : ""}`}
      sub={p.otherName ?? null} onOpen={() => setLaterPay((l) => l.filter((id) => id !== p.paymentId))} />
  ));

  const job = useQuery<WorkerJob | null, ApiError>({
    queryKey: JOB_KEY,
    queryFn: getActiveJob,
    enabled: ready,
    refetchInterval: online ? pollEvery(15_000, 30_000) : false
  });

  const invitations = useQuery<WorkerInvitation[], ApiError>({
    queryKey: INVITATIONS_KEY,
    queryFn: getOpenInvitations,
    enabled: ready && online && !job.data,
    // Offers arrive by SignalR (and FCM); polling is the fallback. Offers last ~20–30 s, so the safety net stays short.
    refetchInterval: pollEvery(4_000, 10_000)
  });

  // Price modes: my prices waiting for a customer's decision (or a counter-offer to answer).
  const quotes = useQuery<WorkerQuote[], ApiError>({
    queryKey: QUOTES_KEY,
    queryFn: getMyQuotes,
    enabled: ready && online && !job.data,
    refetchInterval: pollEvery(4_000, 15_000)
  });

  useEffect(() => {
    if (access.data) setWorkerAccess(access.data);
  }, [access.data, setWorkerAccess]);

  const refreshWork = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
    void queryClient.invalidateQueries({ queryKey: QUOTES_KEY });
    void queryClient.invalidateQueries({ queryKey: JOB_KEY });
    void queryClient.invalidateQueries({ queryKey: AVAILABILITY_KEY });
  }, [queryClient]);

  // Live updates: a hint to re-read the truth from the API.
  const live = useRealtimeConnection(refreshWork);
  useServerEvent<InvitationReceivedEvent>("InvitationReceived", refreshWork);
  useServerEvent<InvitationClosedEvent>("InvitationClosed", refreshWork);
  useServerEvent<AssignmentConfirmedEvent>("AssignmentConfirmed", refreshWork);
  useServerEvent("JobStatusChanged", refreshWork);

  // During a job the position is sent every ~10 s (customer's live map); otherwise every ~50 s.
  const jobLifecycle = job.data?.lifecycleStatus ?? null;
  useEffect(() => {
    setTrackingMode(job.data ? "job" : "idle");
  }, [job.data]);

  // Tell the worker (vibration) when the customer has shared the work location.
  const previousLifecycle = useRef<string | null>(null);
  useEffect(() => {
    if (previousLifecycle.current === "AWAITING_CUSTOMER_LOCATION_CONSENT" && jobLifecycle === "LOCATION_SHARED") {
      Vibration.vibrate([0, 300, 150, 300]);
    }
    previousLifecycle.current = jobLifecycle;
  }, [jobLifecycle]);

  // Alert (vibration) once per new invitation while the app is open. Background alerts come with FCM (Module 5).
  const seen = useRef(new Set<number>());
  useEffect(() => {
    const fresh = (invitations.data ?? []).filter((i) => !seen.current.has(i.invitationId));
    fresh.forEach((i) => seen.current.add(i.invitationId));
    if (fresh.length > 0) Vibration.vibrate([0, 600, 300, 600]);
  }, [invitations.data]);

  // Keep the location service in step with the server status (phone restart, app swiped away, status changed elsewhere).
  useFocusEffect(
    useCallback(() => {
      if (!availability.data) return;
      void (async () => {
        if (isOnlineStatus(availability.data)) await ensureOnlineTracking();
        else if (await isOnlineTracking()) await stopOnlineTracking();
      })();
    }, [availability.data])
  );

  // Module 7: today's completed jobs + average rating for the map home.
  const history = useQuery<WorkerJob[], ApiError>({ queryKey: JOBS_KEY, queryFn: () => listJobs(50), enabled: ready });

  const toggle = useMutation<WorkerAvailability, Error, "online" | "offline">({
    mutationFn: (to) => (to === "online" ? goOnline() : goOffline()),
    onSuccess: (a) => {
      queryClient.setQueryData(AVAILABILITY_KEY, a);
      refreshWork();
    }
  });

  // A counter-offer arrived: vibrate once per price.
  const asked = useRef(new Set<number>());
  useEffect(() => {
    const fresh = (quotes.data ?? []).filter((q) => q.status === "COUNTERED" && q.counterStatus === "PENDING" && !asked.current.has(q.quoteId));
    fresh.forEach((q) => asked.current.add(q.quoteId));
    if (fresh.length > 0) Vibration.vibrate([0, 400, 200, 400]);
  }, [quotes.data]);

  const [action, setAction] = useState<{ id: number; kind: "accept" | "decline" | "quote" } | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<number, string>>({});
  /** Offers the worker put away with "Later" (they stay in the list). */
  const [hiddenOffers, setHiddenOffers] = useState<number[]>([]);
  /** The strip the worker tapped: that offer opens first. */
  const [pinned, setPinned] = useState<number | null>(null);
  /** Lower-price requests put off with "Later". */
  const [hiddenQuotes, setHiddenQuotes] = useState<number[]>([]);

  const answer = useMutation<AcceptInvitationResponse | WorkerInvitation, ApiError, { id: number; kind: "accept" | "decline" }>({
    mutationFn: ({ id, kind }) => (kind === "accept" ? acceptInvitation(id) : declineInvitation(id)),
    onMutate: (v) => setAction(v),
    onSuccess: (result, { kind }) => {
      if (kind === "accept") {
        const r = result as AcceptInvitationResponse;
        Vibration.vibrate(200);
        Alert.alert(
          "Job is yours",
          [r.categoryName, r.customerName ? `Customer: ${r.customerName}` : null, r.customerMobile ? `Phone: ${r.customerMobile}` : null, r.nextStep]
            .filter(Boolean)
            .join("\n")
        );
      }
    },
    onError: (e, { id }) => setCardErrors((m) => ({ ...m, [id]: invitationErrorText(e) })),
    onSettled: () => {
      setAction(null);
      refreshWork();
    }
  });

  const quote = useMutation<WorkerQuote, ApiError, { id: number; request: SendQuoteRequest }>({
    mutationFn: ({ id, request }) => sendQuote(id, request),
    onMutate: ({ id }) => setAction({ id, kind: "quote" }),
    onSuccess: () => Vibration.vibrate(120),
    onError: (e, { id }) => setCardErrors((m) => ({ ...m, [id]: e.message })),
    onSettled: () => {
      setAction(null);
      refreshWork();
    }
  });

  const [counterAction, setCounterAction] = useState<{ id: number; kind: "accept" | "reject" } | null>(null);
  const [quoteErrors, setQuoteErrors] = useState<Record<number, string>>({});
  const counter = useMutation<QuoteActionResponse, ApiError, { id: number; kind: "accept" | "reject" }>({
    mutationFn: ({ id, kind }) => answerCounter(id, kind === "accept"),
    onMutate: (v) => setCounterAction(v),
    onSuccess: (r) => {
      if (r.bookingStatus === "ASSIGNED") {
        Vibration.vibrate(200);
        Alert.alert("Job is yours", "The customer will share the work location. Open your job to see the details.");
      }
    },
    onError: (e, { id }) => setQuoteErrors((m) => ({ ...m, [id]: e.message })),
    onSettled: () => {
      setCounterAction(null);
      refreshWork();
    }
  });

  const [payNote, setPayNote] = useState<PayOutcome | null>(null);
  // Development only: pays through the backend's Simulated gateway without opening Razorpay (no account needed).
  const mockPay = useMutation<unknown, Error>({
    mutationFn: devMockPay,
    onMutate: () => setPayNote(null),
    onSuccess: () => setPayNote({ kind: "PAID", message: "Mock payment done (development)." }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["worker"] })
  });
  const pay = useMutation<PayOutcome, Error>({
    mutationFn: paySubscription,
    onMutate: () => setPayNote(null),
    onSuccess: (r) => {
      setPayNote(r);
      void queryClient.invalidateQueries({ queryKey: ["worker"] });
      // Not confirmed yet: the webhook / reconcile job finishes it – look again a few times.
      if (r.kind === "PENDING")
        for (const ms of [4000, 12000, 30000]) setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["worker"] }), ms);
    }
  });

  const logout = async () => {
    // Best effort: do not leave the worker "online" with a stale location after logging out.
    // At most 4 s: logout must still work when the server cannot be reached.
    if (online && !busy)
      await Promise.race([goOffline().catch(() => undefined), new Promise((r) => setTimeout(r, 4_000))]);
    await stopOnlineTracking();
    void unregisterForPush();   // this phone stops getting this worker's job alerts (background)
    signOut();
  };

  if (access.isPending) return <Loading text={tr("Checking your account…")} />;
  const a = access.data;
  const refreshing = access.isRefetching || profile.isRefetching;
  const openInvitations = invitations.data ?? [];
  const openQuotes = (quotes.data ?? []).filter((q) => (q.status === "SENT" || q.status === "COUNTERED") && q.secondsLeft > 0);
  const askedQuote = (q: WorkerQuote) => q.status === "COUNTERED" && q.counterStatus === "PENDING";
  const quoteCards = openQuotes.map((q) => askedQuote(q) ? (
    <PendingStrip key={`q${q.quoteId}`} kind="price" title={`${tr("Customer asks")} ${money(q.counterAmount ?? 0)}`} sub={q.categoryName}
      onOpen={() => { setHiddenQuotes((h) => h.filter((id) => id !== q.quoteId)); setPinned(null); }} />
  ) : (
    <WorkerQuoteCard
      key={`q${q.quoteId}`}
      quote={q}
      fetchedAt={quotes.dataUpdatedAt}
      busy={counterAction?.id === q.quoteId ? counterAction.kind : null}
      error={quoteErrors[q.quoteId] ?? null}
      onAcceptCounter={() => counter.mutate({ id: q.quoteId, kind: "accept" })}
      onRejectCounter={() => counter.mutate({ id: q.quoteId, kind: "reject" })}
    />
  ));
  const name = profile.data?.fullName;
  const mobile = profile.data?.mobileNumber ?? useAuthStore.getState().session?.mobileNumber;

  // A new offer comes as a popup with a big Accept (no scrolling to find it); the others wait as strips.
  const liveOffers = openInvitations.filter((i) => i.secondsLeft > 0);
  const front = liveOffers.find((i) => i.invitationId === pinned) ?? liveOffers.find((i) => !hiddenOffers.includes(i.invitationId));
  const offerStrips = openInvitations.map((inv) => (
    <PendingStrip key={inv.invitationId} kind="job" title={inv.categoryName}
      sub={`${inv.distanceKm.toFixed(1)} km · ${inv.invitationId === front?.invitationId ? tr("open now") : tr("tap to open")}`}
      onOpen={() => { setHiddenOffers((h) => h.filter((id) => id !== inv.invitationId)); setPinned(inv.invitationId); }} />
  ));
  // The customer asked a lower price: answer in a popup (after any new job offer).
  const askedFront = front ? undefined : openQuotes.find((q) => askedQuote(q) && !hiddenQuotes.includes(q.quoteId));
  const incoming = front ? (
    <IncomingJobModal
      invitation={front}
      fetchedAt={invitations.dataUpdatedAt}
      busy={action?.id === front.invitationId ? action.kind : null}
      disabled={answer.isPending || quote.isPending}
      error={cardErrors[front.invitationId] ?? null}
      moreCount={openInvitations.filter((i) => i.invitationId !== front.invitationId).length}
      onAccept={() => answer.mutate({ id: front.invitationId, kind: "accept" })}
      onDecline={() => answer.mutate({ id: front.invitationId, kind: "decline" })}
      onQuote={(request) => quote.mutate({ id: front.invitationId, request })}
      onHide={() => { setHiddenOffers((h) => [...h, front.invitationId]); setPinned(null); }}
    />
  ) : askedFront ? (
    <ActionPopup kind="price" onLater={() => setHiddenQuotes((h) => [...h, askedFront.quoteId])} accessibilityLabel={tr("Customer asks a lower price")}>
      <WorkerQuoteCard
        quote={askedFront}
        fetchedAt={quotes.dataUpdatedAt}
        busy={counterAction?.id === askedFront.quoteId ? counterAction.kind : null}
        error={quoteErrors[askedFront.quoteId] ?? null}
        onAcceptCounter={() => counter.mutate({ id: askedFront.quoteId, kind: "accept" })}
        onRejectCounter={() => counter.mutate({ id: askedFront.quoteId, kind: "reject" })}
      />
    </ActionPopup>
  ) : null;

  // After a job: "Did you get paid?" as a popup (cash / UPI), after any new job offer.
  const payPopup = !incoming && payFront ? (
    <ActionPopup kind="done" onLater={() => setLaterPay((l) => [...l, payFront.paymentId])} accessibilityLabel={tr("Did you get paid?")}>
      <WorkerPaymentCard payment={payFront} />
    </ActionPopup>
  ) : null;

  // Worker tools (2026-12-31): phone setup guide before the first "Go online", and the popups pushes open.
  const toolPopup = ownToolPopup ?? route.params?.show ?? null;
  const setToolPopup = (v: "phone" | "demand" | null) => {
    setOwnToolPopup(v);
    if (route.params?.show) navigation.setParams({ show: undefined });
  };
  const switchState = (to: "online" | "offline") => {
    if (to === "online" && shouldShowPhoneGuide()) setToolPopup("phone");
    else toggle.mutate(to);
  };
  const toolPopups = toolPopup === "phone" ? (
    <PhoneSetupPopup goLabel={online ? tr("Done") : undefined} onLater={() => setToolPopup(null)}
      onGoOnline={() => {
        setToolPopup(null);
        if (online) void ensureOnlineTracking();
        else toggle.mutate("online");
      }} />
  ) : toolPopup === "demand" && !online ? (
    <DemandPopup switching={toggle.isPending} onClose={() => setToolPopup(null)}
      onGoOnline={() => {
        setToolPopup(null);
        switchState("online");
      }} />
  ) : null;
  const switching = toggle.isPending || availability.isPending;

  // Busy but the job is still loading (just accepted): wait for it instead of flashing the old long screen.
  if (a && ready && busy && !job.data && (job.isPending || job.isFetching)) return <Loading text={tr("Opening your job…")} />;

  // A current job: one screen – map + sheet with one big next-step button (no scrolling).
  if (a && ready && job.data) {
    return (
      <>
        {incoming}
        {payPopup}
        {toolPopups}
        <WorkerJobScreen job={job.data} fetchedAt={job.dataUpdatedAt}
          sos={<SosButton context={{ bookingId: job.data.bookingId, categoryName: job.data.categoryName, otherName: job.data.customerName, role: "WORKER" }} />} />
      </>
    );
  }

  // Approved + paid, and no current job: driver-app style map home (Ola / Uber).
  if (a && ready && !job.data && !busy) {
    const today = new Date().toDateString();
    const jobsList = history.data ?? [];
    const todayJobs = jobsList.filter((j) => j.jobStatus === "COMPLETED" && j.completedAt && new Date(j.completedAt).toDateString() === today).length;
    const rated = jobsList.filter((j) => j.rating);
    const rating = rated.length ? rated.reduce((sum, j) => sum + j.rating!.stars, 0) / rated.length : null;
    return (
      <>
      {incoming}
      {payPopup}
      {toolPopups}
      <WorkerMapHome
        name={name ?? ""}
        online={online}
        switching={switching}
        onGoOnline={() => switchState("online")}
        onGoOffline={() => switchState("offline")}
        position={tracking.lastPosition}
        offerCount={openInvitations.length + openQuotes.length}
        offers={
          <>
            {quoteCards.length ? <Text style={styles.section} accessibilityRole="header">{tr("Prices sent (")}{quoteCards.length})</Text> : null}
            {quoteCards}
            <Text style={styles.section} accessibilityRole="header">{tr("Job offers (")}{openInvitations.length})</Text>
            {offerStrips}
          </>
        }
        notices={
          <>
            {online ? (
              <Text style={styles.mapSmall}>
                {tracking.lastUploadAt ? `Location shared ${new Date(tracking.lastUploadAt).toLocaleTimeString()}` : tr("Sharing your location…")}
                {tracking.lastError ? ` · ${tracking.lastError}` : ""}
              </Text>
            ) : null}
            {access.error ? <Banner tone="error" text={access.error.message} /> : null}
            {tracking.stoppedReason ? <Banner tone="error" text={tracking.stoppedReason} /> : null}
            {online && tracking.lastError && !tracking.lastUploadAt ? (
              <View>
                <LocationAccessCard purpose={tr("so customers near you can find you")} onReady={() => void ensureOnlineTracking()} />
                <Button title={tr("Retry location sharing")} variant="secondary" onPress={() => void ensureOnlineTracking()} />
              </View>
            ) : null}
            {availability.error ? <Banner tone="warning" text={availability.error.message} /> : null}
            {toggle.error ? <Banner tone="error" text={offlineErrorText(toggle.error)} /> : null}
            {toggle.error instanceof LocationError && (toggle.error.kind === "denied" || toggle.error.kind === "services_off") ? (
              <LocationAccessCard purpose={tr("so customers near you can find you")} onReady={() => toggle.mutate("online")} />
            ) : null}
            {invitations.error ? <Banner tone="warning" text={invitations.error.message} /> : null}
            {paymentCards}
            <PushStatusBanner />
          </>
        }
        todayJobs={todayJobs}
        rating={rating}
        live={live === "connected"}
        onHistory={() => navigation.navigate("JobHistory")}
        onServices={() => navigation.navigate("MyServices")}
        onAlerts={() => navigation.navigate("WorkerAlerts")}
        onPayments={() => navigation.navigate("WorkerPayments")}
        onEarnings={() => navigation.navigate("WorkerEarnings")}
        onSchedules={scheduleOn ? () => navigation.navigate("WorkerSchedules") : undefined}
        onPlans={scheduleOn ? () => navigation.navigate("WorkerPlans") : undefined}
        schedulesNew={scheduleNew.data ?? 0}
        onInbox={() => navigation.navigate("Inbox")}
        inboxNew={inbox.total}
        onProfile={() => navigation.navigate("WorkerProfile")}
        onLogout={() => void logout()}
      />
      </>
    );
  }

  return (
    <>
    {incoming}
    {payPopup}
    {toolPopups}
    <HomeLayout
      title={name ? `Hello, ${name}` : tr("Hello")}
      subtitle={mobile ? `+91 ${mobile}` : null}
      initial={name ?? "W"}
      refreshing={refreshing}
      onRefresh={() => {
        void access.refetch();
        void profile.refetch();
        refreshWork();
      }}
      footer={
        <>
          <LogoutButton onPress={() => void logout()} />
          {ready ? <Text style={styles.live}>{live === "connected" ? tr("● Live updates on") : tr("○ Live updates connecting…")}</Text> : null}
        </>
      }
    >
      {access.error ? <Banner tone="error" text={access.error.message} /> : null}
      {/* The current job first: its next-step button is always at the top, no scrolling. */}
      {job.data ? <WorkerJobCard job={job.data} fetchedAt={job.dataUpdatedAt} /> : null}
      {job.data ? (
        <View style={styles.sosRow}>
          <Text style={styles.sosHint}>{tr("Unsafe or hurt? Hold SOS for 2 seconds.")}</Text>
          <SosButton variant="pill"
            context={{ bookingId: job.data.bookingId, categoryName: job.data.categoryName, otherName: job.data.customerName, role: "WORKER" }} />
        </View>
      ) : null}

      {a && !ready ? (
        <AccountCard
          access={a}
          pay={() => pay.mutate()}
          paying={pay.isPending}
          mockPay={() => mockPay.mutate()}
          mockPaying={mockPay.isPending}
          payError={pay.error?.message ?? mockPay.error?.message}
          payNote={payNote}
        />
      ) : null}

      {ready && !job.data ? (
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <View style={styles.flex}>
              <View style={styles.stateRow}>
                <View style={[styles.stateDot, { backgroundColor: busy ? "#FFB27D" : online ? "#5CD39A" : "#A3B4C6" }]} />
                <Text style={[styles.stateText, { color: busy ? "#FFB27D" : online ? "#5CD39A" : "#A3B4C6" }]}>
                  {busy ? tr("On a job") : online ? tr("Online") : tr("Offline")}
                </Text>
              </View>
              <Text style={styles.heroTitle} accessibilityRole="header">
                {busy ? tr("You are on a job") : online ? tr("You are online") : tr("You are offline")}
              </Text>
            </View>
            {!busy ? (
              <OnlineSwitch
                on={online}
                busy={toggle.isPending || availability.isPending}
                onPress={() => switchState(online ? "offline" : "online")}
              />
            ) : null}
          </View>
          <Text style={styles.heroText}>
            {busy
              ? tr("New job offers are paused until this job ends.")
              : online
                ? tr("Job offers come to you while you stay online. Your location is shared only while you are online.")
                : tr("Go online to receive job offers near you.")}
          </Text>
          {online ? (
            <Text style={styles.heroSmall}>
              {tracking.lastUploadAt
                ? `Location shared ${new Date(tracking.lastUploadAt).toLocaleTimeString()}`
                : tr("Sharing your location…")}
              {tracking.lastError ? ` · ${tracking.lastError}` : ""}
            </Text>
          ) : null}
        </View>
      ) : null}

      {ready ? (
        <>
          {tracking.stoppedReason ? <Banner tone="error" text={tracking.stoppedReason} /> : null}
          {online && tracking.lastError && !tracking.lastUploadAt ? (
            <View>
              <LocationAccessCard purpose={tr("so customers near you can find you")} onReady={() => void ensureOnlineTracking()} />
              <Button title={tr("Retry location sharing")} variant="secondary" onPress={() => void ensureOnlineTracking()} />
            </View>
          ) : null}
          {availability.error ? <Banner tone="warning" text={availability.error.message} /> : null}
          {toggle.error ? <Banner tone="error" text={offlineErrorText(toggle.error)} /> : null}
          {toggle.error instanceof LocationError && (toggle.error.kind === "denied" || toggle.error.kind === "services_off") ? (
            <LocationAccessCard purpose={tr("so customers near you can find you")} onReady={() => toggle.mutate("online")} />
          ) : null}
        </>
      ) : null}

      {paymentCards}

      {ready && online && !job.data ? (
        <>
          {quoteCards}
          {openInvitations.length === 0 ? (quoteCards.length ? null : <WaitingCard />) : (
            <Text style={styles.section} accessibilityRole="header">{tr("Job offers (")}{openInvitations.length})</Text>
          )}
          {offerStrips}
          {invitations.error ? <Banner tone="warning" text={invitations.error.message} /> : null}
        </>
      ) : null}

      {ready ? (
        <Button title={tr("Job history & ratings")} variant="secondary" onPress={() => navigation.navigate("JobHistory")} />
      ) : null}
      {ready ? <Button title={tr("Payments & UPI id")} variant="secondary" onPress={() => navigation.navigate("WorkerPayments")} /> : null}
      {ready ? <Button title={tr("My earnings")} variant="secondary" onPress={() => navigation.navigate("WorkerEarnings")} /> : null}
      {a && scheduleOn ? <Button title={`📅 ${tr("My plans")}`} variant="secondary" onPress={() => navigation.navigate("WorkerPlans")} /> : null}
      {a ? (
        <Button title={tr("My profile")} variant="secondary" onPress={() => navigation.navigate("WorkerProfile")} />
      ) : null}
      <ServicesLink expiryDate={a?.expiryDate ?? null} paymentRequired={!!a?.paymentRequired} onPress={() => navigation.navigate("MyServices")} />
      {a ? <Button title={tr("My prices")} variant="secondary" onPress={() => navigation.navigate("MyPrices")} /> : null}
      <PushStatusBanner />
    </HomeLayout>
    </>
  );
}

/** Big orange / grey switch on the navy status card. */
function OnlineSwitch({ on, busy, onPress }: { on: boolean; busy: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={tr("Online")}
      accessibilityState={{ checked: on, busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={8}
      style={[styles.switch, on ? styles.switchOn : styles.switchOff, busy && styles.dim]}
    >
      <View style={[styles.knob, on ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

/** Online and no offers yet: small rings + what happens next. */
function WaitingCard() {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.card}>
      <Svg width={64} height={64} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Circle cx={32} cy={32} r={30} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="2 5" />
        <Circle cx={32} cy={32} r={19} fill={colors.ringFill} stroke={colors.ring} strokeWidth={1.5} />
        <Circle cx={32} cy={32} r={6} fill={colors.accent} />
      </Svg>
      <View style={styles.flex}>
        <Text style={styles.cardTitle}>{tr("Waiting for job offers…")}</Text>
        <Text style={styles.cardText}>{tr("Customers up to 10 km away can reach you. A new offer rings with an alert sound.")}</Text>
      </View>
    </View>
  );
}

/** Card link to "My services & monthly fee". */
function ServicesLink({ expiryDate, paymentRequired, onPress }: { expiryDate: string | null; paymentRequired: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}>
      <View style={styles.flex}>
        <Text style={styles.cardTitle}>{tr("My services &amp; monthly fee")}</Text>
        <View style={styles.linkLine}>
          <Icon name={paymentRequired ? "clock" : "check"} size={16} color={paymentRequired ? colors.warning : colors.success} strokeWidth={2.4} />
          <Text style={styles.cardText}>
            {paymentRequired ? tr("Subscription payment pending") : expiryDate ? `Subscription active until ${expiryDate}` : tr("Choose the services you do")}
          </Text>
        </View>
      </View>
      <Icon name="chevronRight" size={20} color={colors.muted} strokeWidth={2.2} />
    </Pressable>
  );
}

function AccountCard({
  access: a,
  pay,
  paying,
  mockPay,
  mockPaying,
  payError,
  payNote
}: {
  access: WorkerAccess;
  pay: () => void;
  paying: boolean;
  mockPay: () => void;
  mockPaying: boolean;
  payError?: string;
  payNote: PayOutcome | null;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const rejected = a.verificationStatus === "REJECTED";
  const steps = [
    { label: "Profile created", state: "done" as const, tag: "Done" },
    a.paymentRequired
      ? { label: "Pay subscription", state: "now" as const, tag: `₹${a.amount}` }
      : { label: "Subscription paid", state: "done" as const, tag: a.expiryDate ? `until ${a.expiryDate}` : "Done" },
    a.isApproved
      ? { label: "Admin approval", state: "done" as const, tag: "Approved" }
      : { label: "Admin approval", state: (rejected || !a.paymentRequired ? "now" : "next") as "now" | "next", tag: rejected ? "Rejected" : "In review" },
    { label: "Go online for jobs", state: "next" as const, tag: "Next" }
  ];
  return (
    <View style={styles.account}>
      <View style={styles.accountArt}>
        <Svg width={180} height={150} style={styles.absolute} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Circle cx={90} cy={75} r={72} fill="none" stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
          <Circle cx={90} cy={75} r={48} fill={colors.ringFill} stroke={colors.ring} strokeWidth={1.5} strokeDasharray="3 7" />
        </Svg>
        <View style={styles.accountIcon}>
          <Icon name={a.paymentRequired ? "lock" : "hourglass"} size={34} color={colors.onAccent} />
        </View>
      </View>
      <Text style={styles.accountTitle} accessibilityRole="header">{stepTitle(a.nextStep)}</Text>
      <Text style={styles.accountText}>{a.message}</Text>
      {rejected ? (
        <Banner tone="error" text={`Profile rejected${a.rejectionReason ? `: ${a.rejectionReason}` : ""}.`} />
      ) : null}
      <View style={styles.stepsCard}>
        <ProgressSteps steps={steps} />
      </View>
      {a.paymentRequired ? (
        <View style={styles.payBox}>
          <Button title={`Pay ₹${a.amount}`} loading={paying} onPress={pay} />
          <Text style={styles.payHint}>{tr("UPI, card, net banking or wallet – secured by Razorpay. Your services decide the amount.")}</Text>
          {!isProductionBuild ? (
            <Button title={`Mock pay ₹${a.amount} – development`} variant="secondary" loading={mockPaying} onPress={mockPay} />
          ) : null}
        </View>
      ) : null}
      {payNote ? (
        <Banner tone={payNote.kind === "PAID" ? "success" : payNote.kind === "PENDING" ? "info" : "warning"} text={payNote.message} />
      ) : null}
      {payError ? <Banner tone="error" text={payError} /> : null}
    </View>
  );
}

function invitationErrorText(e: ApiError) {
  switch (e.code) {
    case "ASSIGNED_TO_ANOTHER_WORKER":
      return "Another worker accepted this job first.";
    case "INVITATION_EXPIRED":
      return "This offer has expired.";
    case "BOOKING_CANCELLED":
      return "The customer cancelled this request.";
    default:
      return e.message;
  }
}

function stepTitle(step: string) {
  switch (step) {
    case "PAY_SUBSCRIPTION":
      return "Pay your subscription";
    case "AWAIT_APPROVAL":
      return "Waiting for approval";
    case "READY":
      return "You are ready for jobs";
    default:
      return "Your account";
  }
}


const useStyles = makeStyles((c, dark) => ({
  flex: { flex: 1, minWidth: 0 },
  absolute: { position: "absolute" },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.6 },
  hero: {
    gap: 12,
    padding: 20,
    borderRadius: 28,
    backgroundColor: dark ? c.surfaceAlt : "#102A43",
    borderWidth: 1,
    borderColor: dark ? c.border : "#102A43"
  },
  heroTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  stateRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  stateDot: { width: 8, height: 8, borderRadius: 999 },
  stateText: { fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase" },
  heroTitle: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.6, color: "#FFFFFF" },
  heroText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: "rgba(255,255,255,0.82)" },
  heroSmall: { fontFamily: fonts.medium, fontSize: 12, color: "rgba(255,255,255,0.7)" },
  switch: { width: 64, height: 36, borderRadius: 999, padding: 4, justifyContent: "center" },
  switchOn: { backgroundColor: c.accent },
  switchOff: { backgroundColor: "rgba(255,255,255,0.22)" },
  knob: {
    width: 28,
    height: 28,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2
  },
  knobOn: { alignSelf: "flex-end" },
  knobOff: { alignSelf: "flex-start" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 22,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  cardTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  cardText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted, marginTop: 3 },
  section: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  linkCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 22,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  linkLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  account: { gap: 12 },
  accountArt: { height: 150, alignItems: "center", justifyContent: "center" },
  accountIcon: { width: 84, height: 84, borderRadius: 999, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" },
  accountTitle: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.6, color: c.text, textAlign: "center" },
  accountText: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: c.muted, textAlign: "center" },
  stepsCard: { padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  payBox: { gap: 4 },
  payHint: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted, marginVertical: 6 },
  live: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center", marginTop: 4 },
  sosRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  sosHint: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  mapSmall: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
