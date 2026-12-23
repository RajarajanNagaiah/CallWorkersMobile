import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Linking, Platform, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { getWorkerLocation } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, BookingWorkerLocation, WorkerLocationEvent } from "../../api/types";
import { Banner, Button, Card, Title } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { useServerEvent } from "../../realtime/useRealtime";
import { colors, radius, spacing } from "../../theme";

interface Props {
  booking: Booking;
  /** The exact point the customer shared (GPS / map); null = the search point. */
  sharedPoint: { latitude: number; longitude: number } | null;
}

const STEPS: { status: string; label: string }[] = [
  { status: "LOCATION_SHARED", label: "Location shared" },
  { status: "WORKER_ON_THE_WAY", label: "On the way" },
  { status: "WORKER_ARRIVED", label: "Arrived" },
  { status: "IN_PROGRESS", label: "Work started" },
  { status: "COMPLETED", label: "Completed" }
];

/**
 * Live tracking after assignment (Ola / Uber style): the worker's moving position, distance and an arrival estimate.
 * The worker's phone sends its position about every 10 s during a job; each one arrives here by SignalR
 * (WorkerLocationUpdated) and the screen re-reads GET …/worker-location (the server stays the truth).
 * Polling every 15 s covers a dropped live connection.
 */
export function TrackingCard({ booking, sharedPoint }: Props) {
  const queryClient = useQueryClient();
  const key = ["booking", booking.bookingId, "worker-location"] as const;
  const status = booking.lifecycleStatus;
  const travelling = status !== "IN_PROGRESS" && status !== "COMPLETED";

  const location = useQuery<BookingWorkerLocation | null, ApiError>({
    queryKey: key,
    queryFn: () => getWorkerLocation(booking.bookingId),
    refetchInterval: travelling ? 15_000 : 60_000
  });

  useServerEvent<WorkerLocationEvent>("WorkerLocationUpdated", (e) => {
    if (e.bookingId === booking.bookingId) void queryClient.invalidateQueries({ queryKey: key });
  });

  const w = location.data;
  const target = sharedPoint ?? { latitude: booking.location.latitude, longitude: booking.location.longitude };
  const worker = booking.worker;

  return (
    <Card>
      <Title>{headline(status, worker?.fullName ?? "Your worker")}</Title>

      {w && travelling ? (
        <View style={styles.etaRow}>
          <View style={styles.etaBox}>
            <Text style={styles.etaValue}>{w.etaMinutes != null ? `~${w.etaMinutes} min` : "Here"}</Text>
            <Text style={styles.etaLabel}>arrival (estimate)</Text>
          </View>
          <View style={styles.etaBox}>
            <Text style={styles.etaValue}>{w.estimatedRoadKm.toFixed(1)} km</Text>
            <Text style={styles.etaLabel}>away by road (approx.)</Text>
          </View>
        </View>
      ) : null}
      {w ? <Text style={styles.updated}>{freshness(w.ageSeconds)}</Text> : null}
      {!w && !location.isPending && travelling ? (
        <Banner text="The worker's live position will appear here as soon as their phone sends it." />
      ) : null}

      {mapsEnabled && travelling ? <TrackingMap target={target} worker={w ?? null} /> : null}

      <Steps current={status} />

      {worker?.mobileNumber ? (
        <Button
          title={`Call ${worker.fullName.split(" ")[0]} (${worker.mobileNumber})`}
          variant="secondary"
          onPress={() => void Linking.openURL(`tel:${worker.mobileNumber}`)}
          style={styles.gap}
        />
      ) : null}
      {w && travelling && !mapsEnabled ? (
        <Button
          title="See the worker on Google Maps"
          variant="link"
          onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${w.latitude},${w.longitude}`)}
        />
      ) : null}
    </Card>
  );
}

function TrackingMap({
  target,
  worker
}: {
  target: { latitude: number; longitude: number };
  worker: BookingWorkerLocation | null;
}) {
  const mapRef = useRef<MapView>(null);
  const lastFit = useRef<string>("");

  // Keep both points in view; re-fit only when the worker really moved (not on every re-render).
  useEffect(() => {
    if (!worker) return;
    const k = `${worker.latitude.toFixed(4)},${worker.longitude.toFixed(4)}`;
    if (k === lastFit.current) return;
    lastFit.current = k;
    mapRef.current?.fitToCoordinates([target, { latitude: worker.latitude, longitude: worker.longitude }], {
      edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
      animated: true
    });
  }, [worker, target]);

  return (
    <View style={styles.mapWrap}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        initialRegion={{ ...target, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
        toolbarEnabled={false}
        rotateEnabled={false}
      >
        <Marker coordinate={target} title="Your location" pinColor={colors.primary} />
        {worker ? (
          <Marker
            coordinate={{ latitude: worker.latitude, longitude: worker.longitude }}
            title="Worker"
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
          >
            <View style={styles.workerPin}>
              <Text style={styles.workerPinText}>🛵</Text>
            </View>
          </Marker>
        ) : null}
      </MapView>
    </View>
  );
}

function Steps({ current }: { current: string }) {
  const index = STEPS.findIndex((s) => s.status === current);
  return (
    <View style={styles.steps}>
      {STEPS.map((s, i) => {
        const done = index >= i;
        return (
          <View key={s.status} style={styles.step}>
            <View style={[styles.dot, done && styles.dotDone, i === index && styles.dotCurrent]} />
            <Text style={[styles.stepText, done && styles.stepTextDone]}>{s.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

function headline(status: string, name: string) {
  switch (status) {
    case "LOCATION_SHARED":
      return `${name} will start soon`;
    case "WORKER_ON_THE_WAY":
      return `${name} is on the way`;
    case "WORKER_ARRIVED":
      return `${name} has arrived`;
    case "IN_PROGRESS":
      return "Work in progress";
    case "COMPLETED":
      return "Service completed";
    default:
      return name;
  }
}

function freshness(ageSeconds: number) {
  if (ageSeconds < 60) return `Position updated ${Math.max(1, ageSeconds)} s ago`;
  if (ageSeconds < 3600) return `Position updated ${Math.round(ageSeconds / 60)} min ago – the worker's phone may be offline`;
  return "Position is old – the worker's phone may be offline";
}

const styles = StyleSheet.create({
  etaRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.xs },
  etaBox: { flex: 1, backgroundColor: colors.infoBg, borderRadius: radius.sm, padding: spacing.sm, alignItems: "center" },
  etaValue: { fontSize: 22, fontWeight: "700", color: colors.primaryDark },
  etaLabel: { fontSize: 12, color: colors.muted },
  updated: { fontSize: 12, color: colors.muted, marginBottom: spacing.sm },
  mapWrap: { height: 260, borderRadius: radius.md, overflow: "hidden", marginBottom: spacing.md },
  map: { flex: 1 },
  workerPin: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.accent,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center"
  },
  workerPinText: { fontSize: 18 },
  steps: { marginBottom: spacing.md },
  step: { flexDirection: "row", alignItems: "center", marginBottom: spacing.xs },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.border, marginRight: spacing.sm },
  dotDone: { backgroundColor: colors.success, borderColor: colors.success },
  dotCurrent: { borderColor: colors.primaryDark },
  stepText: { fontSize: 14, color: colors.muted },
  stepTextDone: { color: colors.text, fontWeight: "600" },
  gap: { marginBottom: spacing.sm }
});
