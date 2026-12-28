import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Linking, Platform, Pressable, Text, View } from "react-native";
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
          {job.notes ? <Text style={styles.noteLine} numberOfLines={1}>“{job.notes}”</Text> : <Text style={styles.noteLine}>Current job</Text>}
        </View>
        {job.customerMobile ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Call ${job.customerName ?? "the customer"}, ${job.customerMobile}`}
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
              About {(distanceKm * 1.4).toFixed(1)} km by road · ~{Math.max(1, Math.ceil(((distanceKm * 1.4) / 20) * 60))} min
            </Text>
          ) : null}
          <Pressable accessibilityRole="button" onPress={navigate} style={({ pressed }) => [styles.navigate, pressed && styles.pressed]}>
            <Icon name="navigate" size={19} color={colors.onInverse} strokeWidth={2.2} />
            <Text style={styles.navigateText}>Navigate with Google Maps</Text>
          </Pressable>
        </View>
      ) : (
        <Banner tone="warning" text="Waiting for the customer to share the work location. You can call them meanwhile." />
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
          <Text style={styles.stepText}>{step.isPending && step.variables === a ? "Saving…" : STEP_BUTTONS[a].title}</Text>
        </Pressable>
      ))}

      {canCancel && !cancelOpen ? (
        <Button title="I can’t do this job" variant="link" onPress={() => setCancelOpen(true)} style={styles.cantDo} />
      ) : null}
      {canCancel && cancelOpen ? (
        <View style={styles.cancelBox}>
          <Text style={styles.cancelTitle}>
            {"Why can't you do this job? The customer gets another worker automatically."}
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
          <Button title="Keep the job" variant="link" onPress={() => setCancelOpen(false)} />
        </View>
      ) : null}
    </View>
  );
}

function JobMap({
  target,
  me
}: {
  target: { latitude: number; longitude: number };
  me: { latitude: number; longitude: number } | null;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const points = me ? [target, me] : [target];
  const lat = points.reduce((a, p) => a + p.latitude, 0) / points.length;
  const lng = points.reduce((a, p) => a + p.longitude, 0) / points.length;
  const span = me ? Math.max(Math.abs(target.latitude - me.latitude), Math.abs(target.longitude - me.longitude)) * 2.5 : 0;
  const delta = Math.max(0.01, span);

  return (
    <View style={styles.mapWrap}>
      <MapView
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        region={{ latitude: lat, longitude: lng, latitudeDelta: delta, longitudeDelta: delta }}
        toolbarEnabled={false}
        rotateEnabled={false}
        showsUserLocation
      >
        <Marker coordinate={target} title="Customer" pinColor={colors.accent} />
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


const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.88 },
  dim: { opacity: 0.6 },
  wrap: { gap: 14 },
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
