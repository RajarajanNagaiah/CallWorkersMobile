import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

import {
  acquireRealtime,
  getRealtimeState,
  onRealtimeConnected,
  onServerEvent,
  subscribeRealtimeState,
  type ServerEvent
} from "./dispatchHub";

/** Keeps the hub connected while the screen is mounted; returns the connection state (for a small status line). */
export function useRealtimeConnection(onConnected?: () => void) {
  const connected = useEffectEvent(() => onConnected?.());

  useEffect(() => {
    const release = acquireRealtime();
    const off = onRealtimeConnected(() => connected());
    return () => {
      off();
      release();
    };
  }, []);

  return useSyncExternalStore(subscribeRealtimeState, getRealtimeState);
}

/**
 * Polling interval for a query that SignalR also keeps fresh: fast only while the live connection is down, slow as a
 * safety net while it is up (a missed message is still caught). Pass as react-query's refetchInterval.
 */
export function pollEvery(withoutLiveMs: number, withLiveMs: number) {
  return () => (getRealtimeState() === "connected" ? withLiveMs : withoutLiveMs);
}

/** Subscribes to one server message while the screen is mounted (the latest handler is always used). */
export function useServerEvent<T>(name: ServerEvent, handler: (payload: T) => void) {
  const onEvent = useEffectEvent((payload: T) => handler(payload));
  useEffect(() => onServerEvent<T>(name, (p) => onEvent(p)), [name]);
}
