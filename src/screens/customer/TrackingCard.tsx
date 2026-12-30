import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Linking, Platform, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { getWorkerLocation } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, BookingWorkerLocation, WorkerLocationEvent } from "../../api/types";
import { Icon, ProgressSteps } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Panel } from "./customerUi";
import { tr } from "../../i18n";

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
/** The assigned worker's live position (SignalR nudge + slow polling). */
export function useWorkerLocation(booking: Booking) {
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
  return { location, travelling };
}

export function headlineFor(status: string, name: string) {
  return headline(status, name);
}

export function TrackingCard({ booking, sharedPoint }: Props) {
  const styles = useStyles();
  const status = booking.lifecycleStatus;
  const { location, travelling } = useWorkerLocation(booking);

  const w = location.data;
  const target = sharedPoint ?? { latitude: booking.location.latitude, longitude: booking.location.longitude };
  const worker = booking.worker;

  return (
    <Panel>
      <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
        {headline(status, worker?.fullName ?? "Your worker")}
      </Text>

      {w && travelling ? (
        <View style={styles.etaRow}>
          <View style={styles.etaBox}>
            <Text style={styles.etaValue}>{w.etaMinutes != null ? `~${w.etaMinutes} min` : tr("Here")}</Text>
            <Text style={styles.etaLabel}>{tr("arrival (estimate)")}</Text>
          </View>
          <View style={styles.etaBox}>
            <Text style={styles.etaValue}>{w.estimatedRoadKm.toFixed(1)} {tr("km")}</Text>
            <Text style={styles.etaLabel}>{tr("away by road (approx.)")}</Text>
          </View>
        </View>
      ) : null}
      {w ? <Text style={styles.updated}>{freshness(w.ageSeconds)}</Text> : null}
      {!w && !location.isPending && travelling ? (
        <Banner text={tr("The worker's live position will appear here as soon as their phone sends it.")} />
      ) : null}

      {mapsEnabled && travelling ? <TrackingMap target={target} worker={w ?? null} /> : null}

      <Steps current={status} />

      {w && travelling && !mapsEnabled ? (
        <Button
          title={tr("See the worker on Google Maps")}
          variant="link"
          onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${w.latitude},${w.longitude}`)}
        />
      ) : null}
    </Panel>
  );
}

export function TrackingMap({
  target,
  worker,
  full = false,
  bottomPadding = 60
}: {
  target: { latitude: number; longitude: number };
  worker: BookingWorkerLocation | null;
  /** Fill the parent (trip screen) instead of a 240 px card. */
  full?: boolean;
  /** Space kept free at the bottom when fitting both points (the trip sheet covers it). */
  bottomPadding?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const mapRef = useRef<MapView>(null);
  const lastFit = useRef<string>("");

  // Keep both points in view; re-fit only when the worker really moved (not on every re-render).
  useEffect(() => {
    if (!worker) return;
    const k = `${worker.latitude.toFixed(4)},${worker.longitude.toFixed(4)}`;
    if (k === lastFit.current) return;
    lastFit.current = k;
    mapRef.current?.fitToCoordinates([target, { latitude: worker.latitude, longitude: worker.longitude }], {
      edgePadding: { top: 90, right: 60, bottom: bottomPadding, left: 60 },
      animated: true
    });
  }, [worker, target, bottomPadding]);

  return (
    <View style={full ? styles.mapFull : styles.mapWrap}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        initialRegion={{ ...target, latitudeDelta: 0.03, longitudeDelta: 0.03 }}
        toolbarEnabled={false}
        rotateEnabled={false}
      >
        <Marker coordinate={target} title={tr("Your location")} pinColor={colors.accent} />
        {worker ? (
          <Marker
            coordinate={{ latitude: worker.latitude, longitude: worker.longitude }}
            title={tr("Worker")}
            anchor={{ x: 0.5, y: 0.5 }}
            tracksViewChanges={false}
          >
            <View style={styles.workerPin}>
              <Icon name="arrowRight" size={18} color={colors.onInverse} strokeWidth={2.6} />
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
    <ProgressSteps
      steps={[
        { label: "Worker assigned", state: "done" as const },
        ...STEPS.map((s, i) => ({
          label: s.label,
          state: i < index || current === "COMPLETED" ? ("done" as const) : i === index ? ("now" as const) : ("next" as const)
        }))
      ]}
    />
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

const StyleSheetFill = { position: "absolute" as const, top: 0, left: 0, right: 0, bottom: 0 };

const useStyles = makeStyles((c) => ({
  headline: { fontFamily: fonts.extrabold, fontSize: 19, letterSpacing: -0.3, color: c.text },
  etaRow: { flexDirection: "row", gap: 10 },
  etaBox: { flex: 1, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 18, backgroundColor: c.surfaceAlt },
  etaValue: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.6, color: c.text },
  etaLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  updated: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  mapFull: { ...StyleSheetFill },
  mapWrap: { height: 240, borderRadius: 24, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  map: { flex: 1 },
  workerPin: {
    backgroundColor: c.inverse,
    borderRadius: 999,
    borderWidth: 4,
    borderColor: c.surface,
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center"
  }
}));
