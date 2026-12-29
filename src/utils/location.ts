import * as Location from "expo-location";

import type { DraftLocation } from "../store/bookingDraftStore";
import { turnOnGps } from "./locationAccess";

/** The API refuses a GPS fix less accurate than this (Dispatch:CustomerMaxAccuracyMeters, default 100 m). */
export const MAX_GPS_ACCURACY_M = 100;

/** The API refuses a GPS fix older than 10 minutes; the app asks for a fresh one a bit earlier. */
export const MAX_GPS_AGE_MS = 8 * 60_000;

export class LocationError extends Error {
  constructor(message: string, public readonly kind: "denied" | "services_off" | "timeout" | "failed") {
    super(message);
  }
}

/** API rule: at most 7 decimal places for coordinates, 1 for accuracy. */
export const round = (value: number, decimals: number) => Number(value.toFixed(decimals));

/** Foreground ("while using the app") permission only – customers are never tracked in the background. */
export async function getCurrentGpsLocation(): Promise<DraftLocation> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (permission.status !== "granted") {
    throw new LocationError(
      permission.canAskAgain
        ? "Location permission was not given. Allow it, or choose the place on the map."
        : "Location permission is blocked. Turn it on in Settings → Apps → MaasilV → Permissions, or choose the place on the map.",
      "denied"
    );
  }

  // GPS off: Android's own "Turn on location" box first (one tap on OK), only then the error.
  if (!(await Location.hasServicesEnabledAsync()) && !(await turnOnGps())) {
    throw new LocationError("Phone location (GPS) is turned off. Turn it on and try again.", "services_off");
  }

  const position = await withTimeout(
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    20_000,
    () => new LocationError("Could not get a GPS fix in 20 seconds. Move near a window or open area, or choose the place on the map.", "timeout")
  );

  return {
    source: "GPS",
    latitude: round(position.coords.latitude, 7),
    longitude: round(position.coords.longitude, 7),
    // Some phones report no accuracy: treat it as unusable rather than guessing.
    accuracyMeters: position.coords.accuracy == null ? 9999 : round(position.coords.accuracy, 1),
    capturedAt: position.timestamp || Date.now()
  };
}

/** Last fix the phone already has (no new GPS request) – used to centre the map. */
export async function getLastKnownPosition() {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    if (permission.status !== "granted") return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 });
    return last ? { latitude: last.coords.latitude, longitude: last.coords.longitude } : null;
  } catch {
    return null;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(onTimeout()), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? new LocationError(e.message, "failed") : new LocationError("Could not read the location.", "failed"));
      }
    );
  });
}
