import Constants from "expo-constants";
import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { api } from "../api/client";
import { navigationRef } from "../notifications/usePushNotifications";

/**
 * Sends app errors to the server (POST /api/app/client-errors) so they show on the admin Error log screen.
 * - A crash (fatal JS error) is also saved on the phone and sent at the next start, because the app may close
 *   before the request finishes.
 * - The same error on the same screen is sent at most once a minute, and at most 20 errors per app session.
 * - Only the error text, stack, screen name and device model are sent: no form contents, tokens or locations.
 */
const PENDING_KEY = "maasilv.pendingCrash";
const MAX_PER_SESSION = 20;
const sentAt = new Map<string, number>();
let sentThisSession = 0;
let installed = false;

type Report = {
  message: string;
  name?: string;
  stack?: string;
  componentStack?: string;
  screen?: string;
  isFatal: boolean;
  platform: string;
  appVersion?: string;
  osVersion?: string;
  deviceModel?: string;
  occurredAt: string;
};

const cut = (s: string | null | undefined, max: number) => (!s ? undefined : s.length <= max ? s : s.slice(0, max));

function currentScreen(): string | undefined {
  try {
    return navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
  } catch {
    return undefined;
  }
}

function build(error: unknown, isFatal: boolean, componentStack?: string): Report {
  const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Unknown error");
  const version = Constants.expoConfig?.version;
  const build = Constants.nativeBuildVersion;
  return {
    message: cut(e.message || String(error), 1000) ?? "Unknown error",
    name: cut(e.name, 200),
    stack: cut(e.stack, 8000),
    componentStack: cut(componentStack, 4000),
    screen: cut(currentScreen(), 100),
    isFatal,
    platform: Platform.OS,
    appVersion: cut(version ? (build ? `${version} (${build})` : version) : undefined, 40),
    osVersion: cut(Device.osVersion ?? String(Platform.Version), 40),
    deviceModel: cut(Device.modelName, 100),
    occurredAt: new Date().toISOString()
  };
}

async function send(report: Report) {
  await api.post("/api/app/client-errors", report, { timeout: 10_000 });
}

/** Report a handled error (a screen that broke, an unexpected failure). Never throws. */
export function reportError(error: unknown, options: { isFatal?: boolean; componentStack?: string } = {}) {
  try {
    const report = build(error, !!options.isFatal, options.componentStack);
    const key = `${report.name}|${report.message}|${report.screen}`;
    const now = Date.now();
    if ((sentAt.get(key) ?? 0) > now - 60_000 || sentThisSession >= MAX_PER_SESSION) return;
    sentAt.set(key, now);
    sentThisSession += 1;
    if (report.isFatal) {
      // Saved first: the request below may not finish before the app closes. SecureStore keeps ~2 KB per value.
      const small = { ...report, stack: cut(report.stack, 1200), componentStack: undefined };
      void SecureStore.setItemAsync(PENDING_KEY, JSON.stringify(small)).catch(() => undefined);
    }
    void send(report)
      .then(() => (report.isFatal ? SecureStore.deleteItemAsync(PENDING_KEY) : undefined))
      .catch(() => undefined);
  } catch {
    // reporting must never cause another error
  }
}

/** Install once at app start: catches uncaught JS errors and sends a crash saved by the previous run. */
export function installErrorReporting() {
  if (installed) return;
  installed = true;

  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error, { isFatal: !!isFatal });
    previous(error, isFatal);
  });

  void (async () => {
    try {
      const saved = await SecureStore.getItemAsync(PENDING_KEY);
      if (!saved) return;
      await send(JSON.parse(saved) as Report);
      await SecureStore.deleteItemAsync(PENDING_KEY);
    } catch {
      // try again at the next start
    }
  })();
}
