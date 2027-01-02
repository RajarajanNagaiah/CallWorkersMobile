import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import {
  declineSchedule, getWorkerSchedule, getWorkerSchedules, sendScheduleQuote, startScheduleVisit, withdrawScheduleQuote, type WorkerScheduleTab
} from "../../api/schedules";
import type { ScheduleVisit, WorkerScheduleDetail, WorkerScheduleItem } from "../../api/types";
import { getWorkerPlans, type WorkerPlans } from "../../api/plans";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import type { WorkerStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { ChangeCards, manageable, StopJobPopup, VisitActionsPopup } from "../customer/ScheduleManage";
import { Chip, dayText, repeatText, slotText } from "../customer/scheduleUi";

/*
 * Scheduled jobs – worker side (step 3, 2027-01-01; mockups ScWorkList / ScWorkQuote).
 * The worker sees the area and distance only (never the exact place or who the customer is), sends one price per
 * visit, can change or take it back while prices are open, or say "Not for me". Choosing happens on the customer side.
 */

const TABS: { key: WorkerScheduleTab; label: string }[] = [
  { key: "new", label: "New" },
  { key: "sent", label: "My prices" },
  { key: "closed", label: "Closed" }
];

const MY_STATUS: Record<string, string> = {
  SENT: "Price sent – waiting",
  CHOSEN: "You were chosen 🎉",
  NOT_CHOSEN: "Another worker was chosen",
  WITHDRAWN: "You took the price back",
  EXPIRED: "Closed"
};

const closesText = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function itemState(i: WorkerScheduleItem) {
  if (i.myQuoteStatus) return tr(MY_STATUS[i.myQuoteStatus] ?? i.myQuoteStatus);
  if (i.declined) return tr("Not for me");
  if (i.open) return tr("Prices close {time}", { time: closesText(i.quotesCloseAt) });
  return tr("Closed");
}

// ============================================================================ list

type ListProps = NativeStackScreenProps<WorkerStackParamList, "WorkerSchedules">;

export function WorkerSchedulesScreen({ navigation }: ListProps) {
  const styles = useStyles();
  const [tab, setTab] = useState<WorkerScheduleTab>("new");
  const list = useQuery<WorkerScheduleItem[], ApiError>({
    queryKey: ["worker", "schedules", tab],
    queryFn: () => getWorkerSchedules(tab),
    refetchInterval: 60_000
  });
  const rows = list.data ?? [];
  const plans = useQuery<WorkerPlans, ApiError>({ queryKey: ["worker", "plans"], queryFn: getWorkerPlans, staleTime: 60_000 });
  const plan = plans.data?.planAheadAvailable ? plans.data.planAhead : null;
  const needPlan = !!plan && plans.data?.planAheadRequired && plan.status !== "ACTIVE";

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      {plan ? (
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate("WorkerPlans")}
          style={({ pressed }) => [styles.planStrip, needPlan && styles.planStripNeed, pressed && styles.pressed]}>
          <Text style={[styles.planText, needPlan && styles.planTextNeed]}>
            {needPlan
              ? `📅 ${tr("Join Plan ahead (₹{n}/month) to get advance jobs", { n: plan.monthlyFee })} ›`
              : plan.status === "ACTIVE" ? `📅 ${tr("Plan ahead active · {n} days left", { n: plan.daysLeft ?? 0 })} ›` : `📅 ${tr("My plans")} ›`}
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.tabs} accessibilityRole="tablist">
        {TABS.map((t) => <Chip key={t.key} text={tr(t.label)} selected={tab === t.key} onPress={() => setTab(t.key)} />)}
      </View>
      {list.isPending ? <Loading text={tr("Loading…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {!list.isPending && !list.error && rows.length === 0 ? (
        <Banner text={tab === "new"
          ? tr("No new requests. When a customer near you books a job for later, it comes here.")
          : tab === "sent" ? tr("You have no prices waiting.") : tr("Nothing here yet.")} />
      ) : null}
      {rows.map((i) => i.locked ? (
        // Read-only: someone else was chosen, or the request closed. Nothing about the job is shown.
        <View key={i.seriesId} style={[styles.card, styles.cardLocked]} accessibilityState={{ disabled: true }}>
          <View style={styles.head}>
            <Text style={[styles.title, styles.mutedText]} numberOfLines={1}>{i.category}</Text>
            <Text style={styles.lockPill}>{i.locked === "ALREADY_BOOKED" ? `✓ ${tr("Already booked")}` : tr("Closed")}</Text>
          </View>
          {i.myPrice ? <Text style={styles.small}>{tr("Your price: ₹{n} per visit", { n: i.myPrice })}</Text> : null}
        </View>
      ) : (
        <Pressable key={i.seriesId} accessibilityRole="button" onPress={() => navigation.navigate("WorkerScheduleDetail", { seriesId: i.seriesId })}
          style={({ pressed }) => [styles.card, !i.seen && i.open && styles.cardNew, pressed && styles.pressed]}>
          <View style={styles.head}>
            <Text style={styles.title} numberOfLines={1}>{!i.seen && i.open ? "🔵 " : ""}{i.category}</Text>
            <Text style={styles.km}>{i.distanceKm} km</Text>
          </View>
          <Text style={styles.line}>📅 {dayText(i.startDate)} · {slotText(i.slotStart, i.slotEnd)}</Text>
          <Text style={styles.small}>🔁 {repeatText(i)}{i.area ? ` · 📍 ${i.area}` : ""}</Text>
          <Text style={styles.desc} numberOfLines={2}>{i.description}</Text>
          <View style={styles.head}>
            <Text style={styles.small}>{itemState(i)}</Text>
            {i.myPrice ? <Text style={styles.price}>₹{i.myPrice}</Text> : null}
          </View>
        </Pressable>
      ))}
    </Screen>
  );
}

// ============================================================================ one request + price

type DetailProps = NativeStackScreenProps<WorkerStackParamList, "WorkerScheduleDetail">;

/** Visit start window: 2 h before the slot until it ends (the server checks it again). Phone in IST. */
function visitWindow(v: ScheduleVisit) {
  const [y, m, d] = v.date.split("-").map(Number);
  const at = (hhmm: string) => new Date(y, (m ?? 1) - 1, d ?? 1, Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))).getTime();
  return { from: at(v.slotStart) - 2 * 3600_000, until: at(v.slotEnd) };
}

const VISIT_STATUS: Record<string, string> = {
  PLANNED: "Planned", BOOKED: "Started", DONE: "Done", SKIPPED: "Skipped", CANCELLED: "Cancelled", MISSED: "Missed", NOT_HOME: "Not home"
};

export function WorkerScheduleDetailScreen({ route, navigation }: DetailProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { seriesId } = route.params;
  const q = useQuery<WorkerScheduleDetail, ApiError>({ queryKey: ["worker", "schedules", "one", seriesId], queryFn: () => getWorkerSchedule(seriesId) });
  const [price, setPrice] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // "Start this visit" appears by itself when the window opens.
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionVisit, setActionVisit] = useState<ScheduleVisit | null>(null);
  const [stopOpen, setStopOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const refresh = () => {
    setActionVisit(null);
    setStopOpen(false);
    void q.refetch();
    void queryClient.invalidateQueries({ queryKey: ["worker", "schedules"] });
  };
  const done = (d: WorkerScheduleDetail) => {
    queryClient.setQueryData(["worker", "schedules", "one", seriesId], d);
    void queryClient.invalidateQueries({ queryKey: ["worker", "schedules"] });
    setEditing(false);
  };
  const send = useMutation<WorkerScheduleDetail, ApiError, { p: number; m?: string }>({
    mutationFn: ({ p, m }) => sendScheduleQuote(seriesId, p, m),
    onSuccess: done
  });
  const withdraw = useMutation<WorkerScheduleDetail, ApiError, void>({ mutationFn: () => withdrawScheduleQuote(seriesId), onSuccess: done });
  const decline = useMutation<WorkerScheduleDetail, ApiError, void>({ mutationFn: () => declineSchedule(seriesId), onSuccess: done });
  const start = useMutation<{ bookingId: number }, ApiError, number>({
    mutationFn: startScheduleVisit,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["worker"] });
      navigation.navigate("WorkerHome");
    }
  });

  if (q.isPending) return <Loading text={tr("Loading…")} />;
  const d = q.data;
  if (!d) return <Screen><Banner tone="error" text={q.error?.message ?? tr("Not found.")} /></Screen>;

  const priceText = price ?? (d.myPrice ? String(d.myPrice) : d.budgetAmount ? String(d.budgetAmount) : "");
  const messageText = message ?? d.myMessage ?? "";
  const value = Number(priceText);
  const priceBad = !priceText || !Number.isFinite(value) || value < 50;
  const showForm = d.open && (d.myQuoteStatus !== "SENT" || editing);
  const total = !priceBad && d.totalVisits > 1 ? value * d.totalVisits : null;
  const error = send.error ?? withdraw.error ?? decline.error ?? start.error;
  const mine = d.myQuoteStatus === "CHOSEN" && d.status === "CONFIRMED";
  const next = mine ? d.visits.find((v) => v.status === "PLANNED" || v.status === "BOOKED") : undefined;
  const canStart = !!next && next.status === "PLANNED" && nowMs >= visitWindow(next).from && nowMs <= visitWindow(next).until;

  const askWithdraw = () =>
    Alert.alert(tr("Take your price back?"), tr("The customer will not see it. You can send again while prices are open."), [
      { text: tr("Keep"), style: "cancel" },
      { text: tr("Take back"), style: "destructive", onPress: () => withdraw.mutate() }
    ]);

  const footer = showForm ? (
    <View style={styles.foot}>
      <Button title={d.myQuoteStatus === "SENT" ? tr("Update price") : `📨 ${tr("Send price")}`} disabled={priceBad} loading={send.isPending}
        onPress={() => send.mutate({ p: Math.round(value), m: messageText.trim() || undefined })} />
      {!d.myQuoteStatus && !d.declined ? (
        <Button title={tr("Not for me")} variant="link" onPress={() => decline.mutate()} loading={decline.isPending} />
      ) : null}
    </View>
  ) : d.open && d.myQuoteStatus === "SENT" ? (
    <View style={styles.footRow}>
      <Button title={tr("Change price")} variant="secondary" onPress={() => setEditing(true)} style={styles.flex} />
      <Button title={tr("Take back")} variant="secondary" onPress={askWithdraw} loading={withdraw.isPending} style={styles.flex} />
    </View>
  ) : canStart && next ? (
    <View style={styles.foot}>
      <Button title={`🛵 ${tr("Start this visit")}`} loading={start.isPending} onPress={() => start.mutate(next.visitId)} />
      <Text style={styles.small}>{tr("Go online first. The customer then shares the exact place, like a normal job.")}</Text>
    </View>
  ) : undefined;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} footer={footer}>
      {mine && next ? (
        <View style={styles.next}>
          <Text style={styles.statusText}>{tr("Next visit")}: {dayText(next.date)} · {slotText(next.slotStart, next.slotEnd)}</Text>
          <Text style={styles.small}>
            {next.status === "BOOKED" ? tr("Started – open it from your home screen.")
              : canStart ? tr("You can start it now.") : tr("“Start this visit” appears 2 hours before the time.")}
          </Text>
        </View>
      ) : null}
      <View style={styles.head}>
        <Text style={styles.h1}>{d.category}</Text>
        <Text style={styles.km}>{d.distanceKm} km</Text>
      </View>
      <View style={styles.card}>
        <Text style={styles.line}>📅 {dayText(d.startDate)} · {slotText(d.slotStart, d.slotEnd)}</Text>
        <Text style={styles.small}>🔁 {repeatText(d)}</Text>
        {d.area ? <Text style={styles.small}>📍 {d.area} · {tr("exact place after you are chosen")}</Text> : null}
        {d.budgetAmount ? <Text style={styles.small}>💰 {tr("Customer's budget: ₹{n} per visit", { n: d.budgetAmount })}</Text> : null}
        <Text style={styles.desc}>{d.description}</Text>
      </View>

      <View style={styles.status}>
        <Text style={styles.statusText}>{itemState(d)}</Text>
        <Text style={styles.small}>{tr("{n} worker(s) have sent a price.", { n: d.quotes })}</Text>
        {d.myPrice && d.myQuoteStatus === "SENT" && !editing ? (
          <Text style={styles.price}>{tr("Your price: ₹{n} per visit", { n: d.myPrice })}</Text>
        ) : null}
      </View>

      {showForm ? (
        <>
          <TextField label={tr("Your price per visit (₹)")} value={priceText} keyboardType="number-pad" maxLength={6}
            onChangeText={(t) => setPrice(t.replace(/[^0-9]/g, ""))}
            error={priceText && priceBad ? tr("At least ₹50.") : undefined}
            hint={total ? tr("{v} visits × ₹{p} = ₹{t} in all", { v: d.totalVisits, p: value, t: total }) : undefined} />
          <TextField label={tr("Message to the customer (optional)")} value={messageText} onChangeText={setMessage} multiline tamil maxLength={300}
            placeholder={tr("e.g. I bring my own tools; 5 years experience")}
            hint={tr("No phone number – the customer can call you in the app once you are chosen.")} style={styles.msg} />
          <Text style={styles.small}>{tr("Payment is from the customer to you, after each visit. MaasilV takes nothing from it.")}</Text>
        </>
      ) : null}

      {d.myQuoteStatus === "CHOSEN" ? (
        <Button title={`💬 ${tr("Messages with the customer")}`} variant="secondary"
          onPress={() => navigation.navigate("ScheduleChat", { seriesId: d.seriesId, role: "worker" })} />
      ) : null}
      {d.changes?.length ? <ChangeCards role="worker" changes={d.changes} onDone={refresh} /> : null}

      {d.visits.length > 1 || mine ? (
        <>
          <Text style={styles.h2}>{tr("Visits")}</Text>
          {d.canManage ? <Text style={styles.small}>{tr("Tap a planned visit to ask to move it or to cancel it.")}</Text> : null}
          {d.visits.map((v) => {
            const can = !!d.canManage && manageable(v, nowMs);
            return (
              <Pressable key={v.visitId} disabled={!can} accessibilityRole={can ? "button" : undefined} onPress={() => setActionVisit(v)}
                style={({ pressed }) => [pressed && styles.pressed]}>
                <Text style={[styles.visit, can && styles.visitLink]}>
                  {v.visitNo}. {dayText(v.date)} · {slotText(v.slotStart, v.slotEnd)}{mine ? ` · ${tr(VISIT_STATUS[v.status] ?? v.status)}` : ""}{can ? "  ⋯" : ""}
                </Text>
              </Pressable>
            );
          })}
          {d.canManage ? <Button title={tr("Stop this job")} variant="link" onPress={() => setStopOpen(true)} /> : null}
        </>
      ) : null}
      {actionVisit ? (
        <VisitActionsPopup role="worker" visit={actionVisit} nowMs={nowMs} strikeHours={d.strikeHours}
          onDone={refresh} onClose={() => setActionVisit(null)} />
      ) : null}
      {stopOpen ? <StopJobPopup seriesId={d.seriesId} strikeHours={d.strikeHours} onDone={refresh} onClose={() => setStopOpen(false)} /> : null}

      {error ? <Banner tone="error" text={error.message} /> : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1 },
  tabs: { flexDirection: "row", gap: 8, marginBottom: 12 },
  card: { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 4, marginBottom: 10 },
  cardNew: { borderColor: c.accent, borderWidth: 2 },
  planStrip: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10, backgroundColor: "#2F80ED1A", borderWidth: 1, borderColor: "#2F80ED" },
  planStripNeed: { backgroundColor: "#2F80ED" },
  planText: { fontFamily: fonts.bold, fontSize: 13.5, color: c.text },
  planTextNeed: { color: "#FFFFFF" },
  cardLocked: { backgroundColor: c.surfaceAlt, opacity: 0.7 },
  mutedText: { color: c.muted },
  lockPill: { fontFamily: fonts.extrabold, fontSize: 11.5, color: c.muted, backgroundColor: c.surface, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  pressed: { opacity: 0.85 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  h1: { flex: 1, fontFamily: fonts.extrabold, fontSize: 22, color: c.text, marginBottom: 8 },
  h2: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text, marginTop: 12, marginBottom: 6 },
  title: { flex: 1, fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  km: { fontFamily: fonts.extrabold, fontSize: 14, color: c.chipInk, backgroundColor: c.chipBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: "hidden" },
  line: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: c.muted },
  desc: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text, marginTop: 4 },
  price: { fontFamily: fonts.extrabold, fontSize: 16, color: c.success },
  next: { padding: 14, borderRadius: 18, backgroundColor: c.successBg, gap: 4, marginBottom: 12 },
  status: { padding: 14, borderRadius: 18, backgroundColor: c.chipBg, gap: 4, marginBottom: 12 },
  statusText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.chipInk },
  msg: { minHeight: 72, textAlignVertical: "top" },
  visit: { fontFamily: fonts.regular, fontSize: 14, color: c.text, paddingVertical: 6 },
  visitLink: { color: c.link, fontFamily: fonts.bold },
  foot: { gap: 4 },
  footRow: { flexDirection: "row", gap: 10 }
}));
