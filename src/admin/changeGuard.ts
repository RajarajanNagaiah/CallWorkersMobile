import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import type { InternalAxiosRequestConfig } from "axios";
import { create } from "zustand";

/**
 * Every admin setting change asks "Are you sure?" with a reason before it is sent.
 * The API refuses a change without X-Change-Reason + X-Change-Confirmed (400 CHANGE_REASON_REQUIRED),
 * and records each one in the Settings change log (who, mobile, phone, old → new, why).
 *
 * How: an axios request interceptor stops every request to a guarded admin endpoint, shows the confirm box,
 * and only sends the request after the admin wrote a reason and ticked "I am sure". Screens can describe the
 * change better (old → new) with describeNextChange() right before the call.
 */

export const MIN_REASON = 10;

export interface ChangeInfo {
  /** e.g. "Shortest search". */
  setting: string;
  /** e.g. "Dispatch settings". */
  screen: string;
  from?: string | null;
  to?: string | null;
  /** What it does to people, in one line. */
  impact?: string | null;
  /** Prefill (e.g. a reason the screen already asked for). */
  reason?: string | null;
  destructive?: boolean;
}

interface Pending {
  info: ChangeInfo;
  resolve: (reason: string | null) => void;
}

interface ConfirmState {
  pending: Pending | null;
  ask: (info: ChangeInfo) => Promise<string | null>;
  answer: (reason: string | null) => void;
}

export const useChangeConfirm = create<ConfirmState>((set, get) => ({
  pending: null,
  ask: (info) =>
    new Promise<string | null>((resolve) => {
      get().pending?.resolve(null);   // one box at a time
      set({ pending: { info, resolve } });
    }),
  answer: (reason) => {
    const p = get().pending;
    set({ pending: null });
    p?.resolve(reason);
  }
}));

/** One-shot description for the next guarded request (set right before mutate()). */
let next: ChangeInfo | null = null;
export const describeNextChange = (info: ChangeInfo) => {
  next = info;
};

/** Thrown (as the request error) when the admin taps Cancel. Screens can ignore it. */
export const CHANGE_CANCELLED = "CHANGE_CANCELLED";

type Rule = { method: string; pattern: RegExp; screen: string; setting: (m: RegExpMatchArray, body: Record<string, unknown>) => string };

const RULES: Rule[] = [
  { method: "put", pattern: /^\/api\/admin\/dispatch\/settings\/([^/?]+)$/, screen: "Settings", setting: (m) => decodeURIComponent(m[1]) },
  { method: "delete", pattern: /^\/api\/admin\/dispatch\/settings\/([^/?]+)$/, screen: "Settings", setting: (m) => `${decodeURIComponent(m[1])} → default` },
  { method: "put", pattern: /^\/api\/admin\/subscriptions\/fee$/, screen: "Fee", setting: () => "Monthly fee" },
  { method: "put", pattern: /^\/api\/admin\/subscriptions\/category-pricing$/, screen: "Fee", setting: () => "Category fee" },
  { method: "put", pattern: /^\/api\/admin\/categories\/(\d+)\/fixed-price$/, screen: "Categories", setting: () => "Fixed price" },
  { method: "post", pattern: /^\/api\/admin\/areas$/, screen: "Launch areas", setting: (_m, b) => `New area ${String(b.name ?? "")}`.trim() },
  { method: "put", pattern: /^\/api\/admin\/areas\/(\d+)$/, screen: "Launch areas", setting: (_m, b) => `Area ${String(b.name ?? "")}`.trim() },
  { method: "post", pattern: /^\/api\/admin\/areas\/(\d+)\/status$/, screen: "Launch areas", setting: () => "Area status" },
  { method: "put", pattern: /^\/api\/admin\/schedules\/areas\/(\d+)$/, screen: "Scheduled jobs", setting: () => "📅 area" },
  { method: "post", pattern: /^\/api\/admin\/admins$/, screen: "Admins", setting: (_m, b) => `Add admin ${String(b.fullName ?? "")}`.trim() },
  { method: "post", pattern: /^\/api\/admin\/admins\/(\d+)\/(activate|deactivate)$/, screen: "Admins", setting: (m) => (m[2] === "activate" ? "Turn admin on" : "Turn admin off") },
  { method: "post", pattern: /^\/api\/admin\/admins\/(\d+)\/make-main$/, screen: "Admins", setting: () => "Main admin" },
  // Service categories themselves (2026-12-31): add, edit, turn off.
  { method: "post", pattern: /^\/api\/categories$/, screen: "Categories", setting: (_m, b) => `New category ${String(b.categoryName ?? "")}`.trim() },
  { method: "put", pattern: /^\/api\/categories\/(\d+)$/, screen: "Categories", setting: (_m, b) => `Category ${String(b.categoryName ?? "")}`.trim() },
  { method: "delete", pattern: /^\/api\/categories\/(\d+)$/, screen: "Categories", setting: () => "Turn category off" }
];

const pathOf = (url: string | undefined) => (url ?? "").replace(/^https?:\/\/[^/]+/i, "").split("?")[0];

const bodyOf = (config: InternalAxiosRequestConfig): Record<string, unknown> => {
  const d = config.data;
  if (d && typeof d === "object") return d as Record<string, unknown>;
  if (typeof d === "string") {
    try { return JSON.parse(d) as Record<string, unknown>; } catch { return {}; }
  }
  return {};
};

const shortValue = (body: Record<string, unknown>): string | null => {
  const keys = Object.keys(body).filter((k) => !["reason", "remarks", "note"].includes(k));
  if (!keys.length) return null;
  if (keys.length === 1) return String(body[keys[0]] ?? "—");
  return keys.map((k) => `${k} ${String(body[k] ?? "—")}`).join(" · ").slice(0, 120);
};

const appVersion = () => {
  const v = Constants.expoConfig?.version ?? "?";
  const build = Platform.OS === "android" ? Constants.expoConfig?.android?.versionCode : Constants.expoConfig?.ios?.buildNumber;
  return build ? `${v} (${build})` : v;
};

/** Axios request interceptor (added in api/client.ts). */
export async function guardAdminChange(config: InternalAxiosRequestConfig): Promise<InternalAxiosRequestConfig> {
  const method = (config.method ?? "get").toLowerCase();
  if (method === "get") return config;
  const path = pathOf(config.url);
  const rule = RULES.find((r) => r.method === method && r.pattern.test(path));
  if (!rule) return config;

  const body = bodyOf(config);
  const given = next;
  next = null;
  const m = path.match(rule.pattern)!;
  const prefill = [given?.reason, body.reason, body.remarks, body.note].find((r) => typeof r === "string" && r.trim().length >= MIN_REASON) as string | undefined;
  const info: ChangeInfo = {
    setting: given?.setting ?? rule.setting(m, body),
    screen: given?.screen ?? rule.screen,
    from: given?.from ?? null,
    to: given?.to ?? shortValue(body),
    impact: given?.impact ?? null,
    reason: prefill ?? null,
    destructive: given?.destructive
  };

  const reason = await useChangeConfirm.getState().ask(info);
  if (reason === null) {
    const { ApiError } = await import("../api/client");
    throw new ApiError("Change cancelled – nothing was saved.", null, CHANGE_CANCELLED);
  }

  // The older APIs also keep a reason in the body: give them the same one when they had none.
  if (config.data && typeof config.data === "object") {
    const d = config.data as Record<string, unknown>;
    for (const k of ["reason", "remarks", "note"]) if (k in d && (typeof d[k] !== "string" || (d[k] as string).trim().length < MIN_REASON)) d[k] = reason;
  }
  config.headers.set("X-Change-Reason", encodeURIComponent(reason));
  config.headers.set("X-Change-Confirmed", "true");
  config.headers.set("X-Request-Id", Crypto.randomUUID());
  config.headers.set("X-Platform", Platform.OS);
  config.headers.set("X-Device-Model", [Device.manufacturer, Device.modelName].filter(Boolean).join(" ").slice(0, 100) || "unknown");
  config.headers.set("X-App-Version", appVersion());
  return config;
}

/** True for the "Cancel" of the confirm box (screens hide it instead of showing an error). */
export const isCancelledChange = (e: unknown) => !!e && typeof e === "object" && (e as { code?: unknown }).code === CHANGE_CANCELLED;
