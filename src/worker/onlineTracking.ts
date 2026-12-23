import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { create } from "zustand";

import { ApiError } from "../api/client";
import { updateWorkerLocation } from "../api/worker";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { round } from "../utils/location";

/**
 * Worker "online" location sharing (Phase 14 – Module 3).
 *
 * Android: expo-location runs a FOREGROUND SERVICE (type location) with a permanent notification while the worker is
 * online. Because the worker starts it from the open app, only the "while using the app" permission is needed – no
 * background-location permission. The service also keeps the app process (and its SignalR connection) alive.
 *
 * Uploads are throttled by mode:
 *   - idle (online, waiting for offers): every ~50 s or after moving 25 m – the server treats a position as fresh for
 *     Dispatch:LocationFreshSeconds (default 120 s);
 *   - job (assigned, travelling / working): every ~10 s or after moving 20 m, so the customer's tracking map moves
 *     smoothly (each upload reaches the customer by SignalR).
 * The phone delivers a fix about every 10 s in both modes; only the upload rate changes, so switching never restarts the
 * service (Android does not allow restarting a location service from the background).
 * The service stops when the worker goes offline, logs out, or swipes the app away (a worker whose position is not
 * refreshed drops out of dispatch automatically after the freshness window).
 */

export const ONLINE_LOCATION_TASK = "callworkers-worker-online-location";

interface TrackingState {
  lastUploadAt: number | null;
  /** The worker's own last uploaded position (for the job map / distance on the worker's screen). */
  lastPosition: { latitude: number; longitude: number } | null;
  lastError: string | null;
  /** The server refused the worker (403 subscription / approval): tracking stopped. */
  stoppedReason: string | null;
}

/** Read by the worker screen for the "Location shared …" line. */
export const useTrackingStatus = create<TrackingState>()(() => ({
  lastUploadAt: null,
  lastPosition: null,
  lastError: null,
  stoppedReason: null
}));

let lastSent: { latitude: number; longitude: number; at: number } | null = null;
let uploading = false;

const MODES = {
  idle: { everyMs: 50_000, afterMovingM: 25 },
  job: { everyMs: 10_000, afterMovingM: 20 }
} as const;
export type TrackingMode = keyof typeof MODES;

let mode: TrackingMode = "idle";

/** Called by the worker screen when a job starts / ends. Takes effect with the next fix. */
export function setTrackingMode(next: TrackingMode) {
  if (mode === next) return;
  mode = next;
  lastSent = null;   // send the next fix at once (e.g. right after accepting)
}

// Must be defined at start-up (index.ts imports this file), so Android can deliver updates after a restart of JS.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(ONLINE_LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const fix = data.locations[data.locations.length - 1];
  await uploadIfNeeded(fix);
});

async function uploadIfNeeded(fix: Location.LocationObject) {
  if (uploading) return;
  const now = Date.now();
  const { latitude, longitude, accuracy } = fix.coords;
  const limits = MODES[mode];
  if (lastSent && now - lastSent.at < limits.everyMs && distanceM(lastSent, { latitude, longitude }) < limits.afterMovingM) {
    return;
  }

  uploading = true;
  try {
    await ensureStoresLoaded();
    if (useAuthStore.getState().session?.role !== "WORKER") {
      await stopOnlineTracking();
      return;
    }
    await updateWorkerLocation({
      latitude: round(latitude, 7),
      longitude: round(longitude, 7),
      ...(accuracy != null ? { accuracyMeters: round(Math.min(accuracy, 10_000), 1) } : {}),
      recordedAt: new Date(fix.timestamp || now).toISOString()
    });
    lastSent = { latitude, longitude, at: now };
    useTrackingStatus.setState({ lastUploadAt: now, lastPosition: { latitude, longitude }, lastError: null });
  } catch (e) {
    const err = e instanceof ApiError ? e : null;
    if (err?.status === 401 || err?.status === 403) {
      // Logged out / subscription or approval no longer valid: sharing a location is pointless and not allowed.
      useTrackingStatus.setState({ stoppedReason: err.message, lastError: err.message });
      await stopOnlineTracking();
    } else {
      // Network problems: try again with the next fix (lastSent unchanged → no throttling delay).
      useTrackingStatus.setState({ lastError: err?.message ?? "Could not send your location." });
    }
  } finally {
    uploading = false;
  }
}

/** Start the foreground service. Call only from the open app (Android refuses to start it from the background). */
export async function startOnlineTracking() {
  if (await isOnlineTracking()) return;
  lastSent = null;
  useTrackingStatus.setState({ lastError: null, stoppedReason: null });
  await Location.startLocationUpdatesAsync(ONLINE_LOCATION_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 10_000,   // a fix every ~10 s; the upload rate depends on the mode (see MODES)
    // 0 = also deliver fixes while standing still, so the position never goes stale.
    distanceInterval: 0,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "MaasilV – you are online",
      notificationBody: "Sharing your location so nearby customers can find you. Go offline in the app to stop.",
      notificationColor: "#1565C0",
      killServiceOnDestroy: true
    }
  });
}

export async function stopOnlineTracking() {
  lastSent = null;
  try {
    if (await isOnlineTracking()) await Location.stopLocationUpdatesAsync(ONLINE_LOCATION_TASK);
  } catch {
    // Already stopped (e.g. the service was killed) – nothing to do.
  }
}

export async function isOnlineTracking() {
  try {
    return await Location.hasStartedLocationUpdatesAsync(ONLINE_LOCATION_TASK);
  } catch {
    return false;
  }
}

/** In a JS start caused by the service (app UI closed) the persisted stores may not be read yet. */
async function ensureStoresLoaded() {
  const tasks: Promise<void>[] = [];
  if (!useAuthStore.persist.hasHydrated()) tasks.push(Promise.resolve(useAuthStore.persist.rehydrate()));
  if (!useSettingsStore.persist.hasHydrated()) tasks.push(Promise.resolve(useSettingsStore.persist.rehydrate()));
  await Promise.all(tasks);
}

/** Straight-line distance in metres (small distances). */
function distanceM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Logout → stop sharing at once.
useAuthStore.subscribe((s, prev) => {
  if (prev.session && !s.session) void stopOnlineTracking();
});
