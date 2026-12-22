import Constants from "expo-constants";
import { Platform } from "react-native";

/** Build variant from app.config.ts (APP_VARIANT=production → "production"). */
export const isProductionBuild = Constants.expoConfig?.extra?.appVariant === "production";

/**
 * API base URL baked in at build time from .env (EXPO_PUBLIC_API_URL). In development it can be changed in the app
 * (Server settings) because the PC's Wi-Fi IP changes; that override is stored on the phone.
 */
export const DEFAULT_API_URL = normaliseBaseUrl(process.env.EXPO_PUBLIC_API_URL ?? "") ?? "http://10.0.2.2:5058";

/** "http://192.168.1.10:5058/" → "http://192.168.1.10:5058"; null when not an http(s) URL. */
export function normaliseBaseUrl(value: string): string | null {
  const trimmed = value.trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/]+(:\d{1,5})?$/i.test(trimmed) ? trimmed : null;
}

/** "Choose on map": Android needs a Google Maps key in the build (.env GOOGLE_MAPS_ANDROID_API_KEY); iOS uses Apple Maps. */
export const mapsEnabled = Platform.OS === "ios" || Constants.expoConfig?.extra?.androidMapsEnabled === true;
