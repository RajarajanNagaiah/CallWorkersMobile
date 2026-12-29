import { PermissionsAndroid, Platform } from "react-native";

import { ApiError } from "../api/client";
import { clearWorkerLocation, setAvailabilityStatus, updateWorkerLocation } from "../api/worker";
import type { WorkerAvailability } from "../api/types";
import * as Location from "expo-location";

import { getCurrentGpsLocation } from "../utils/location";
import { turnOnGps } from "../utils/locationAccess";
import { isOnlineTracking, startOnlineTracking, stopOnlineTracking, useTrackingStatus } from "./onlineTracking";

/**
 * Go online, in the order the dispatch rules need:
 * 1. one fresh GPS fix → PUT /api/workers/location (so the very first search can already find the worker),
 * 2. start the foreground location service,
 * 3. PUT /api/workers/availability/status AVAILABLE_NOW.
 * If a later step fails the earlier ones are undone, so the worker is never "online" without a location.
 */
export async function goOnline(): Promise<WorkerAvailability> {
  const fix = await getCurrentGpsLocation();   // permission / GPS-off / timeout errors carry a readable message
  await updateWorkerLocation({
    latitude: fix.latitude,
    longitude: fix.longitude,
    ...(fix.accuracyMeters !== null ? { accuracyMeters: Math.min(fix.accuracyMeters, 10_000) } : {}),
    recordedAt: new Date(fix.capturedAt).toISOString()
  });

  // Android 13+: allow the "you are online" notification so the worker can see that sharing is on.
  // Refusing it does not block going online (the service still runs; the notification is just hidden).
  if (Platform.OS === "android" && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
  }

  try {
    await startOnlineTracking();
  } catch (e) {
    throw new Error(
      `Could not start location sharing (${e instanceof Error ? e.message : "unknown error"}). ` +
        "Keep the app open and try again."
    );
  }

  try {
    return await setAvailabilityStatus("AVAILABLE_NOW");
  } catch (e) {
    await stopOnlineTracking();
    throw e;
  }
}

/**
 * Go offline: status OFFLINE first (the server refuses it while a job is running – then nothing else changes),
 * then stop the service and remove the stored position (no location is kept while offline).
 */
export async function goOffline(): Promise<WorkerAvailability> {
  const availability = await setAvailabilityStatus("OFFLINE");
  await stopOnlineTracking();
  await clearWorkerLocation().catch(() => undefined);   // best effort; it goes stale anyway
  return availability;
}

export const isOnlineStatus = (a: WorkerAvailability | null | undefined) =>
  !!a && a.effectiveStatus !== "OFFLINE";

export const isBusyStatus = (a: WorkerAvailability | null | undefined) => a?.effectiveStatus === "BUSY";

export function offlineErrorText(e: unknown) {
  // Launch areas: online only within reach of an area (the message names the nearest live area).
  if (e instanceof ApiError && e.code === "OUTSIDE_SERVICE_AREA") return e.message;
  if (e instanceof ApiError && e.status === 409) return `${e.message} Finish or cancel the current job first.`;
  return e instanceof Error ? e.message : "Something went wrong.";
}

/**
 * The server says "online" but the phone's location service is not running (app reinstalled, phone restarted,
 * app swiped away). Ask for the permission again if needed and restart it; any problem is shown on the screen
 * (a worker who is online without sharing a location silently gets no jobs).
 */
export async function ensureOnlineTracking(): Promise<boolean> {
  if (await isOnlineTracking()) return true;
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      useTrackingStatus.setState({
        lastError: "Location permission is off – customers cannot find you. Allow location for MaasilV."
      });
      return false;
    }
    if (!(await Location.hasServicesEnabledAsync()) && !(await turnOnGps())) {
      useTrackingStatus.setState({ lastError: "Phone location (GPS) is off – customers cannot find you. Turn it on." });
      return false;
    }
    await startOnlineTracking();
    return true;
  } catch (e) {
    useTrackingStatus.setState({
      lastError: `Location sharing could not start (${e instanceof Error ? e.message : "unknown error"}).`
    });
    return false;
  }
}
