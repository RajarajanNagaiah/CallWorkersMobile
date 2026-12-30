import { Pressable, Share, Text, View } from "react-native";

import { parseServerTime } from "../../api/admin";
import type { AdminActivityItem } from "../../api/types";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { tr } from "../../i18n";
import { fonts, makeStyles, useTheme, type Palette } from "../../theme";

/** Tracking details (admin): shared labels, the time-range helper and the "one event in full" popup. */

export const ROLES = ["CUSTOMER", "WORKER", "SYSTEM", "ADMIN", "ANONYMOUS"] as const;

export const roleIcon = (role: string) =>
  role === "CUSTOMER" ? "👤" : role === "WORKER" ? "🧰" : role === "ADMIN" ? "🛡" : role === "SYSTEM" ? "⚙" : "?";

export const roleLabel = (role: string) =>
  role === "CUSTOMER" ? tr("Customer") : role === "WORKER" ? tr("Worker") : role === "ADMIN" ? tr("Admin")
    : role === "SYSTEM" ? tr("System") : tr("Not signed in");

export function roleColors(role: string, c: Palette): { bg: string; ink: string } {
  switch (role) {
    case "CUSTOMER": return { bg: c.infoBg, ink: c.text };
    case "WORKER": return { bg: c.chipBg, ink: c.chipInk };
    case "ADMIN": return { bg: c.surfaceAlt, ink: c.text };
    default: return { bg: c.surfaceAlt, ink: c.muted };
  }
}

/** Plain words for the actions the admin sees most; anything else shows its code. */
const ACTIONS: Record<string, string> = {
  DISPATCH_SEARCH_STARTED: "Search started",
  DISPATCH_SEARCH_ENDED: "Search ended",
  DISPATCH_TIER_STARTED: "Ring search started",
  DISPATCH_TIER_ENDED: "Ring search ended",
  DISPATCH_WORKER_ASSIGNED: "Worker assigned",
  DISPATCH_INVITATION_DECLINED: "Worker declined",
  BOOKING_STATUS_CHANGED: "Status changed",
  BOOKING_CANCELLED: "Booking cancelled",
  "CustomerBookings.Create": "Booked a service",
  "CustomerBookings.Retry": "Searched again",
  "CustomerBookings.Cancel": "Cancelled the booking",
  "CustomerBookings.LocationConsent": "Shared the place",
  "CustomerBookings.Rate": "Rated the job",
  "CustomerAttachments.Upload": "Added a photo / voice",
  "CustomerQuotes.Accept": "Accepted a price",
  "CustomerQuotes.Counter": "Asked a lower price",
  "CustomerPayments.Answer": "Answered the payment question",
  "CustomerJobExtras.Approve": "Approved a bill",
  "WorkerQuotes.Send": "Sent a price",
  "WorkerQuotes.RejectCounter": "Kept his price",
  "WorkerJobs.OnTheWay": "Set off",
  "WorkerJobs.Arrived": "Arrived",
  "WorkerJobs.Start": "Started the work",
  "WorkerJobs.Complete": "Completed the job",
  "WorkerJobExtras.AddBill": "Added a bill",
  "WorkerJobExtras.Photo": "Added a bill photo",
  "WorkerPayments.Answer": "Answered the payment question",
  "WorkerAvailability.UpdateStatus": "Changed online status",
  "WorkerLocation.Clear": "Location cleared",
  "QuoteMessages.FromWorker": "Quick reply",
  "Auth.SendOtp": "Customer OTP sent",
  "Auth.VerifyOtp": "Customer OTP check",
  "WorkerAuth.SendOtp": "Worker OTP sent",
  "WorkerAuth.VerifyOtp": "Worker OTP check",
  "AdminAuth.SendOtp": "Admin OTP sent",
  "AdminAuth.VerifyOtp": "Admin OTP check",
  "Devices.Register": "App opened (device registered)",
  "Devices.Unregister": "Signed out (device removed)",
  "MyLanguage.Set": "Changed language"
};

const STATUS_WORDS: Record<string, string> = {
  COMPLETED: "Completed",
  IN_PROGRESS: "Work started",
  WORKER_ARRIVED: "Arrived",
  WORKER_ON_THE_WAY: "On the way",
  LOCATION_SHARED: "Place shared",
  CANCELLED: "Cancelled"
};

export function actionLabel(a: Pick<AdminActivityItem, "action" | "resultCode" | "succeeded">): string {
  if (a.action === "BOOKING_STATUS_CHANGED" && a.resultCode && STATUS_WORDS[a.resultCode])
    return `${tr("Status")} → ${tr(STATUS_WORDS[a.resultCode])}`;
  if (a.action === "DISPATCH_SEARCH_ENDED" && a.resultCode === "NO_WORKER_AVAILABLE") return tr("Search ended – no worker");
  const known = ACTIONS[a.action];
  return known ? tr(known) : a.action;
}

/** Details JSON → "key: value" lines (one level; nested values as JSON). */
export function detailLines(details: unknown): { k: string; v: string }[] {
  if (details === null || details === undefined) return [];
  if (typeof details !== "object" || Array.isArray(details)) return [{ k: "value", v: JSON.stringify(details) }];
  return Object.entries(details as Record<string, unknown>).map(([k, v]) => ({
    k,
    v: v === null ? "null" : typeof v === "object" ? JSON.stringify(v) : String(v)
  }));
}

/** A short line from the JSON for the list (e.g. "Tier 1 · 0–3 km · invited 1", or the reason). */
export function detailsSummary(details: unknown): string | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) return null;
  const d = details as Record<string, unknown>;
  if (typeof d.tier === "number" && typeof d.toKm === "number")
    return `Tier ${d.tier} · ${String(d.fromKm ?? 0)}–${d.toKm} km${typeof d.invited === "number" ? ` · ${tr("invited")} ${d.invited}` : ""}`;
  if (typeof d.reason === "string") return d.reason;
  if (typeof d.tier === "number") return `Tier ${d.tier}`;
  return null;
}

/** "12:05" today, "29 Dec 12:05" on other days. */
export function shortTime(iso: string): string {
  const d = parseServerTime(iso);
  if (!d) return "—";
  const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} ${time}`;
}

export const fullTime = (iso: string) => {
  const d = parseServerTime(iso);
  return d ? d.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "—";
};

export type RangeKey = "1h" | "today" | "7d" | "30d" | "all" | "dates";

/** A time range → ISO from / to for the API (device time = IST for admins in India). */
export function rangeTimes(range: RangeKey, fromDate?: string, toDate?: string): { from?: string; to?: string } {
  const now = new Date();
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  switch (range) {
    case "1h": return { from: new Date(now.getTime() - 3600_000).toISOString() };
    case "today": return { from: day(now).toISOString() };
    case "7d": return { from: new Date(day(now).getTime() - 6 * 86400_000).toISOString() };
    case "30d": return { from: new Date(day(now).getTime() - 29 * 86400_000).toISOString() };
    case "dates": {
      const f = parseDay(fromDate), t = parseDay(toDate);
      return { from: f?.toISOString(), to: t ? new Date(t.getTime() + 86400_000).toISOString() : undefined };
    }
    default: return {};
  }
}

/** "2026-12-30" or "30-12-2026" → local midnight; anything else → undefined. */
export function parseDay(s?: string): Date | undefined {
  if (!s) return undefined;
  const t = s.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return validDay(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) return validDay(+m[3], +m[2], +m[1]);
  return undefined;
}

function validDay(y: number, mo: number, d: number) {
  const x = new Date(y, mo - 1, d);
  return x.getFullYear() === y && x.getMonth() === mo - 1 && x.getDate() === d ? x : undefined;
}

export const rangeLabel = (r: RangeKey) =>
  r === "1h" ? tr("1 hour") : r === "today" ? tr("Today") : r === "7d" ? tr("7 days") : r === "30d" ? tr("30 days") : r === "dates" ? tr("Dates…") : tr("All time");

/** One event in full: who, booking, worker, customer, result, time, trace and the JSON as key-value lines. */
export function ActivityDetailPopup({ item, onClose, onBooking, onWorker, onMobile }: {
  item: AdminActivityItem;
  onClose: () => void;
  onBooking?: (bookingId: number) => void;
  onWorker?: (workerId: number) => void;
  onMobile?: (mobile: string) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const lines = detailLines(item.details);
  const rows: { k: string; v: string; ink?: string; go?: () => void }[] = [
    { k: tr("Who"), v: `${roleIcon(item.actorRole)} ${item.actorName ?? roleLabel(item.actorRole)} · ${item.actorRole}${item.actorUserId ? ` #${item.actorUserId}` : ""}` }
  ];
  if (item.actorMobile) rows.push({ k: tr("Mobile"), v: item.actorMobile, go: onMobile ? () => onMobile(item.actorMobile!) : undefined });
  if (item.workerId) rows.push({ k: tr("Worker"), v: `#${item.workerId}${item.workerName ? ` · ${item.workerName}` : ""}${item.workerMobile ? ` · ${item.workerMobile}` : ""}`, go: onWorker ? () => onWorker(item.workerId!) : undefined });
  if (item.bookingId) rows.push({ k: tr("Booking"), v: `#${item.bookingId}`, go: onBooking ? () => onBooking(item.bookingId!) : undefined });
  if (item.customerId) rows.push({ k: tr("Customer"), v: `#${item.customerId}${item.customerName ? ` · ${item.customerName}` : ""}${item.customerMobile ? ` · ${item.customerMobile}` : ""}` });
  rows.push({ k: tr("Action"), v: `${item.action}${item.httpMethod ? ` · ${item.httpMethod}` : ""}` });
  if (item.path) rows.push({ k: tr("Path"), v: item.path });
  rows.push({
    k: tr("Result"),
    v: [item.statusCode, item.resultCode, item.succeeded ? tr("Succeeded") : tr("Failed")].filter((x) => x !== null && x !== undefined && x !== "").join(" · "),
    ink: item.succeeded ? colors.success : colors.danger
  });
  rows.push({ k: tr("Source"), v: `${item.source}${item.traceId ? ` · trace ${item.traceId}` : ""}` });

  const share = () => {
    const text = [`Activity #${item.activityId} · ${fullTime(item.occurredAt)}`, ...rows.map((r) => `${r.k}: ${r.v}`), "Details:", JSON.stringify(item.details ?? null, null, 2)].join("\n");
    void Share.share({ message: text }).catch(() => undefined);
  };

  return (
    <ActionPopup kind={item.succeeded ? "done" : "urgent"} onClose={onClose} accessibilityLabel={actionLabel(item)}>
      <View style={styles.head}>
        <Text style={styles.title}>{actionLabel(item)}</Text>
        <Text style={styles.sub}>#{item.activityId} · {fullTime(item.occurredAt)}{item.durationMs != null ? ` · ${item.durationMs} ms` : ""}</Text>
      </View>
      <View style={styles.table}>
        {rows.map((r, i) => (
          <Pressable key={r.k} disabled={!r.go} onPress={r.go} accessibilityRole={r.go ? "button" : undefined} style={[styles.row, i > 0 && styles.rowBorder]}>
            <Text style={styles.key}>{r.k}</Text>
            <Text style={[styles.val, r.ink ? { color: r.ink } : null]} selectable>{r.v}</Text>
            {r.go ? <Text style={styles.go}>→</Text> : null}
          </Pressable>
        ))}
      </View>
      <View style={styles.jsonHead}>
        <Text style={styles.jsonTitle}>{tr("Details (JSON)")}</Text>
        <Pressable accessibilityRole="button" onPress={share} hitSlop={8}><Text style={styles.go}>⧉ {tr("Copy / share")}</Text></Pressable>
      </View>
      <View style={styles.json}>
        {lines.length ? lines.map((l) => (
          <Text key={l.k} style={styles.mono} selectable><Text style={styles.monoKey}>{l.k}: </Text>{l.v}</Text>
        )) : <Text style={styles.mono}>—</Text>}
      </View>
      {item.bookingId || item.workerId ? (
        <View style={styles.buttons}>
          {item.bookingId && onBooking ? <PopupButton title={`📋 ${tr("All of")} #${item.bookingId}`} tone="go" flex={1} onPress={() => onBooking(item.bookingId!)} height={50} /> : null}
          {item.workerId && onWorker ? <PopupButton title={`🧰 ${tr("Worker")} #${item.workerId}`} flex={1} onPress={() => onWorker(item.workerId!)} height={50} /> : null}
        </View>
      ) : null}
    </ActionPopup>
  );
}

const useStyles = makeStyles((c) => ({
  head: { alignItems: "center", gap: 2 },
  title: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text, textAlign: "center" },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
  table: { borderWidth: 1, borderColor: c.border, borderRadius: 14, overflow: "hidden" },
  row: { flexDirection: "row", gap: 10, paddingHorizontal: 11, paddingVertical: 8, alignItems: "flex-start" },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  key: { width: 86, fontFamily: fonts.bold, fontSize: 12.5, color: c.muted },
  val: { flex: 1, fontFamily: fonts.extrabold, fontSize: 12.5, color: c.text },
  go: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.link },
  jsonHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  jsonTitle: { fontFamily: fonts.extrabold, fontSize: 12, color: c.muted },
  json: { padding: 10, borderRadius: 12, backgroundColor: c.surfaceAlt, gap: 2 },
  mono: { fontFamily: "monospace", fontSize: 12, color: c.text },
  monoKey: { color: c.muted },
  buttons: { flexDirection: "row", gap: 8 }
}));
