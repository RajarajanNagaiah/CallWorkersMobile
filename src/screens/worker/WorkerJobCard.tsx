import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import type { ApiError } from "../../api/client";
import type { WorkerJob, WorkerJobAction } from "../../api/types";
import { cancelJob, jobStep } from "../../api/worker";
import { Banner, Button, Card, Title } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { colors, radius, spacing } from "../../theme";
import { useTrackingStatus } from "../../worker/onlineTracking";

const STEP_BUTTONS: Record<WorkerJobAction, { title: string; confirm?: string }> = {
  ON_THE_WAY: { title: "I'm on my way" },
  ARRIVED: { title: "I have arrived" },
  START: { title: "Start work" },
  COMPLETE: { title: "Complete job", confirm: "Mark this job as completed? Do this only when the work is finished." }
};

const CANCEL_REASONS = ["Vehicle problem", "Personal emergency", "Customer not reachable", "Location too far"];

/**
 * The worker's current job: customer, shared work location with turn-by-turn navigation (Google Maps app),
 * and the job steps the server allows now (allowedActions): On the way → Arrived → Start → Complete.
 */
export function WorkerJobCard({ job }: { job: WorkerJob }) {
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
    <Card style={styles.card}>
      <Title>Current job</Title>
      <Text style={styles.category}>{job.categoryName}</Text>
      {job.customerName ? <Text style={styles.line}>Customer: {job.customerName}</Text> : null}
      {job.notes ? <Text style={styles.notes}>“{job.notes}”</Text> : null}
      <Banner text={`Status: ${humanize(job.lifecycleStatus)}`} />

      {loc ? (
        <>
          {distanceKm !== null ? (
            <Text style={styles.line}>
              About {(distanceKm * 1.4).toFixed(1)} km by road · ~{Math.max(1, Math.ceil(((distanceKm * 1.4) / 20) * 60))} min
            </Text>
          ) : null}
          {mapsEnabled ? <JobMap target={loc} me={myPosition} /> : null}
          <Button title="Navigate (Google Maps)" onPress={navigate} style={styles.gap} />
        </>
      ) : (
        <Banner tone="warning" text="Waiting for the customer to share the work location. You can call them meanwhile." />
      )}

      {job.customerMobile ? (
        <Button
          title={`Call ${job.customerMobile}`}
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${job.customerMobile}`)}
          style={styles.gap}
        />
      ) : null}

      {step.error ? <Banner tone="error" text={step.error.message} /> : null}
      {steps.map((a) => (
        <Button
          key={a}
          title={STEP_BUTTONS[a].title}
          loading={step.isPending && step.variables === a}
          disabled={step.isPending || cancel.isPending}
          onPress={() => run(a)}
          style={styles.gap}
        />
      ))}

      {canCancel && !cancelOpen ? (
        <Button title="I can't do this job" variant="link" onPress={() => setCancelOpen(true)} />
      ) : null}
      {canCancel && cancelOpen ? (
        <View style={styles.cancelBox}>
          <Text style={styles.line}>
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
    </Card>
  );
}

function JobMap({
  target,
  me
}: {
  target: { latitude: number; longitude: number };
  me: { latitude: number; longitude: number } | null;
}) {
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
        <Marker coordinate={target} title="Customer" pinColor={colors.danger} />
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

const humanize = (s: string) => s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

const styles = StyleSheet.create({
  card: { borderColor: colors.success, borderWidth: 2 },
  category: { fontSize: 18, fontWeight: "700", color: colors.text, marginBottom: spacing.xs },
  line: { fontSize: 15, color: colors.text, marginBottom: spacing.sm },
  notes: {
    fontSize: 15,
    color: colors.text,
    padding: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm,
    marginBottom: spacing.sm
  },
  mapWrap: { height: 220, borderRadius: radius.md, overflow: "hidden", marginBottom: spacing.sm },
  map: { flex: 1 },
  gap: { marginBottom: spacing.sm },
  cancelBox: { borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.sm },
  reason: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.xs
  },
  reasonPressed: { backgroundColor: colors.infoBg },
  reasonText: { fontSize: 15, color: colors.danger }
});
