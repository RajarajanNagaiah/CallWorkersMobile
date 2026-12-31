/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";

import type { ExpoConfig } from "expo/config";
import { withGradleProperties, type ConfigPlugin } from "expo/config-plugins";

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

/** Gradle memory: 4 GB and no parallel tasks, so a release build does not crash ("daemon disappeared").
 *  Kept here because "expo prebuild" rewrites android/gradle.properties. */
const withGradleMemory: ConfigPlugin = (cfg) =>
  withGradleProperties(cfg, (c) => {
    const set = (key: string, value: string) => {
      c.modResults = c.modResults.filter((p) => !(p.type === "property" && p.key === key));
      c.modResults.push({ type: "property", key, value });
    };
    set("org.gradle.jvmargs", "-Xmx4096m -XX:MaxMetaspaceSize=1024m");
    set("org.gradle.parallel", "false");
    return c;
  });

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
    // Excel / PDF downloads in admin reports (2026-12-31)
    "expo-sharing",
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
        // Job invitations: channel "job_invitations" plays job_alert (2 s); channel "job_alerts_v2" plays
        // job_alert_long (15 s, rings while the 20-second offer is open). The server picks the channel.
        sounds: ["./assets/sounds/job_alert.wav", "./assets/sounds/job_alert_long.wav"],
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
    // Job details: photos of the work (camera / gallery). Do NOT set microphonePermission: false here – it would
    // block RECORD_AUDIO for the whole app (voice notes and voice typing need it).
    [
      "expo-image-picker",
      {
        photosPermission: "MaasilV lets you add photos of the work so nearby workers can see what needs to be done.",
        cameraPermission: "MaasilV uses the camera to take photos of the work for the worker."
      }
    ],
    // Job details: voice note for the worker.
    // No background playback / recording: no media foreground service (Play Store declaration) needed.
    ["expo-audio", { microphonePermission: "MaasilV records a voice note about the work for the worker.", enableBackgroundPlayback: false }],
    // Job details: speak in Tamil / English instead of typing (the phone's own speech service).
    [
      "expo-speech-recognition",
      {
        microphonePermission: "MaasilV uses the microphone to write what you say as text.",
        speechRecognitionPermission: "MaasilV turns your speech into text to describe the work.",
        androidSpeechServicePackages: ["com.google.android.googlequicksearchbox"]
      }
    ],
    // Windows only: use CMake 3.31+ so the C++ build handles paths longer than 260 characters.
    "./plugins/withWindowsCmake",
    // Gradle memory (see withGradleMemory). A function plugin works at run time; ExpoConfig's type lists only string plugins.
    withGradleMemory as unknown as string,
    [
      "expo-build-properties",
      {
        android: {
          // Development: the API runs on http://<PC LAN IP>:5058. Production uses HTTPS only.
          usesCleartextTraffic: !isProduction,
          // Test builds: 64-bit ARM only (all current phones, e.g. Xiaomi Civi) – a quarter of the native build work,
          // so the build does not run out of memory. Production adds 32-bit ARM for older phones.
          buildArchs: isProduction ? ["armeabi-v7a", "arm64-v8a"] : ["arm64-v8a"],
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
