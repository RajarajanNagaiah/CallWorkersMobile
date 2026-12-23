import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, StyleSheet, Text, Vibration } from "react-native";

import { ApiError } from "../../api/client";
import { devMockPay, getWorkerAccess, getWorkerProfile } from "../../api/profile";
import type {
  AcceptInvitationResponse,
  AssignmentConfirmedEvent,
  InvitationClosedEvent,
  InvitationReceivedEvent,
  WorkerAccess,
  WorkerAvailability,
  WorkerInvitation,
  WorkerJob,
  WorkerProfile
} from "../../api/types";
import { acceptInvitation, declineInvitation, getActiveJob, getAvailability, getOpenInvitations } from "../../api/worker";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Banner, Button, Card, Loading, Subtitle, Title } from "../../components/ui";
import { unregisterForPush } from "../../notifications/push";
import { isProductionBuild } from "../../config/env";
import { paySubscription, type PayOutcome } from "../../payments/checkout";
import { Screen } from "../../components/Screen";
import type { WorkerStackParamList } from "../../navigation/types";
import { useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { useAuthStore } from "../../store/authStore";
import { colors, spacing } from "../../theme";
import {
  ensureOnlineTracking,
  goOffline,
  goOnline,
  isBusyStatus,
  isOnlineStatus,
  offlineErrorText
} from "../../worker/goOnline";
import { isOnlineTracking, setTrackingMode, stopOnlineTracking, useTrackingStatus } from "../../worker/onlineTracking";
import { InvitationCard } from "./InvitationCard";
import { WorkerJobCard } from "./WorkerJobCard";

type Props = NativeStackScreenProps<WorkerStackParamList, "WorkerHome">;

const INVITATIONS_KEY = ["worker", "invitations"] as const;
const JOB_KEY = ["worker", "job"] as const;
const AVAILABILITY_KEY = ["worker", "availability"] as const;

/**
 * Worker start screen: account state, Online/Offline, incoming job invitations (Accept/Decline) and the current job.
 * The server decides everything (eligibility, first acceptance wins); the app only shows and asks.
 * Invitations arrive by SignalR (instant) and by polling every 4 s while online (safety net).
 */
export function WorkerHomeScreen({ navigation }: Props) {
  const queryClient = useQueryClient();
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

  const job = useQuery<WorkerJob | null, ApiError>({
    queryKey: JOB_KEY,
    queryFn: getActiveJob,
    enabled: ready,
    refetchInterval: online ? 15_000 : false
  });

  const invitations = useQuery<WorkerInvitation[], ApiError>({
    queryKey: INVITATIONS_KEY,
    queryFn: getOpenInvitations,
    enabled: ready && online && !job.data,
    refetchInterval: 4_000
  });

  useEffect(() => {
    if (access.data) setWorkerAccess(access.data);
  }, [access.data, setWorkerAccess]);

  const refreshWork = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: INVITATIONS_KEY });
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

  const toggle = useMutation<WorkerAvailability, Error, "online" | "offline">({
    mutationFn: (to) => (to === "online" ? goOnline() : goOffline()),
    onSuccess: (a) => {
      queryClient.setQueryData(AVAILABILITY_KEY, a);
      refreshWork();
    }
  });

  const [action, setAction] = useState<{ id: number; kind: "accept" | "decline" } | null>(null);
  const [cardErrors, setCardErrors] = useState<Record<number, string>>({});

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

  if (access.isPending) return <Loading text="Checking your account…" />;
  const a = access.data;
  const refreshing = access.isRefetching || profile.isRefetching;
  const openInvitations = invitations.data ?? [];

  return (
    <Screen
      refreshing={refreshing}
      onRefresh={() => {
        void access.refetch();
        void profile.refetch();
        refreshWork();
      }}
    >
      <Title>Hello{profile.data?.fullName ? `, ${profile.data.fullName}` : ""}</Title>
      <Subtitle>+91 {profile.data?.mobileNumber ?? useAuthStore.getState().session?.mobileNumber}</Subtitle>

      {access.error ? <Banner tone="error" text={access.error.message} /> : null}

      {a && !ready ? <AccountCard
          access={a}
          pay={() => pay.mutate()}
          paying={pay.isPending}
          mockPay={() => mockPay.mutate()}
          mockPaying={mockPay.isPending}
          payError={pay.error?.message ?? mockPay.error?.message}
          payNote={payNote}
        /> : null}

      {ready ? (
        <Card>
          <Title>{busy ? "On a job" : online ? "You are online" : "You are offline"}</Title>
          <Subtitle>
            {busy
              ? "New job offers are paused until this job ends."
              : online
                ? "Nearby customers can find you. Keep the app open to see job offers."
                : "Go online to receive job offers near you."}
          </Subtitle>
          {online ? (
            <Text style={styles.small}>
              {tracking.lastUploadAt
                ? `Location shared ${new Date(tracking.lastUploadAt).toLocaleTimeString()}`
                : "Sharing your location…"}
              {tracking.lastError ? ` · ${tracking.lastError}` : ""}
            </Text>
          ) : null}
          {a?.expiryDate ? <Text style={styles.small}>Subscription active until {a.expiryDate}.</Text> : null}
          {tracking.stoppedReason ? <Banner tone="error" text={tracking.stoppedReason} /> : null}
          {online && tracking.lastError && !tracking.lastUploadAt ? (
            <>
              <Button title="Retry location sharing" variant="secondary" onPress={() => void ensureOnlineTracking()} />
              <Button title="Open app settings" variant="link" onPress={() => void Linking.openSettings()} />
            </>
          ) : null}
          {availability.error ? <Banner tone="warning" text={availability.error.message} /> : null}
          {toggle.error ? <Banner tone="error" text={offlineErrorText(toggle.error)} /> : null}
          {toggle.error?.message.includes("Settings") ? (
            <Button title="Open app settings" variant="link" onPress={() => void Linking.openSettings()} />
          ) : null}
          {!busy ? (
            <Button
              title={online ? "Go offline" : "Go online"}
              variant={online ? "secondary" : "primary"}
              loading={toggle.isPending || availability.isPending}
              onPress={() => toggle.mutate(online ? "offline" : "online")}
            />
          ) : null}
        </Card>
      ) : null}

      {job.data ? <WorkerJobCard job={job.data} /> : null}

      {ready && online && !job.data ? (
        <>
          <Text style={styles.section}>
            Job offers {openInvitations.length ? `(${openInvitations.length})` : ""}
          </Text>
          {openInvitations.length === 0 ? <Text style={styles.small}>Waiting for job offers near you…</Text> : null}
          {openInvitations.map((inv) => (
            <InvitationCard
              key={inv.invitationId}
              invitation={inv}
              fetchedAt={invitations.dataUpdatedAt}
              busy={action?.id === inv.invitationId ? action.kind : null}
              disabled={answer.isPending}
              error={cardErrors[inv.invitationId] ?? null}
              onAccept={() => answer.mutate({ id: inv.invitationId, kind: "accept" })}
              onDecline={() => answer.mutate({ id: inv.invitationId, kind: "decline" })}
            />
          ))}
          {invitations.error ? <Banner tone="warning" text={invitations.error.message} /> : null}
        </>
      ) : null}

      <PushStatusBanner />
      <Button
        title="My services & monthly fee"
        variant="secondary"
        onPress={() => navigation.navigate("MyServices")}
        style={styles.logout}
      />
      <Button title="Log out" variant="link" onPress={() => void logout()} />
      {ready ? <Text style={styles.live}>{live === "connected" ? "● Live updates on" : "○ Live updates connecting…"}</Text> : null}
    </Screen>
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
  return (
    <Card>
      <Title>{stepTitle(a.nextStep)}</Title>
      <Subtitle>{a.message}</Subtitle>
      <Banner
        tone={a.paymentRequired ? "warning" : "success"}
        text={
          a.paymentRequired
            ? `Subscription ${a.subscriptionStatus.toLowerCase()}: pay ₹${a.amount} to continue.`
            : `Subscription active until ${a.expiryDate ?? "—"}.`
        }
      />
      <Banner
        tone={a.isApproved ? "success" : a.verificationStatus === "REJECTED" ? "error" : "info"}
        text={
          a.isApproved
            ? "Profile verified by admin."
            : a.verificationStatus === "REJECTED"
              ? `Profile rejected${a.rejectionReason ? `: ${a.rejectionReason}` : ""}.`
              : "Waiting for admin verification."
        }
      />
      {a.paymentRequired ? (
        <>
          <Button title={`Pay ₹${a.amount}`} loading={paying} onPress={pay} />
          <Subtitle>UPI, card, net banking or wallet – secured by Razorpay. Your services decide the amount.</Subtitle>
          {!isProductionBuild ? (
            <Button title={`Mock pay ₹${a.amount} – development`} variant="secondary" loading={mockPaying} onPress={mockPay} />
          ) : null}
        </>
      ) : null}
      {payNote ? (
        <Banner tone={payNote.kind === "PAID" ? "success" : payNote.kind === "PENDING" ? "info" : "warning"} text={payNote.message} />
      ) : null}
      {payError ? <Banner tone="error" text={payError} /> : null}
    </Card>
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


const styles = StyleSheet.create({
  small: { fontSize: 13, color: colors.muted, marginBottom: spacing.sm },
  section: { fontSize: 15, fontWeight: "700", color: colors.text, marginBottom: spacing.sm, marginTop: spacing.sm },
  jobCard: { borderColor: colors.success, borderWidth: 2 },
  jobCategory: { fontSize: 18, fontWeight: "700", color: colors.text, marginBottom: spacing.xs },
  jobLine: { fontSize: 15, color: colors.text, marginBottom: spacing.xs },
  logout: { marginTop: spacing.md },
  live: { fontSize: 12, color: colors.muted, textAlign: "center", marginTop: spacing.sm }
});
