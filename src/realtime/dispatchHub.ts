import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection
} from "@microsoft/signalr";
import { AppState } from "react-native";

import { isProductionBuild } from "../config/env";
import { useAuthStore } from "../store/authStore";
import { getApiBaseUrl } from "../store/settingsStore";

/**
 * One SignalR connection to /hubs/dispatch for the whole app (Phase 9 hub).
 *
 * - The server puts the connection in customer:{id} / worker:{id} from the JWT; the app cannot choose a group.
 * - Messages are hints only. After every (re)connect the screens re-read the truth from the REST API, and they
 *   also poll slowly, so a dropped connection never leaves a wrong screen.
 * - Screens "acquire" the connection while they need it; the last "release" stops it.
 */

export type RealtimeState = "disconnected" | "connecting" | "connected" | "reconnecting";

/** Every method the server calls (IDispatchClient). One dispatcher each, so handlers survive a rebuilt connection. */
const SERVER_EVENTS = [
  "InvitationReceived",
  "InvitationClosed",
  "AssignmentConfirmed",
  "JobStatusChanged",
  "DispatchProgress",
  "WorkerAssigned",
  "BookingStatusChanged",
  "WorkerLocationUpdated",
  "DispatchMonitor",
  "SafetyAlert"
] as const;
export type ServerEvent = (typeof SERVER_EVENTS)[number];

const RETRY_MS = 10_000;

let connection: HubConnection | null = null;
let connectionKey = "";
let users = 0;
let state: RealtimeState = "disconnected";
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let starting: Promise<void> | null = null;

const handlers = new Map<ServerEvent, Set<(payload: unknown) => void>>();
const stateListeners = new Set<() => void>();
const connectedListeners = new Set<() => void>();
const seenEventIds: string[] = [];

function setState(next: RealtimeState) {
  if (state === next) return;
  state = next;
  stateListeners.forEach((l) => l());
}

function notifyConnected() {
  connectedListeners.forEach((l) => l());
}

/** The same message can arrive twice (several devices, reconnect): drop repeats by eventId. */
function isRepeat(payload: unknown) {
  const id = (payload as { eventId?: unknown } | null)?.eventId;
  if (typeof id !== "string") return false;
  if (seenEventIds.includes(id)) return true;
  seenEventIds.push(id);
  if (seenEventIds.length > 200) seenEventIds.shift();
  return false;
}

function build(baseUrl: string): HubConnection {
  const hub = new HubConnectionBuilder()
    .withUrl(`${baseUrl}/hubs/dispatch`, {
      // Read on every (re)connect so a new login is used; sent as ?access_token= for WebSockets.
      accessTokenFactory: () => useAuthStore.getState().session?.token ?? ""
    })
    .withAutomaticReconnect([0, 2_000, 5_000, 10_000, 20_000, 30_000])
    .configureLogging(isProductionBuild ? LogLevel.None : LogLevel.Warning)
    .build();

  for (const name of SERVER_EVENTS) {
    hub.on(name, (payload: unknown) => {
      if (isRepeat(payload)) return;
      handlers.get(name)?.forEach((h) => h(payload));
    });
  }

  // Ignore callbacks of an old connection that was replaced (new login / server URL).
  hub.onreconnecting(() => {
    if (hub === connection) setState("reconnecting");
  });
  hub.onreconnected(() => {
    if (hub !== connection) return;
    setState("connected");
    notifyConnected();   // messages may have been missed → screens refetch
  });
  hub.onclose(() => {
    if (hub !== connection) return;
    setState("disconnected");
    scheduleRetry();     // automatic reconnect gave up (e.g. server down for > 1 minute)
  });
  return hub;
}

function scheduleRetry() {
  if (retryTimer || users === 0) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void ensureStarted();
  }, RETRY_MS);
}

async function ensureStarted(): Promise<void> {
  const session = useAuthStore.getState().session;
  if (users === 0 || !session) return;

  const baseUrl = getApiBaseUrl();
  const key = `${baseUrl}|${session.token}`;
  if (connection && connectionKey !== key) await stop();   // server URL or login changed

  if (!connection) {
    connection = build(baseUrl);
    connectionKey = key;
  }
  if (connection.state !== HubConnectionState.Disconnected) return;
  if (starting) return starting;

  const current = connection;
  setState("connecting");
  starting = current
    .start()
    .then(() => {
      if (current !== connection) return;
      setState("connected");
      notifyConnected();
    })
    .catch(() => {
      if (current !== connection) return;
      setState("disconnected");
      scheduleRetry();
    })
    .finally(() => {
      starting = null;
    });
  return starting;
}

async function stop() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const old = connection;
  connection = null;
  connectionKey = "";
  setState("disconnected");
  if (old) await old.stop().catch(() => undefined);
}

/** Call while a screen needs live updates; call the returned function when done. */
export function acquireRealtime(): () => void {
  users += 1;
  void ensureStarted();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users = Math.max(0, users - 1);
    if (users === 0) void stop();
  };
}

export function onServerEvent<T>(name: ServerEvent, handler: (payload: T) => void): () => void {
  const set = handlers.get(name) ?? new Set();
  handlers.set(name, set);
  const h = handler as (payload: unknown) => void;
  set.add(h);
  return () => set.delete(h);
}

/** Called after the first connect and after every reconnect. */
export function onRealtimeConnected(listener: () => void): () => void {
  connectedListeners.add(listener);
  return () => connectedListeners.delete(listener);
}

export function subscribeRealtimeState(listener: () => void): () => void {
  stateListeners.add(listener);
  return () => stateListeners.delete(listener);
}

export const getRealtimeState = () => state;

// Logout → close the connection at once (the next login builds a new one).
useAuthStore.subscribe((s, prev) => {
  if (prev.session && !s.session) void stop();
});

// Back from background: the socket may have been closed by Android while the app slept.
AppState.addEventListener("change", (appState) => {
  if (appState !== "active" || users === 0) return;
  if (state === "disconnected") void ensureStarted();
  else if (state === "connected") notifyConnected();   // refetch anyway: messages may have been missed
});
