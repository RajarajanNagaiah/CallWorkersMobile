/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";

import type { ExpoConfig } from "expo/config";

/**
 * MaasilV (CallWorkers) mobile app (Phase 14). One app for customers and workers.
 * APP_VARIANT=production turns off plain-HTTP access (development talks to the API over the local Wi-Fi without TLS).
 */
const isProduction = process.env.APP_VARIANT === "production";

/**
 * Google Maps key for Android (Maps SDK for Android), from .env: GOOGLE_MAPS_ANDROID_API_KEY=…
 * Without it the "Choose on map" option stays off (a Google map without a key does not load on Android).
 * Restrict the key in Google Cloud to package com.maasilv.app + your signing SHA-1. iOS uses Apple Maps (no key).
 */
const androidMapsKey = (process.env.GOOGLE_MAPS_ANDROID_API_KEY ?? "").trim();

/**
 * Firebase (push notifications, Module 5). Download google-services.json from the Firebase console (Android app
 * com.maasilv.app) into the project folder, or set GOOGLE_SERVICES_JSON in .env to its path. It is not committed.
 * Without it the app still builds; push then shows "not set up in this build".
 */
const googleServicesFile = (() => {
  const p = (process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json").trim();
  return fs.existsSync(path.resolve(process.cwd(), p)) ? p : undefined;
})();

const config: ExpoConfig = {
  name: "MaasilV",
  slug: "callworkers",
  scheme: "callworkers",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  ios: {
    supportsTablet: false,
    bundleIdentifier: "com.maasilv.app"
  },
  android: {
    package: "com.maasilv.app",
    adaptiveIcon: {
      backgroundColor: "#102A43",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png"
    },
    predictiveBackGestureEnabled: false,
    ...(googleServicesFile ? { googleServicesFile } : {}),
    // Not needed by the app (added by default templates).
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"]
  },
  plugins: [
    "expo-secure-store",
    "expo-font",
    "expo-system-ui",
    [
      // Native splash = first frame of the animated MaasilV intro (src/components/AnimatedSplash.tsx).
      "expo-splash-screen",
      { image: "./assets/splash-icon.png", imageWidth: 220, resizeMode: "contain", backgroundColor: "#FFFFFF" }
    ],
    [
      "expo-notifications",
      {
        icon: "./assets/notification-icon.png",
        color: "#FF8A3D",
        // Job invitations: channel "job_invitations" plays this sound (server sends sound "job_alert").
        sounds: ["./assets/sounds/job_alert.wav"],
        defaultChannel: "booking_updates"
      }
    ],
    [
      "expo-location",
      {
        // Customers: foreground only ("while using the app"), no background tracking.
        locationWhenInUsePermission: "MaasilV uses your location to find workers near the place where you need the service.",
        // Workers: a foreground service (permanent notification) shares the location only while they are online.
        // No background-location permission: the service is always started from the open app.
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false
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
          usesCleartextTraffic: !isProduction,
          // Test APKs (gradlew assembleRelease without APP_VARIANT=production) are not minified, so R8 cannot break
          // reflection-based libraries. Production keeps R8 on, with the rules below.
          enableMinifyInReleaseBuilds: isProduction,
          // WorkManager (used by expo-task-manager / expo-location) opens its Room database WorkDatabase_Impl by
          // reflection; R8 renamed it → crash at start-up ("Failed to create an instance of … WorkDatabase").
          extraProguardRules: [
            "-keep class * extends androidx.room.RoomDatabase { <init>(); }",
            "-keep class androidx.work.impl.WorkDatabase_Impl { *; }",
            "-keep class androidx.work.impl.** { *; }",
            // Razorpay Checkout (Module 6): callbacks are found by reflection.
            "-keepattributes *Annotation*",
            "-dontwarn com.razorpay.**",
            "-keep class com.razorpay.** {*;}",
            "-optimizations !method/inlining/",
            "-keepclasseswithmembers class * { public void onPayment*(...); }"
          ].join("\n")
        }
      }
    ]
  ],
  extra: {
    appVariant: isProduction ? "production" : "development",
    androidMapsEnabled: androidMapsKey.length > 0,
    pushConfigured: googleServicesFile !== undefined
  }
};

export default config;
