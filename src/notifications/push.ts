import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance, AndroidNotificationVisibility } from "expo-notifications";
import { Platform } from "react-native";
import { create } from "zustand";

import { registerDevice, unregisterDevice } from "../api/devices";
import { useAuthStore } from "../store/authStore";

/**
 * Push notifications (Phase 12 backend → Module 5 app). Firebase Cloud Messaging through expo-notifications.
 *
 * A push is only a nudge: the app always reloads the booking / invitation from the API. Receiving an invitation
 * push never accepts anything – only the worker's Accept button does.
 */

/** Android channels – ids must match NotificationChannels on the server. */
export const CHANNELS = {
  jobInvitations: "job_invitations",
  /** Same, with a 15-second ringing sound. Android never lets an app change a channel's sound, hence a new id. */
  jobAlerts: "job_alerts_v2",
  jobUpdates: "job_updates",
  bookingUpdates: "booking_updates",
  accountUpdates: "account_updates",
  safetyAlerts: "safety_alerts"
} as const;

/** Data sent by the server with every push (strings only). Never a location or phone number. */
export interface PushData {
  type?: string;
  audience?: string;
  bookingId?: string;
  invitationId?: string;
  /** SOS_RAISED (admins). */
  incidentId?: string;
  /** DAILY_SUMMARY (admins): the day, yyyy-MM-dd. */
  date?: string;
  /** Worker tools: which popup to open ("demand"); "schedule" = a scheduled job. */
  screen?: string;
  /** Scheduled jobs: the request. */
  seriesId?: string;
  notificationId?: string;
  expiresAt?: string;
}

export type PushStatus = "unknown" | "registered" | "denied" | "unavailable" | "error";

interface PushState {
  status: PushStatus;
  detail: string | null;
  token: string | null;
  set: (s: Partial<Pick<PushState, "status" | "detail" | "token">>) => void;
}

/** Push state for the UI (banner when notifications are off). In memory only. */
export const usePushStore = create<PushState>()((set) => ({
  status: "unknown",
  detail: null,
  token: null,
  set: (s) => set(s)
}));

/** Foreground behaviour: show the notification too (the screen refetches as well); sound only for invitations. */
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const type = (n.request.content.data as PushData | undefined)?.type;
    return {
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: type === "INVITATION_RECEIVED" || type === "SOS_RAISED" || type === "START_REMINDER",
      shouldSetBadge: false
    };
  }
});

let channelsReady: Promise<void> | null = null;

/** Android 8+: sound and importance belong to the channel; create them before the first push arrives. */
export function ensureChannels() {
  if (Platform.OS !== "android") return Promise.resolve();
  channelsReady ??= (async () => {
    await Notifications.setNotificationChannelAsync(CHANNELS.jobInvitations, {
      name: "Job invitations",
      description: "New jobs near you. Accept quickly – the first worker to accept gets the job.",
      importance: AndroidImportance.MAX,
      sound: "job_alert.wav",
      enableVibrate: true,
      vibrationPattern: [0, 400, 200, 400, 200, 400],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC
    });
    await Notifications.setNotificationChannelAsync(CHANNELS.jobAlerts, {
      name: "New job alerts (ringing)",
      description: "Rings for 15 seconds when a job near you is offered, also on a locked phone. Keep this loud.",
      importance: AndroidImportance.MAX,
      sound: "job_alert_long.wav",
      enableVibrate: true,
      vibrationPattern: [0, 700, 300, 700, 300, 700, 300, 700, 300, 700],
      enableLights: true,
      lightColor: "#FF8A3D",
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC
    });
    await Notifications.setNotificationChannelAsync(CHANNELS.jobUpdates, {
      name: "Job updates",
      description: "Invitation expired, job taken by another worker, booking cancelled.",
      importance: AndroidImportance.DEFAULT
    });
    await Notifications.setNotificationChannelAsync(CHANNELS.bookingUpdates, {
      name: "Booking updates",
      description: "Searching, worker assigned, on the way, arrived, completed.",
      importance: AndroidImportance.HIGH
    });
    await Notifications.setNotificationChannelAsync(CHANNELS.accountUpdates, {
      name: "Account & payments",
      description: "Subscription reminders and payment confirmations.",
      importance: AndroidImportance.DEFAULT
    });
    await Notifications.setNotificationChannelAsync(CHANNELS.safetyAlerts, {
      name: "SOS alerts (admin)",
      description: "A customer or worker pressed SOS. Open the incident at once.",
      importance: AndroidImportance.MAX,
      enableVibrate: true,
      vibrationPattern: [0, 600, 250, 600, 250, 600],
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC
    });
  })().catch((e: unknown) => {
    channelsReady = null;   // try again next time
    throw e;
  });
  return channelsReady;
}

const platform = () => (Platform.OS === "ios" ? "IOS" : "ANDROID") as "ANDROID" | "IOS";
const appVersion = () => Constants.expoConfig?.version ?? null;

/**
 * Asks for permission (Android 13+ / iOS), gets the FCM token and registers it for the signed-in user.
 * Safe to call repeatedly. Never throws: the state goes to usePushStore.
 */
let inFlight: Promise<PushStatus> | null = null;

/**
 * The last registration this app run sent. The app asks again on every "became active" (after the camera, the share
 * sheet, the lock screen…); the server needs to hear only when something changed, or once in a while (2026-12-31).
 */
const REGISTER_AGAIN_MS = 12 * 60 * 60 * 1000;
let lastSent: { key: string; at: number } | null = null;

export function registerForPush(askPermission = true): Promise<PushStatus> {
  // Login and "app became active" can ask at the same moment: share one call instead of two parallel ones.
  if (inFlight) return inFlight;
  inFlight = doRegisterForPush(askPermission).finally(() => { inFlight = null; });
  return inFlight;
}

async function doRegisterForPush(askPermission: boolean): Promise<PushStatus> {
  const store = usePushStore.getState();
  if (!Device.isDevice) {
    store.set({ status: "unavailable", detail: "Push notifications need a real phone (not an emulator)." });
    return "unavailable";
  }
  try {
    await ensureChannels();
    let perm = await Notifications.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain && askPermission) perm = await Notifications.requestPermissionsAsync();
    const enabled = perm.granted;

    let token: string;
    try {
      token = (await Notifications.getDevicePushTokenAsync()).data as string;
    } catch (e) {
      // Usually: the APK was built without google-services.json (Firebase not configured).
      store.set({
        status: "unavailable",
        detail: `Push notifications are not set up in this build (${e instanceof Error ? e.message : String(e)}).`
      });
      return "unavailable";
    }

    // Register even when disabled: the server then knows not to send to this phone.
    const key = `${useAuthStore.getState().session?.token ?? ""}|${token}|${enabled}|${appVersion() ?? ""}`;
    if (!lastSent || lastSent.key !== key || Date.now() - lastSent.at > REGISTER_AGAIN_MS) {
      await registerDevice({ token, platform: platform(), appVersion: appVersion(), notificationsEnabled: enabled });
      lastSent = { key, at: Date.now() };
    }
    store.set({
      token,
      status: enabled ? "registered" : "denied",
      detail: enabled ? null : "Notifications are turned off for MaasilV. You will miss jobs when the app is closed."
    });
    return enabled ? "registered" : "denied";
  } catch (e) {
    store.set({ status: "error", detail: e instanceof Error ? e.message : String(e) });
    return "error";
  }
}

/**
 * Logout: stop this phone receiving the user's notifications (best effort).
 * Reads the session token synchronously, so callers can sign out right after calling this
 * without awaiting it – logout must work even when the server cannot be reached.
 */
export async function unregisterForPush() {
  const token = usePushStore.getState().token;
  const sessionToken = useAuthStore.getState().session?.token;
  lastSent = null;
  usePushStore.getState().set({ status: "unknown", detail: null, token: null });
  if (!token || !sessionToken) return;
  await unregisterDevice(token, sessionToken).catch(() => undefined);
}

/** Firebase may rotate the token: register the new one for the signed-in user. */
export function onPushTokenChanged(listener: () => void) {
  const sub = Notifications.addPushTokenListener(() => listener());
  return () => sub.remove();
}

export const pushDataOf = (n: Notifications.Notification): PushData =>
  (n.request.content.data as PushData | null | undefined) ?? {};
