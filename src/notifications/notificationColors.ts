/**
 * How important a notice is, as a colour (2027-01-01). Same table as the server's NotificationColors (PushSender.cs):
 * the phone tints the MaasilV icon with it, and the 🔔 inbox colours the card. Keep both in step.
 */
export const NOTICE_COLORS = { red: "#D93025", orange: "#FF8A3D", blue: "#2F80ED", green: "#2E9E5B" } as const;
export type NoticeLevel = keyof typeof NOTICE_COLORS;

const RED = new Set([
  "SUBSCRIPTION_EXPIRING", "SUBSCRIPTION_EXPIRED", "SCHEDULE_PLAN_EXPIRING", "SCHEDULE_PLAN_EXPIRED", "SCHEDULE_LATE",
  "SCHEDULE_CANCELLED", "SOS_RAISED", "ACCOUNT_SUSPENDED", "PAYMENT_DISPUTED", "NO_WORKER_AVAILABLE", "BOOKING_CANCELLED",
  "PROFILE_REJECTED", "GPS_LOST"
]);
const GREEN = new Set([
  "PAYMENT_SUCCESS", "SCHEDULE_PLAN_PAID", "SCHEDULE_CHOSEN", "WORKER_ASSIGNED", "SERVICE_COMPLETED", "PROFILE_APPROVED",
  "ACCOUNT_RESTORED", "PAYMENT_SETTLED", "AREA_NOW_LIVE"
]);

export function noticeLevel(eventType: string | null | undefined): NoticeLevel {
  if (!eventType) return "orange";
  if (RED.has(eventType)) return "red";
  if (GREEN.has(eventType)) return "green";
  return eventType.startsWith("SCHEDULE_") ? "blue" : "orange";
}

/** The legend shown in the inbox (ⓘ) and once on first open. */
export const NOTICE_LEGEND: { level: NoticeLevel; name: string; meaning: string }[] = [
  { level: "red", name: "Red", meaning: "Needs you now" },
  { level: "orange", name: "Orange", meaning: "⚡ Instant job" },
  { level: "blue", name: "Blue", meaning: "📅 Plan ahead" },
  { level: "green", name: "Green", meaning: "Good news" }
];
