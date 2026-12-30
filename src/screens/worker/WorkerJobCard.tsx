import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, Linking, Platform, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import type { ApiError } from "../../api/client";
import type { WorkerJob, WorkerJobAction } from "../../api/types";
import { cancelJob, jobStep } from "../../api/worker";
import { JobDetailsViewer } from "../../components/JobDetails";
import { Icon, IconTile, ProgressSteps, serviceIcon } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { fonts, makeStyles, useTheme } from "../../theme";
import { useTrackingStatus } from "../../worker/onlineTracking";
import { JobExtrasPanel, StartDeadlineBanner } from "./JobExtrasPanel";
import { JobPricePanel } from "./JobPricePanel";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { money } from "../../components/PriceLock";
import { MapArt } from "../customer/customerUi";
import { StepBar, type StepItem } from "../../components/StepBar";
import { tr } from "../../i18n";

const STEP_BUTTONS: Record<WorkerJobAction, { title: string; confirm?: string }> = {
  ON_THE_WAY: { title: "I'm on my way" },
  ARRIVED: { title: "I have arrived" },
  START: { title: "Start work" },
  COMPLETE: { title: "Complete job", confirm: "Mark this job as completed? Do this only when the work is finished." }
};

/** Lifecycle statuses in order; a step is done once the job reached its status. */
const LIFECYCLE = ["AWAITING_CUSTOMER_LOCATION_CONSENT", "LOCATION_SHARED", "WORKER_ON_THE_WAY", "WORKER_ARRIVED", "IN_PROGRESS", "COMPLETED"];
const STEP_LABELS = ["Job accepted", "Customer shared the location", "On the way", "Arrived", "Work started", "Completed"];

function jobSteps(lifecycleStatus: string) {
  const reached = Math.max(0, LIFECYCLE.indexOf(lifecycleStatus));
  return STEP_LABELS.map((label, i) => ({
    label,
    state: i <= reached ? ("done" as const) : i === reached + 1 ? ("now" as const) : ("next" as const)
  }));
}

const CANCEL_REASONS = ["Vehicle problem", "Personal emergency", "Customer not reachable", "Location too far"];

/**
 * The worker's current job: customer, shared work location with turn-by-turn navigation (Google Maps app),
 * and the job steps the server allows now (allowedActions): On the way → Arrived → Start → Complete.
 */
export function WorkerJobCard({ job, fetchedAt }: { job: WorkerJob; fetchedAt: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const myPosition = useTrackingStatus((s) => s.lastPosition);
  const [cancelOpen, setCancelOpen] = useState(false);

  const done = (j: WorkerJob | null) => {
    queryClient.setQueryData(["worker", "job"], j && j.jobStatus !== "COMPLETED" && j.jobStatus !== "CANCELLED" ? j : null);
    void queryClient.invalidateQueries({ queryKey: ["worker"] });
  };

  const step = useMutation<WorkerJob, ApiError, WorkerJobAction>({
    mutationFn: (action) => jobStep(job.requestId, action),
    onSuccess: (j, action) => {
      done(j);
      if (action === "COMPLETE") Alert.alert("Job completed", "Well done! You are available for new jobs again.");
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: ["worker", "job"] })
  });

  const cancel = useMutation<WorkerJob, ApiError, string>({
    mutationFn: (reason) => cancelJob(job.requestId, reason),
    onSuccess: () => {
      setCancelOpen(false);
      done(null);
      Alert.alert("Job dropped", "The customer's request is being sent to other workers.");
    }
  });

  const loc = job.customerLocation;
  const steps = (Object.keys(STEP_BUTTONS) as WorkerJobAction[]).filter((a) => job.allowedActions.includes(a));
  const canCancel = job.allowedActions.includes("CANCEL_JOB");

  const run = (action: WorkerJobAction) => {
    const confirm = STEP_BUTTONS[action].confirm;
    if (!confirm) return step.mutate(action);
    Alert.alert(STEP_BUTTONS[action].title, confirm, [
      { text: "Not yet", style: "cancel" },
      { text: "Yes", onPress: () => step.mutate(action) }
    ]);
  };

  const navigate = () => {
    if (!loc) return;
    // Opens the Google Maps app with turn-by-turn directions (no API key needed).
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}&travelmode=two-wheeler`);
  };

  const distanceKm = loc && myPosition ? straightKm(myPosition, loc) : null;

  return (
    <View style={styles.wrap}>
      <View style={styles.customer}>
        <IconTile name={serviceIcon(job.categoryName)} size={48} iconSize={24} />
        <View style={styles.flex}>
          <Text style={styles.title} accessibilityRole="header">
            {job.categoryName}{job.customerName ? ` · ${job.customerName}` : ""}
          </Text>
          {job.notes ? <Text style={styles.noteLine} numberOfLines={1}>“{job.notes}”</Text> : <Text style={styles.noteLine}>{tr("Current job")}</Text>}
        </View>
        {job.customerMobile ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Call ${job.customerName ?? tr("the customer")}, ${job.customerMobile}`}
            onPress={() => void Linking.openURL(`tel:${job.customerMobile}`)}
            style={({ pressed }) => [styles.call, pressed && styles.pressed]}
          >
            <Icon name="phone" size={19} color={colors.text} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </View>

      <JobDetailsViewer details={job.jobDetails} compact />
      {job.price ? <JobPricePanel job={job} onDone={done} /> : null}
      {job.price ? <JobExtrasPanel job={job} onDone={done} /> : null}

      {loc ? (
        <View style={styles.mapCard}>
          {mapsEnabled ? <JobMap target={loc} me={myPosition} /> : null}
          {distanceKm !== null ? (
            <Text style={styles.distance}>
              {tr("About")}{" "}{(distanceKm * 1.4).toFixed(1)} {tr("km by road · ~")}{Math.max(1, Math.ceil(((distanceKm * 1.4) / 20) * 60))} {tr("min")}</Text>
          ) : null}
          <Pressable accessibilityRole="button" onPress={navigate} style={({ pressed }) => [styles.navigate, pressed && styles.pressed]}>
            <Icon name="navigate" size={19} color={colors.onInverse} strokeWidth={2.2} />
            <Text style={styles.navigateText}>{tr("Navigate with Google Maps")}</Text>
          </Pressable>
        </View>
      ) : (
        <Banner tone="warning" text={tr("Waiting for the customer to share the work location. You can call them meanwhile.")} />
      )}

      <ProgressSteps steps={jobSteps(job.lifecycleStatus)} />

      <StartDeadlineBanner job={job} fetchedAt={fetchedAt} />
      {step.error ? <Banner tone="error" text={step.error.message} /> : null}
      {steps.map((a) => (
        <Pressable
          key={a}
          accessibilityRole="button"
          accessibilityState={{ busy: step.isPending && step.variables === a }}
          disabled={step.isPending || cancel.isPending}
          onPress={() => run(a)}
          style={({ pressed }) => [styles.stepBtn, (step.isPending || cancel.isPending) && styles.dim, pressed && styles.pressed]}
        >
          <Icon name={a === "ARRIVED" ? "pin" : a === "COMPLETE" ? "check" : a === "START" ? "wrench" : "navigate"} size={22} color={colors.onAccent} strokeWidth={2.4} />
          <Text style={styles.stepText}>{step.isPending && step.variables === a ? tr("Saving…") : STEP_BUTTONS[a].title}</Text>
        </Pressable>
      ))}

      {canCancel && !cancelOpen ? (
        <Button title={tr("I can’t do this job")} variant="link" onPress={() => setCancelOpen(true)} style={styles.cantDo} />
      ) : null}
      {canCancel && cancelOpen ? (
        <View style={styles.cancelBox}>
          <Text style={styles.cancelTitle}>
            {tr("Why can't you do this job? The customer gets another worker automatically.")}
          </Text>
          {CANCEL_REASONS.map((r) => (
            <Pressable
              key={r}
              accessibilityRole="button"
              disabled={cancel.isPending}
              onPress={() => cancel.mutate(r)}
              style={({ pressed }) => [styles.reason, pressed && styles.reasonPressed]}
            >
              <Text style={styles.reasonText}>{r}</Text>
            </Pressable>
          ))}
          {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}
          <Button title={tr("Keep the job")} variant="link" onPress={() => setCancelOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}

function JobMap({
  target,
  me,
  full = false
}: {
  target: { latitude: number; longitude: number };
  me: { latitude: number; longitude: number } | null;
  full?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const points = me ? [target, me] : [target];
  const lat = points.reduce((a, p) => a + p.latitude, 0) / points.length;
  const lng = points.reduce((a, p) => a + p.longitude, 0) / points.length;
  const span = me ? Math.max(Math.abs(target.latitude - me.latitude), Math.abs(target.longitude - me.longitude)) * 2.5 : 0;
  const delta = Math.max(0.01, span);
  // Full screen: the bottom sheet covers the lower half, so centre a little lower and zoom out a bit.
  const centre = full ? { latitude: lat - delta * 0.35, longitude: lng } : { latitude: lat, longitude: lng };
  const zoom = full ? delta * 1.8 : delta;

  return (
    <View style={full ? styles.mapFull : styles.mapWrap}>
      <MapView
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        region={{ ...centre, latitudeDelta: zoom, longitudeDelta: zoom }}
        toolbarEnabled={false}
        rotateEnabled={false}
        showsUserLocation
      >
        <Marker coordinate={target} title={tr("Customer")} pinColor={colors.accent} />
      </MapView>
    </View>
  );
}

function straightKm(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}


const TRIP_LABELS = ["Accepted", "Place", "On way", "Arrived", "Working", "Done"];
const TRIP_TITLES = ["You took the job", "Customer shared the place", "On the way", "Arrived", "Work started", "Job done"];
type JobPopup = null | "more" | "details" | "price" | "extras" | "cancel" | "complete";

/**
 * The worker's current job on one screen (no scrolling): the map behind, one sheet at the bottom with the status,
 * 📞 / Navigate / ⋯ More and ONE big next-step button. Price, bills, "job is different", details and "I can't do this
 * job" open as popups. "Complete" asks in a popup too.
 */
export function WorkerJobScreen({ job, fetchedAt, sos }: { job: WorkerJob; fetchedAt: number; sos: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const queryClient = useQueryClient();
  const myPosition = useTrackingStatus((s) => s.lastPosition);
  const [popup, setPopup] = useState<JobPopup>(null);

  const done = (j: WorkerJob | null) => {
    queryClient.setQueryData(["worker", "job"], j && j.jobStatus !== "COMPLETED" && j.jobStatus !== "CANCELLED" ? j : null);
    void queryClient.invalidateQueries({ queryKey: ["worker"] });
  };
  const step = useMutation<WorkerJob, ApiError, WorkerJobAction>({
    mutationFn: (action) => jobStep(job.requestId, action),
    onSuccess: (j) => { setPopup(null); done(j); },
    onError: () => void queryClient.invalidateQueries({ queryKey: ["worker", "job"] })
  });
  const cancel = useMutation<WorkerJob, ApiError, string>({
    mutationFn: (reason) => cancelJob(job.requestId, reason),
    onSuccess: () => {
      setPopup(null);
      done(null);
      Alert.alert("Job dropped", "The customer's request is being sent to other workers.");
    }
  });

  const loc = job.customerLocation;
  const next = (Object.keys(STEP_BUTTONS) as WorkerJobAction[]).find((a) => job.allowedActions.includes(a)) ?? null;
  const canCancel = job.allowedActions.includes("CANCEL_JOB");
  // The bar shows the step the job is in now (same as the title): Place until the worker sets off, then On way …
  const reached = Math.max(0, LIFECYCLE.indexOf(job.lifecycleStatus));
  const current = Math.max(1, reached);
  const stepTimes = [job.acceptedAt, job.customerLocation?.sharedAt ?? null, job.onTheWayAt, job.arrivedAt, job.startedAt, job.completedAt];
  const steps: StepItem[] = TRIP_LABELS.map((label, i) => ({ label, title: TRIP_TITLES[i], at: stepTimes[i] ?? null }));
  const p = job.price;
  const priceNeeded = !!p && (!!p.needsPrice || !!p.pendingChange);
  const hasExtras = !!p && (p.canAddMaterialBill || p.canReportScope || (p.materialBills ?? []).length > 0 || p.scopeReport?.status === "OPEN");
  const distanceKm = loc && myPosition ? straightKm(myPosition, loc) * 1.4 : null;
  const firstName = job.customerName?.split(/\s+/)[0] ?? tr("the customer");
  const amount = p?.totalToPay ?? p?.agreedAmount ?? null;

  const navigate = () => {
    if (!loc) return;
    void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${loc.latitude},${loc.longitude}&travelmode=two-wheeler`);
  };
  const run = (action: WorkerJobAction) => (action === "COMPLETE" ? setPopup("complete") : step.mutate(action));

  const headline = !loc ? `${tr("Waiting for")} ${firstName} ${tr("to share the place")}`
    : job.lifecycleStatus === "LOCATION_SHARED" ? `${tr("Set off to")} ${firstName}`
    : job.lifecycleStatus === "WORKER_ON_THE_WAY" ? `${tr("Going to")} ${firstName}`
    : job.lifecycleStatus === "WORKER_ARRIVED" ? tr("You have arrived")
    : job.lifecycleStatus === "IN_PROGRESS" ? tr("Work in progress") : tr("Current job");

  return (
    <View style={styles.tripRoot}>
      {loc && mapsEnabled ? <JobMap full target={loc} me={myPosition} /> : (
        <View style={styles.mapFull}><MapArt width={width} height={height} /></View>
      )}

      <View style={[styles.tripTop, { top: insets.top + 10 }]} pointerEvents="box-none">
        <View style={styles.tripTitle}><Text style={styles.tripTitleText} numberOfLines={1}>{tr("Job")} #{job.bookingId}{amount != null ? ` · ${money(amount)}` : ""}</Text></View>
        <View>{sos}</View>
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.grip} />
        <StepBar steps={steps} current={current} subheading={`#${job.bookingId} · ${job.categoryName}${amount != null ? ` · ${money(amount)}` : ""}`} />

        <View style={styles.statusRow}>
          <View style={styles.flex}>
            <Text style={styles.status} numberOfLines={2}>{headline}</Text>
            <Text style={styles.noteLine} numberOfLines={1}>{job.categoryName}{job.notes ? ` · ${job.notes}` : ""}</Text>
          </View>
          {distanceKm !== null && job.lifecycleStatus !== "IN_PROGRESS" ? (
            <View style={styles.eta}>
              <Text style={styles.etaValue}>{distanceKm.toFixed(1)}</Text>
              <Text style={styles.etaLabel}>km · ~{Math.max(1, Math.ceil((distanceKm / 20) * 60))} {tr("min")}</Text>
            </View>
          ) : null}
        </View>

        <StartPill job={job} fetchedAt={fetchedAt} />
        {priceNeeded ? (
          <Pressable accessibilityRole="button" onPress={() => setPopup("price")} style={({ pressed }) => [styles.attention, pressed && styles.pressed]}>
            <Text style={styles.attentionText}>₹ {p?.needsPrice ? tr("Tell the customer your price") : tr("Price change waiting for the customer")} ›</Text>
          </Pressable>
        ) : null}

        <View style={styles.actions}>
          {job.customerMobile ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${tr("Call")} ${job.customerName ?? ""}`} onPress={() => void Linking.openURL(`tel:${job.customerMobile}`)}
              style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
              <Text style={styles.actionText}>📞 {tr("Call")}</Text>
            </Pressable>
          ) : null}
          {loc ? (
            <Pressable accessibilityRole="button" onPress={navigate} style={({ pressed }) => [styles.action, styles.actionWide, pressed && styles.pressed]}>
              <Text style={styles.actionText}>↗ {tr("Navigate")}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => setPopup("more")} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={styles.actionText}>⋯ {tr("More")}</Text>
          </Pressable>
        </View>

        {step.error ? <Banner tone="error" text={step.error.message} /> : null}
        {next ? (
          <Pressable accessibilityRole="button" accessibilityState={{ busy: step.isPending }} disabled={step.isPending || cancel.isPending} onPress={() => run(next)}
            style={({ pressed }) => [styles.bigStep, (step.isPending || cancel.isPending) && styles.dim, pressed && styles.pressed]}>
            <Icon name={next === "ARRIVED" ? "pin" : next === "COMPLETE" ? "check" : next === "START" ? "wrench" : "navigate"} size={22} color={colors.onAccent} strokeWidth={2.4} />
            <Text style={styles.bigStepText}>{step.isPending ? tr("Saving…") : tr(STEP_BUTTONS[next].title)}</Text>
          </Pressable>
        ) : null}

        <View style={styles.chipsRow}>
          <Text style={[styles.chip, loc ? styles.chipOk : styles.chipWait]} numberOfLines={1}>📍 {loc ? tr("Place shared ✓") : tr("Place not shared yet")}</Text>

        </View>
      </View>

      {popup === "more" ? (
        <ActionPopup kind="menu" onClose={() => setPopup(null)} accessibilityLabel={tr("More")}>
          <Text style={styles.popupTitle}>{tr("More")}</Text>
          <View style={styles.tiles}>
            <Tile icon="🧭" title={tr("Job details")} sub={tr("Notes, photos, voice")} onPress={() => setPopup("details")} />
            {p ? <Tile icon="₹" title={tr("Price")} sub={p.pendingChange ? tr("Change waiting") : tr("See or change the price")} onPress={() => setPopup("price")} /> : null}
            {hasExtras ? <Tile icon="🧾" title={tr("Bills & job is different")} sub={tr("Bill photo, amount, reason")} onPress={() => setPopup("extras")} /> : null}
            {canCancel ? <Tile icon="⚠" title={tr("I can’t do this job")} sub={tr("Another worker gets it")} danger onPress={() => setPopup("cancel")} /> : null}
          </View>
        </ActionPopup>
      ) : null}
      {popup === "details" ? (
        <ActionPopup kind="menu" onClose={() => setPopup(null)} accessibilityLabel={tr("Job details")}>
          <JobDetailsViewer details={job.jobDetails} />
        </ActionPopup>
      ) : null}
      {popup === "price" && p ? (
        <ActionPopup kind="price" onClose={() => setPopup(null)} accessibilityLabel={tr("Price")}>
          <JobPricePanel job={job} onDone={(j) => { done(j); setPopup(null); }} />
        </ActionPopup>
      ) : null}
      {popup === "extras" && p ? (
        <ActionPopup kind="price" onClose={() => setPopup(null)} accessibilityLabel={tr("Bills & job is different")}>
          <JobExtrasPanel job={job} onDone={(j) => { done(j); }} />
        </ActionPopup>
      ) : null}
      {popup === "cancel" ? (
        <ActionPopup kind="urgent" onClose={() => setPopup(null)} accessibilityLabel={tr("I can’t do this job")}>
          <Text style={styles.cancelTitle}>{tr("Why can't you do this job? The customer gets another worker automatically.")}</Text>
          {CANCEL_REASONS.map((r) => (
            <Pressable key={r} accessibilityRole="button" disabled={cancel.isPending} onPress={() => cancel.mutate(r)}
              style={({ pressed }) => [styles.reason, pressed && styles.reasonPressed]}>
              <Text style={styles.reasonText}>{tr(r)}</Text>
            </Pressable>
          ))}
          {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}
        </ActionPopup>
      ) : null}
      {popup === "complete" ? (
        <ActionPopup kind="done" onClose={() => setPopup(null)} accessibilityLabel={tr("Is the job done?")}>
          <Text style={styles.popupTitle}>{tr("Is the job done?")}</Text>
          <Text style={styles.popupSub}>{job.customerName ?? ""} · {job.categoryName} · #{job.bookingId}</Text>
          {amount != null ? (
            <View style={styles.amountBox}>
              <Text style={styles.noteLine}>{firstName} {tr("pays you directly")}</Text>
              <Text style={styles.bigAmount}>{money(amount)}</Text>
            </View>
          ) : null}
          {step.error ? <Banner tone="error" text={step.error.message} /> : null}
          <PopupButton tone="go" title={`✓ ${tr("Yes, the job is done")}`} loading={step.isPending} onPress={() => step.mutate("COMPLETE")} height={60} />
          <Text style={styles.popupSub}>{tr("Next you say how you were paid – cash or UPI.")}</Text>
        </ActionPopup>
      ) : null}
    </View>
  );
}

/** "⏱ 2:57 · to set off" – the start deadline as one small pill (the strike rule is in the job alert screen). */
function StartPill({ job, fetchedAt }: { job: WorkerJob; fetchedAt: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const deadline = job.startSecondsLeft != null ? fetchedAt + job.startSecondsLeft * 1000 : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  if (deadline === null || !job.allowedActions.includes("ON_THE_WAY")) return null;
  const left = Math.max(0, Math.ceil((deadline - now) / 1000));
  const low = left <= 60;
  return (
    <View style={[styles.pill, { backgroundColor: low ? colors.errorBg : colors.warningBg }]} accessible accessibilityRole="timer"
      accessibilityLabel={left > 0 ? `Tap I'm on my way within ${left} seconds, or the job goes to another worker` : tr("Time is over")}>
      <Text style={[styles.pillText, { color: low ? colors.danger : colors.warning }]}>
        ⏱ {left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} · ${tr("to set off")}` : tr("Time is over")}
      </Text>
    </View>
  );
}

function Tile({ icon, title, sub, onPress, danger = false }: { icon: string; title: string; sub: string; onPress: () => void; danger?: boolean }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
      <View style={[styles.tileIcon, danger && styles.tileIconDanger]}><Text style={styles.tileIconText}>{icon}</Text></View>
      <Text style={styles.tileTitle}>{title}</Text>
      <Text style={styles.tileSub}>{sub}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.6 },
  wrap: { gap: 14 },
  tripRoot: { flex: 1, backgroundColor: c.background },
  mapFull: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  tripTop: { position: "absolute", left: 12, right: 12, flexDirection: "row", alignItems: "center", gap: 8 },
  tripTitle: {
    flex: 1, minHeight: 44, paddingHorizontal: 16, borderRadius: 999, justifyContent: "center", backgroundColor: c.surface,
    shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 5
  },
  tripTitleText: { fontFamily: fonts.extrabold, fontSize: 15.5, color: c.text },
  sheet: {
    position: "absolute", left: 0, right: 0, bottom: 0, gap: 10, paddingTop: 10, paddingHorizontal: 18, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: -6 }, elevation: 14
  },
  grip: { alignSelf: "center", width: 40, height: 5, borderRadius: 999, backgroundColor: c.border },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 999 },
  barLabel: { flex: 1, textAlign: "center", fontFamily: fonts.bold, fontSize: 9.5, color: c.muted, marginTop: -5 },
  barLabelNow: { color: c.text, fontFamily: fonts.extrabold },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  status: { fontFamily: fonts.extrabold, fontSize: 19, lineHeight: 24, color: c.text },
  eta: { alignItems: "flex-end" },
  etaValue: { fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 28, color: c.text },
  etaLabel: { fontFamily: fonts.medium, fontSize: 11.5, color: c.muted },
  attention: { minHeight: 44, paddingHorizontal: 14, borderRadius: 14, justifyContent: "center", backgroundColor: c.chipBg },
  attentionText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.chipInk },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt },
  actionWide: { flex: 1.3 },
  actionText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  bigStep: { height: 62, borderRadius: 20, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", backgroundColor: c.accent },
  bigStepText: { fontFamily: fonts.extrabold, fontSize: 19, color: c.onAccent },
  chipsRow: { flexDirection: "row", gap: 8 },
  chip: { flex: 1, overflow: "hidden", textAlign: "center", paddingVertical: 9, borderRadius: 12, fontFamily: fonts.extrabold, fontSize: 12.5 },
  chipOk: { color: c.success, backgroundColor: c.successBg },
  chipWait: { color: c.warning, backgroundColor: c.warningBg },
  chipPlain: { color: c.text, backgroundColor: c.surfaceAlt },
  popupTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text, textAlign: "center" },
  popupSub: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
  amountBox: { alignItems: "center", padding: 14, borderRadius: 18, backgroundColor: c.surfaceAlt },
  bigAmount: { fontFamily: fonts.extrabold, fontSize: 38, color: c.text },
  pill: { alignSelf: "flex-start", minHeight: 32, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center" },
  pillText: { fontFamily: fonts.extrabold, fontSize: 13 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { width: "47.5%", minHeight: 104, padding: 12, gap: 6, borderRadius: 18, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  tileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  tileIconDanger: { backgroundColor: c.errorBg },
  tileIconText: { fontSize: 19, fontFamily: fonts.extrabold, color: c.text },
  tileTitle: { fontFamily: fonts.extrabold, fontSize: 14, lineHeight: 18, color: c.text },
  tileSub: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 15, color: c.muted },
  customer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 22,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  noteLine: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, marginTop: 2 },
  call: {
    width: 46,
    height: 46,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  mapCard: { gap: 10, padding: 10, borderRadius: 24, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  mapWrap: { height: 200, borderRadius: 18, overflow: "hidden" },
  map: { flex: 1 },
  distance: { fontFamily: fonts.semibold, fontSize: 14, color: c.text, textAlign: "center" },
  navigate: {
    height: 50,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.inverse
  },
  navigateText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.onInverse },
  stepBtn: {
    height: 60,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.accent
  },
  stepText: { fontFamily: fonts.extrabold, fontSize: 18, color: c.onAccent },
  cantDo: { alignSelf: "center" },
  cancelBox: { gap: 8, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cancelTitle: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: c.text, marginBottom: 4 },
  reason: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface
  },
  reasonPressed: { backgroundColor: c.errorBg },
  reasonText: { fontFamily: fonts.bold, fontSize: 15, color: c.danger }
}));
