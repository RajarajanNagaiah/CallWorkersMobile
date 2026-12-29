import * as Location from "expo-location";
import { Linking, Platform } from "react-native";

/**
 * The three things a phone needs before MaasilV can read one location (2026-12-29: "location is hard to turn on"):
 * the app's permission, precise (not approximate) location, and the phone's GPS switch.
 * Foreground ("while using the app") only – customers are never tracked.
 */
export interface LocationAccess {
  /** granted · ask (the app may ask) · blocked (only the phone's Settings can change it) */
  permission: "granted" | "ask" | "blocked";
  /** Android 12+: "approximate" was chosen. Always true where the phone has no such choice. */
  precise: boolean;
  /** The phone's location (GPS) switch. */
  gpsOn: boolean;
}

export const accessReady = (a: LocationAccess) => a.permission === "granted" && a.precise && a.gpsOn;

export async function readLocationAccess(): Promise<LocationAccess> {
  const [perm, gpsOn] = await Promise.all([
    Location.getForegroundPermissionsAsync(),
    Location.hasServicesEnabledAsync().catch(() => false)
  ]);
  return {
    permission: perm.granted ? "granted" : perm.canAskAgain ? "ask" : "blocked",
    precise: !perm.granted || perm.android?.accuracy !== "coarse",
    gpsOn
  };
}

/**
 * Android only: shows the system "Turn on location" box (Google Play services) – one tap on OK turns GPS on,
 * no trip to Settings. Returns whether GPS is on afterwards (false when the person tapped "No thanks").
 */
export async function turnOnGps(): Promise<boolean> {
  if (await Location.hasServicesEnabledAsync().catch(() => false)) return true;
  if (Platform.OS !== "android") return false;
  try {
    await Location.enableNetworkProviderAsync();
  } catch {
    return false;
  }
  return Location.hasServicesEnabledAsync().catch(() => false);
}

/**
 * Fixes what the app itself can fix, in order: asks for the permission (or for precise location), then the GPS
 * box. Blocked permission is left to the phone's Settings (openLocationSettings). Returns the new state.
 */
export async function fixLocationAccess(): Promise<LocationAccess> {
  let access = await readLocationAccess();
  if (access.permission === "ask" || (access.permission === "granted" && !access.precise)) {
    // On Android 12+ asking again while "approximate" is granted shows the "change to precise" dialog.
    await Location.requestForegroundPermissionsAsync().catch(() => undefined);
    access = await readLocationAccess();
  }
  if (access.permission === "granted" && !access.gpsOn) {
    await turnOnGps();
    access = await readLocationAccess();
  }
  return access;
}

/** The app's own page in the phone's Settings (Permissions → Location). */
export const openLocationSettings = () => void Linking.openSettings();
