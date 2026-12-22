import type { ExpoConfig } from "expo/config";

/**
 * CallWorkers mobile app (Phase 14). One app for customers and workers.
 * APP_VARIANT=production turns off plain-HTTP access (development talks to the API over the local Wi-Fi without TLS).
 */
const isProduction = process.env.APP_VARIANT === "production";

/**
 * Google Maps key for Android (Maps SDK for Android), from .env: GOOGLE_MAPS_ANDROID_API_KEY=…
 * Without it the "Choose on map" option stays off (a Google map without a key does not load on Android).
 * Restrict the key in Google Cloud to package com.callworkers.app + your signing SHA-1. iOS uses Apple Maps (no key).
 */
const androidMapsKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? "").trim();

const config: ExpoConfig = {
  name: "CallWorkers",
  slug: "callworkers",
  scheme: "callworkers",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.callworkers.app"
  },
  android: {
    package: "com.callworkers.app",
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png"
    },
    predictiveBackGestureEnabled: false,
    // Not needed by the app (added by default templates).
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"]
  },
  plugins: [
    "expo-secure-store",
    [
      "expo-location",
      {
        // Customers: foreground only ("while using the app"), no background tracking.
        locationWhenInUsePermission: "CallWorkers uses your location to find workers near the place where you need the service."
      }
    ],
    ["react-native-maps", androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}],
    // Windows only: use CMake 3.31+ so the C++ build handles paths longer than 260 characters.
    "./plugins/withWindowsCmake",
    [
      "expo-build-properties",
      {
        android: {
          // Development: the API runs on http://<PC LAN IP>:5058. Production uses HTTPS only.
          usesCleartextTraffic: !isProduction
        }
      }
    ]
  ],
  extra: {
    appVariant: isProduction ? "production" : "development",
    androidMapsEnabled: androidMapsKey.length > 0
  }
};

export default config;
