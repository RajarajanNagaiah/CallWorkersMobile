import { createNavigationContainerRef } from "@react-navigation/native";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { AppState } from "react-native";

import type { Role } from "../api/types";
import { onPushTokenChanged, pushDataOf, registerForPush, type PushData } from "./push";

/** Lets a notification tap open a screen from outside the navigator. */
export const navigationRef = createNavigationContainerRef<any>();

/**
 * While a user is signed in: registers the phone for push, refetches data when a push arrives, and opens the right
 * screen when one is tapped. The push itself never changes a booking.
 */
export function usePushNotifications(role: Role | null, userId: number | null) {
  const queryClient = useQueryClient();

  const refetchFor = useEffectEvent((data: PushData) => {
    if (role === "WORKER") void queryClient.invalidateQueries({ queryKey: ["worker"] });
    if (role === "CUSTOMER" || data.bookingId) void queryClient.invalidateQueries({ queryKey: ["booking"] });
    if (data.seriesId) { void queryClient.invalidateQueries({ queryKey: ["schedules"] }); void queryClient.invalidateQueries({ queryKey: ["chat"] }); }
    void queryClient.invalidateQueries({ queryKey: ["inbox"] });
    if (role === "ADMIN") void queryClient.invalidateQueries({ queryKey: ["admin"] });
  });

  const open = useEffectEvent((data: PushData) => {
    refetchFor(data);
    if (!navigationRef.isReady()) return;
    if ((role === "CUSTOMER" || role === "WORKER") && data.screen === "chat" && Number(data.seriesId) > 0) {
      navigationRef.navigate("ScheduleChat", { seriesId: Number(data.seriesId), role: role === "CUSTOMER" ? "customer" : "worker" });
    } else if (role === "WORKER" && data.screen === "schedules") {
      navigationRef.navigate("WorkerSchedules");
    } else if (role === "CUSTOMER" && data.screen === "schedule" && Number(data.seriesId) > 0) {
      navigationRef.navigate("ScheduleDetail", { seriesId: Number(data.seriesId) });
    } else if (role === "CUSTOMER" && data.bookingId && Number(data.bookingId) > 0) {
      navigationRef.navigate("BookingProgress", { bookingId: Number(data.bookingId) });
    } else if (role === "ADMIN" && data.type === "SOS_RAISED" && Number(data.incidentId) > 0) {
      navigationRef.navigate("AdminSos", { incidentId: Number(data.incidentId) });
    } else if (role === "ADMIN" && data.type === "DAILY_SUMMARY") {
      navigationRef.navigate("AdminDaily", data.date ? { date: data.date } : undefined);
    } else if (role === "WORKER" && data.screen === "plans") {
      navigationRef.navigate("WorkerPlans");
    } else if (role === "WORKER" && data.screen === "schedule" && Number(data.seriesId) > 0) {
      navigationRef.navigate("WorkerScheduleDetail", { seriesId: Number(data.seriesId) });
    } else if (role === "WORKER") {
      // Invitations, the current job and payments are all on the worker home. Worker tools (2026-12-31):
      // "people near you are searching" opens its popup; "we can't see your location" opens the phone setup guide.
      const show = data.type === "DEMAND_NEARBY" ? "demand" : data.type === "GPS_LOST" ? "phone" : undefined;
      navigationRef.navigate("WorkerHome", show ? { show } : undefined);
    }
  });

  // Register after login (and again for a different user on the same phone).
  useEffect(() => {
    if (!role || !userId) return;
    void registerForPush(true);
    const offToken = onPushTokenChanged(() => void registerForPush(false));
    // The user may enable notifications in Settings and come back: report the new state to the server.
    const appState = AppState.addEventListener("change", (s) => {
      if (s === "active") void registerForPush(false);
    });
    return () => {
      offToken();
      appState.remove();
    };
  }, [role, userId]);

  // Push received while the app is open → reload the affected data.
  useEffect(() => {
    if (!role) return;
    const sub = Notifications.addNotificationReceivedListener((n) => refetchFor(pushDataOf(n)));
    return () => sub.remove();
  }, [role]);

  // Tapped while the app is open or in the background.
  useEffect(() => {
    if (!role) return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      open(pushDataOf(r.notification));
      Notifications.clearLastNotificationResponse();
    });
    return () => sub.remove();
  }, [role]);

  // The tap that started the app: screens exist only once the navigator is ready (onReady below).
  const launchTap = useRef<() => void>(() => undefined);
  useEffect(() => {
    launchTap.current = () => {
      if (!role) return;
      const last = Notifications.getLastNotificationResponse();
      if (!last) return;
      Notifications.clearLastNotificationResponse();
      open(pushDataOf(last.notification));
    };
  }, [role]);

  // Opened from a tapped notification before the sign-in was read: open it once the role is known.
  useEffect(() => {
    if (role && navigationRef.isReady()) launchTap.current();
  }, [role]);

  /** Pass to NavigationContainer onReady. */
  return useCallback(() => launchTap.current(), []);
}
