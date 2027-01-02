import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { cancelSchedule, chooseScheduleQuote, createSchedule, getSchedule, getScheduleQuotes, getSchedules } from "../../api/schedules";
import type { CreateScheduleRequest, RepeatKind, ScheduleDetail, ScheduleQuote, ScheduleQuotes, ScheduleSummary, ScheduleVisit } from "../../api/types";
import { useJobSettings } from "../../components/JobDetails";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { fonts, makeStyles } from "../../theme";
import { Avatar, ServiceChip } from "./customerUi";
import { ChangeCards, manageable, VisitActionsPopup } from "./ScheduleManage";
import {
  Chip, dayText, EXACT_HOURS, hhmm, hourText, isoDate, monthKey, monthText, parseDate, REPEAT_LABEL, repeatText, slotText, SLOTS, WEEKDAYS
} from "./scheduleUi";

/*
 * Scheduled jobs – customer side (step 2, 2027-01-01; mockups ScCustWhen / ScCustDetails / ScCustList).
 * The customer picks a day, a time slot and how often; every paid worker of that service within 10 km is asked for
 * a price. The exact place stays hidden from workers until one is chosen and the customer agrees (later steps).
 */

const DESC_MIN = 10;
const DESC_MAX = 2000;
const STATUS: Record<string, { text: string; tone: "info" | "success" | "warning" | "muted" }> = {
  QUOTING: { text: "Waiting for prices", tone: "info" },
  NO_QUOTES: { text: "No prices came", tone: "warning" },
  CONFIRMED: { text: "Worker chosen", tone: "success" },
  PAUSED: { text: "Paused", tone: "warning" },
  COMPLETED: { text: "Completed", tone: "muted" },
  CANCELLED: { text: "Cancelled", tone: "muted" },
  EXPIRED: { text: "Expired", tone: "muted" }
};

function StatusPill({ status }: { status: string }) {
  const styles = useStyles();
  const s = STATUS[status] ?? { text: status, tone: "muted" as const };
  return <Text style={[styles.pill, styles[`pill_${s.tone}`]]}>{tr(s.text)}</Text>;
}

// ============================================================================ new request

type ReqProps = NativeStackScreenProps<CustomerStackParamList, "ScheduleRequest">;

export function ScheduleRequestScreen({ route, navigation }: ReqProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const category = useBookingDraft((s) => s.category);
  const location = useBookingDraft((s) => s.location);
  const js = useJobSettings().data;

  const minLead = js?.scheduleMinLeadHours ?? 4;
  const maxDays = js?.scheduleMaxDaysAhead ?? 365;
  const maxVisits = js?.scheduleMaxVisits ?? 52;
  const repeats = (js?.scheduleRepeats?.length ? js.scheduleRepeats : ["ONCE"]) as RepeatKind[];
  const detailsRequired = js?.scheduleDetailsRequired ?? true;

  const [earliest] = useState(() => Date.now() + minLead * 3600_000);
  const days = useMemo(() => {
    const out: string[] = [];
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    for (let i = 0; i <= maxDays; i++) {
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
      // A day is offered only if some time on it (up to the 9 pm slot) is far enough ahead.
      if (new Date(day.getFullYear(), day.getMonth(), day.getDate(), 21).getTime() >= earliest) out.push(isoDate(day));
    }
    return out;
  }, [maxDays, earliest]);

  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ start: number; end: number } | null>(null);
  const [exact, setExact] = useState(false);
  const [repeat, setRepeat] = useState<RepeatKind>("ONCE");
  const [weekDays, setWeekDays] = useState(0);
  const [visits, setVisits] = useState(4);
  const [description, setDescription] = useState(route.params?.notes ?? "");
  const [budget, setBudget] = useState("");

  // Up to 12 months ahead: pick the month first, then the day (no long strip of 365 days).
  const months = useMemo(() => [...new Set(days.map(monthKey))], [days]);
  const shownMonth = month ?? (date ? monthKey(date) : months[0] ?? null);
  const monthDays = useMemo(() => days.filter((d) => monthKey(d) === shownMonth), [days, shownMonth]);
  const day = date ?? days[0] ?? null;
  const slotOk = (start: number) => !!day && new Date(parseDate(day).setHours(start)).getTime() >= earliest;
  const chosenSlot = slot && slotOk(slot.start) ? slot : null;

  // Weekly: the chosen day's weekday is always one of the days.
  const dayBit = day ? 1 << parseDate(day).getDay() : 0;
  const weekBits = weekDays | dayBit;

  const key = useRef<string | null>(null);
  useEffect(() => {
    key.current = null;
  }, [day, chosenSlot?.start, chosenSlot?.end, repeat, weekBits, visits, description, budget]);

  const create = useMutation<ScheduleDetail, ApiError, CreateScheduleRequest>({
    mutationFn: createSchedule,
    onSuccess: (s) => {
      key.current = null;
      void queryClient.invalidateQueries({ queryKey: ["schedules"] });
      queryClient.setQueryData(["schedules", s.seriesId], s);
      useBookingDraft.getState().reset();
      navigation.reset({ index: 1, routes: [{ name: "CustomerHome" }, { name: "ScheduleDetail", params: { seriesId: s.seriesId } }] });
    }
  });

  if (!category || !location) {
    return (
      <Screen>
        <Banner text={tr("Choose a service and the place first.")} />
        <Button title={tr("Choose a service")} onPress={() => navigation.replace("SelectCategory")} />
      </Screen>
    );
  }
  if (js && !js.scheduleEnabled) {
    return (
      <Screen>
        <Banner tone="warning" text={tr("Booking for later is not available right now.")} />
        <Button title={tr("Back")} onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  const desc = description.trim();
  const descShort = detailsRequired ? desc.length < DESC_MIN : desc.length === 0;
  const budgetValue = budget.trim() ? Number(budget.trim()) : undefined;
  const budgetBad = budgetValue !== undefined && (!Number.isFinite(budgetValue) || budgetValue <= 0);
  const canSend = !!day && !!chosenSlot && !descShort && !budgetBad && desc.length <= DESC_MAX;

  const send = () => {
    if (!canSend || !day || !chosenSlot) return;
    key.current ??= Crypto.randomUUID();
    create.mutate({
      categoryId: category.categoryId,
      latitude: location.latitude,
      longitude: location.longitude,
      description: desc,
      ...(budgetValue ? { budgetAmount: Math.round(budgetValue) } : {}),
      repeatKind: repeat,
      ...(repeat === "WEEKLY" ? { repeatDays: weekBits } : {}),
      ...(repeat !== "ONCE" ? { visitCount: visits } : {}),
      startDate: day,
      slotStart: hhmm(chosenSlot.start),
      slotEnd: hhmm(chosenSlot.end),
      idempotencyKey: key.current
    });
  };

  const summary = day && chosenSlot
    ? `${dayText(day)} · ${hourText(chosenSlot.start)}–${hourText(chosenSlot.end)}` +
      (repeat === "ONCE" ? "" : ` · ${repeatText({ repeatKind: repeat, repeatDays: weekBits, totalVisits: visits })}`)
    : null;

  return (
    <Screen
      footer={
        <View style={styles.foot}>
          {!canSend ? (
            <Text style={styles.footHint}>
              {!chosenSlot ? tr("Choose a time.") : descShort ? tr("Describe the job (at least {n} letters).", { n: DESC_MIN }) : budgetBad ? tr("Check the budget.") : ""}
            </Text>
          ) : null}
          <Button title={create.isPending ? tr("Sending…") : `📨 ${tr("Ask for prices")}`} onPress={send} disabled={!canSend} loading={create.isPending} />
        </View>
      }
    >
      <View style={styles.row}>
        <ServiceChip name={category.categoryName} />
        <Text style={styles.small}>📍 {location.source === "GPS" ? tr("Current location") : tr("Place on the map")}</Text>
      </View>

      <Text style={styles.h2}>{tr("Which day?")}</Text>
      {months.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
          {months.map((m) => <Chip key={m} text={monthText(m)} selected={m === shownMonth} onPress={() => setMonth(m)} />)}
        </ScrollView>
      ) : null}
      <ScrollView key={shownMonth ?? "none"} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hRow}>
        {monthDays.map((d) => <Chip key={d} text={dayText(d)} selected={d === day} onPress={() => setDate(d)} />)}
      </ScrollView>

      <Text style={styles.h2}>{tr("What time?")}</Text>
      <View style={styles.wrap}>
        {SLOTS.map((s) => (
          <Chip key={s.key} text={`${tr(s.label)} ${hourText(s.start)}–${hourText(s.end)}`} disabled={!slotOk(s.start)}
            selected={!exact && chosenSlot?.start === s.start && chosenSlot.end === s.end}
            onPress={() => { setExact(false); setSlot({ start: s.start, end: s.end }); }} />
        ))}
        <Chip text={`⏱ ${tr("Exact time")}`} selected={exact} onPress={() => { setExact(true); setSlot(null); }} />
      </View>
      {exact ? (
        <View style={styles.wrap}>
          {EXACT_HOURS.map((h) => (
            <Chip key={h} text={hourText(h)} disabled={!slotOk(h)} selected={chosenSlot?.start === h && chosenSlot.end === h + 1}
              onPress={() => setSlot({ start: h, end: h + 1 })} />
          ))}
        </View>
      ) : null}
      <Text style={styles.small}>{tr("At least {n} hours from now.", { n: minLead })}</Text>

      {repeats.length > 1 ? (
        <>
          <Text style={styles.h2}>{tr("How often?")}</Text>
          <View style={styles.wrap}>
            {repeats.map((r) => <Chip key={r} text={tr(REPEAT_LABEL[r])} selected={repeat === r} onPress={() => setRepeat(r)} />)}
          </View>
        </>
      ) : null}
      {repeat === "WEEKLY" ? (
        <View style={styles.wrap}>
          {WEEKDAYS.map((w, i) => {
            const bit = 1 << i;
            return <Chip key={w} text={tr(w)} selected={(weekBits & bit) !== 0} disabled={bit === dayBit}
              onPress={() => setWeekDays((v) => v ^ bit)} />;
          })}
        </View>
      ) : null}
      {repeat !== "ONCE" ? (
        <View style={styles.stepper}>
          <Text style={styles.label}>{tr("Number of visits")}</Text>
          <Button title="−" variant="secondary" onPress={() => setVisits((v) => Math.max(2, v - 1))} disabled={visits <= 2} style={styles.stepBtn} />
          <Text style={styles.stepValue} accessibilityLiveRegion="polite">{visits}</Text>
          <Button title="+" variant="secondary" onPress={() => setVisits((v) => Math.min(maxVisits, v + 1))} disabled={visits >= maxVisits} style={styles.stepBtn} />
        </View>
      ) : null}

      <Text style={styles.h2}>{tr("Job details")}</Text>
      <TextField
        label={detailsRequired ? tr("What needs to be done?") : tr("What needs to be done? (optional)")}
        placeholder={tr("e.g. Clean 2 bathrooms; fix the kitchen tap; bring a ladder")}
        value={description}
        onChangeText={setDescription}
        multiline
        tamil
        maxLength={DESC_MAX}
        style={styles.notes}
        hint={tr("Clear details give you better prices. No phone number or address, please.")}
      />
      <TextField
        label={tr("Your budget per visit (optional)")}
        placeholder="₹"
        value={budget}
        onChangeText={(t) => setBudget(t.replace(/[^0-9]/g, ""))}
        keyboardType="number-pad"
        maxLength={7}
        error={budgetBad ? tr("Check the budget.") : undefined}
      />

      {summary ? (
        <View style={styles.summary}>
          <Text style={styles.summaryTitle}>{tr("Summary")}</Text>
          <Text style={styles.summaryText}>{summary}</Text>
          <Text style={styles.small}>
            {tr("Workers within 10 km get your request and send a price. You compare and choose. Payment is to the worker, after each visit.")}
          </Text>
        </View>
      ) : null}

      {create.error ? <Banner tone="error" text={create.error.message} /> : null}
      {create.error?.isNetworkError ? <Text style={styles.small}>{tr("Tapping again is safe: the same request is not sent twice.")}</Text> : null}
    </Screen>
  );
}

// ============================================================================ my scheduled jobs

type ListProps = NativeStackScreenProps<CustomerStackParamList, "MySchedules">;

export function MySchedulesScreen({ navigation }: ListProps) {
  const styles = useStyles();
  const list = useQuery<ScheduleSummary[], ApiError>({ queryKey: ["schedules", "list"], queryFn: getSchedules });
  if (list.isPending) return <Loading text={tr("Loading…")} />;
  const rows = list.data ?? [];
  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {!list.error && rows.length === 0 ? <Banner text={tr("No scheduled jobs yet. On “Find worker”, choose “Later” to book a day and time.")} /> : null}
      {rows.map((s) => (
        <Pressable key={s.seriesId} accessibilityRole="button" onPress={() => navigation.navigate("ScheduleDetail", { seriesId: s.seriesId })}
          style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle} numberOfLines={1}>{s.category}</Text>
            <StatusPill status={s.status} />
          </View>
          <Text style={styles.cardLine}>📅 {dayText(s.nextVisitDate ?? s.startDate)} · {slotText(s.slotStart, s.slotEnd)}</Text>
          <Text style={styles.small}>🔁 {repeatText(s)}</Text>
          {s.status === "QUOTING" ? (
            <Text style={styles.small}>💬 {tr("{q} price(s) from {n} worker(s) asked", { q: s.quotes, n: s.invitedWorkers })}</Text>
          ) : null}
          {s.chosenWorkerName ? <Text style={styles.small}>👷 {s.chosenWorkerName}{s.pricePerVisit ? ` · ₹${s.pricePerVisit}` : ""}</Text> : null}
        </Pressable>
      ))}
    </Screen>
  );
}

// ============================================================================ one request

type DetailProps = NativeStackScreenProps<CustomerStackParamList, "ScheduleDetail">;

const VISIT_STATUS: Record<string, string> = {
  PLANNED: "Planned", BOOKED: "Started", DONE: "Done", SKIPPED: "Skipped", CANCELLED: "Cancelled", MISSED: "Missed", NOT_HOME: "Not home"
};

export function ScheduleDetailScreen({ route, navigation }: DetailProps) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { seriesId } = route.params;
  const q = useQuery<ScheduleDetail, ApiError>({
    queryKey: ["schedules", seriesId],
    queryFn: () => getSchedule(seriesId),
    refetchInterval: (query) => (query.state.data?.status === "QUOTING" ? 30_000 : false)
  });
  const cancel = useMutation<ScheduleDetail, ApiError, void>({
    mutationFn: () => cancelSchedule(seriesId),
    onSuccess: (s) => {
      queryClient.setQueryData(["schedules", seriesId], s);
      void queryClient.invalidateQueries({ queryKey: ["schedules", "list"] });
    }
  });
  // Step 6: the visit whose skip / move popup is open, and a clock for "not started yet".
  const [actionVisit, setActionVisit] = useState<ScheduleVisit | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const refresh = () => {
    setActionVisit(null);
    void q.refetch();
  };

  if (q.isPending) return <Loading text={tr("Loading…")} />;
  const s = q.data;
  if (!s) return <Screen><Banner tone="error" text={q.error?.message ?? tr("Not found.")} /></Screen>;

  const closes = new Date(s.quotesCloseAt).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const confirmed = s.status === "CONFIRMED";
  const askCancel = () =>
    Alert.alert(confirmed ? tr("Stop this job?") : tr("Cancel this request?"),
      confirmed ? tr("All remaining visits are cancelled and your worker is told. A visit already started stays as it is.")
        : tr("Workers will stop sending prices. There is no charge."), [
      { text: tr("Keep"), style: "cancel" },
      { text: confirmed ? tr("Stop the job") : tr("Cancel request"), style: "destructive", onPress: () => cancel.mutate() }
    ]);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}
      footer={s.canCancel ? <Button title={confirmed ? tr("Stop this job") : tr("Cancel request")} variant="secondary" onPress={askCancel} loading={cancel.isPending} /> : undefined}>
      <View style={styles.cardHead}>
        <ServiceChip name={s.category} />
        <StatusPill status={s.status} />
      </View>

      {s.status === "QUOTING" ? (
        <View style={styles.summary}>
          <Text style={styles.big}>{s.quotes}</Text>
          <Text style={styles.summaryText}>{tr("price(s) received · {n} worker(s) asked", { n: s.invitedWorkers })}</Text>
          <Text style={styles.small}>{tr("Prices close: {time}. You can compare and choose when prices come.", { time: closes })}</Text>
          {s.invitedWorkers === 0 ? <Banner tone="warning" text={tr("No worker of this service has joined yet. We keep asking new workers every day.")} /> : null}
        </View>
      ) : null}
      {s.status === "NO_QUOTES" ? (
        <View style={styles.gap}>
          <Banner tone="warning" text={tr("No worker sent a price. Search now, or ask again with another day or time.")} />
          <Button title={tr("Find a worker now")} onPress={() => {
            useBookingDraft.getState().setCategory({ categoryId: s.categoryId, categoryName: s.category });
            navigation.navigate("ConfirmLocation");
          }} />
        </View>
      ) : null}

      {s.status === "CONFIRMED" && s.chosenWorkerName ? (
        <View style={styles.chosen}>
          <Avatar name={s.chosenWorkerName} size={46} />
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{s.chosenWorkerName}</Text>
            <Text style={styles.small}>{tr("Your worker · ₹{n} per visit", { n: s.pricePerVisit ?? 0 })}</Text>
          </View>
        </View>
      ) : null}
      {s.chosenWorkerId && ["CONFIRMED", "COMPLETED", "CANCELLED", "EXPIRED"].includes(s.status) ? (
        <Button title={`💬 ${tr("Messages with {name}", { name: s.chosenWorkerName ?? tr("your worker") })}`} variant="secondary"
          onPress={() => navigation.navigate("ScheduleChat", { seriesId: s.seriesId, role: "customer" })} />
      ) : null}
      {s.status === "CONFIRMED" ? (
        <Text style={styles.small}>{tr("The day before each visit we remind you both. Share the exact place then. Pay the worker after each visit.")}</Text>
      ) : null}

      {s.status === "QUOTING" && s.quotes > 0 ? <QuotesList seriesId={s.seriesId} /> : null}
      {s.changes?.length ? <ChangeCards role="customer" changes={s.changes} onDone={refresh} /> : null}
      {s.canManage ? <Text style={styles.small}>{tr("Tap a planned visit to skip it or ask to move it.")}</Text> : null}

      <View style={styles.card}>
        <Text style={styles.cardLine}>📅 {dayText(s.startDate)} · {slotText(s.slotStart, s.slotEnd)}</Text>
        <Text style={styles.small}>🔁 {repeatText(s)}</Text>
        {s.area ? <Text style={styles.small}>📍 {s.area}</Text> : null}
        {s.budgetAmount ? <Text style={styles.small}>💰 {tr("Your budget: ₹{n} per visit", { n: s.budgetAmount })}</Text> : null}
        <Text style={styles.desc}>{s.description}</Text>
      </View>

      {s.visits.length > 1 || s.status === "CONFIRMED" || s.status === "COMPLETED" ? (
        <>
          <Text style={styles.h2}>{tr("Visits")}</Text>
          {s.visits.map((v) => (
            <Pressable key={v.visitId} disabled={!v.bookingId && !(s.canManage && manageable(v, nowMs))}
              accessibilityRole={v.bookingId || (s.canManage && manageable(v, nowMs)) ? "button" : undefined}
              onPress={() => {
                if (v.bookingId) navigation.navigate("BookingProgress", { bookingId: v.bookingId });
                else if (s.canManage && manageable(v, nowMs)) setActionVisit(v);
              }}
              style={({ pressed }) => [styles.visitRow, pressed && styles.pressed]}>
              <Text style={styles.visitNo}>{v.visitNo}</Text>
              <Text style={styles.visitDate}>{dayText(v.date)} · {slotText(v.slotStart, v.slotEnd)}</Text>
              <Text style={[styles.small, v.bookingId || (s.canManage && manageable(v, nowMs)) ? styles.linkText : null]}>
                {tr(VISIT_STATUS[v.status] ?? v.status)}{v.bookingId ? " ›" : s.canManage && manageable(v, nowMs) ? " ⋯" : ""}
              </Text>
            </Pressable>
          ))}
        </>
      ) : null}

      {cancel.error ? <Banner tone="error" text={cancel.error.message} /> : null}
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {actionVisit ? (
        <VisitActionsPopup role="customer" visit={actionVisit} nowMs={nowMs} freeHours={s.freeCancelHours}
          onDone={refresh} onClose={() => setActionVisit(null)} />
      ) : null}
    </Screen>
  );
}

// ============================================================================ compare and choose (step 4)

function Stars({ q }: { q: ScheduleQuote }) {
  const styles = useStyles();
  return (
    <Text style={styles.small}>
      {q.averageRating !== null ? `★ ${q.averageRating.toFixed(1)} (${q.ratings})` : tr("New worker")} · {tr("{n} jobs done", { n: q.jobsDone })}
      {q.experienceYears ? ` · ${tr("{n} yrs exp", { n: q.experienceYears })}` : ""} · {q.distanceKm} km
    </Text>
  );
}

function QuotesList({ seriesId }: { seriesId: number }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const q = useQuery<ScheduleQuotes, ApiError>({ queryKey: ["schedules", seriesId, "quotes"], queryFn: () => getScheduleQuotes(seriesId), refetchInterval: 30_000 });
  const choose = useMutation<ScheduleDetail, ApiError, number>({
    mutationFn: (quoteId) => chooseScheduleQuote(seriesId, quoteId),
    onSuccess: (d) => {
      queryClient.setQueryData(["schedules", seriesId], d);
      void queryClient.invalidateQueries({ queryKey: ["schedules"] });
    },
    onError: () => void q.refetch()
  });
  const data = q.data;
  if (!data) return q.error ? <Banner tone="error" text={q.error.message} /> : null;

  const ask = (x: ScheduleQuote) =>
    Alert.alert(
      tr("Choose {name}?", { name: x.name }),
      data.totalVisits > 1
        ? tr("₹{p} per visit · {v} visits = ₹{t}. Other workers will be told. You pay the worker after each visit.", { p: x.pricePerVisit, v: data.totalVisits, t: x.total })
        : tr("₹{p} for the visit. Other workers will be told. You pay the worker after the visit.", { p: x.pricePerVisit }),
      [{ text: tr("Back"), style: "cancel" }, { text: tr("Choose"), onPress: () => choose.mutate(x.quoteId) }]
    );

  return (
    <View style={styles.gap}>
      <Text style={styles.h2}>{tr("Compare prices")}</Text>
      {data.received > data.shown ? <Text style={styles.small}>{tr("Best {n} of {m} prices shown.", { n: data.shown, m: data.received })}</Text> : null}
      {data.quotes.map((x) => (
        <View key={x.quoteId} style={styles.card}>
          <View style={styles.cardHead}>
            <Avatar name={x.name} size={42} />
            <View style={styles.flex}>
              <Text style={styles.cardTitle} numberOfLines={1}>{x.name}</Text>
              <Stars q={x} />
            </View>
            <View style={styles.priceBox}>
              <Text style={styles.priceBig}>₹{x.pricePerVisit}</Text>
              <Text style={styles.small}>{data.totalVisits > 1 ? tr("per visit") : tr("total")}</Text>
            </View>
          </View>
          {x.tags.length ? (
            <View style={styles.tagRow}>{x.tags.map((t) => <Text key={t} style={styles.tag}>{tr(t)}</Text>)}</View>
          ) : null}
          {x.message ? <Text style={styles.desc}>“{x.message}”</Text> : null}
          {data.totalVisits > 1 ? <Text style={styles.small}>{tr("{v} visits = ₹{t} in all", { v: data.totalVisits, t: x.total })}</Text> : null}
          {data.canChoose ? (
            <Button title={tr("Choose")} onPress={() => ask(x)} loading={choose.isPending && choose.variables === x.quoteId}
              disabled={choose.isPending} style={styles.chooseBtn} />
          ) : null}
        </View>
      ))}
      {choose.error ? <Banner tone="error" text={choose.error.message} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  chosen: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, backgroundColor: c.successBg, marginBottom: 8 },
  priceBox: { alignItems: "flex-end" },
  priceBig: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
  tag: { fontFamily: fonts.bold, fontSize: 11.5, color: c.chipInk, backgroundColor: c.chipBg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: "hidden" },
  chooseBtn: { marginTop: 8 },
  linkText: { color: c.link, fontFamily: fonts.bold },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 },
  h2: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text, marginTop: 14, marginBottom: 8 },
  hRow: { gap: 8, paddingBottom: 4 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" },
  chipOn: { backgroundColor: c.accent, borderColor: c.accent },
  chipText: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  chipTextOn: { color: c.onAccent },
  dim: { opacity: 0.4 },
  pressed: { opacity: 0.85 },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: c.muted },
  label: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: c.text },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  stepBtn: { minWidth: 52 },
  stepValue: { minWidth: 36, textAlign: "center", fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  notes: { minHeight: 96, textAlignVertical: "top" },
  summary: { padding: 14, borderRadius: 18, backgroundColor: c.chipBg, gap: 6, marginVertical: 10 },
  summaryTitle: { fontFamily: fonts.extrabold, fontSize: 13, color: c.chipInk },
  summaryText: { fontFamily: fonts.bold, fontSize: 15, color: c.text },
  big: { fontFamily: fonts.extrabold, fontSize: 34, color: c.chipInk },
  foot: { gap: 6 },
  footHint: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted, textAlign: "center" },
  card: { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 4, marginBottom: 10 },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 },
  cardTitle: { flex: 1, fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  cardLine: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  desc: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text, marginTop: 6 },
  gap: { gap: 10, marginBottom: 10 },
  pill: { fontFamily: fonts.bold, fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, overflow: "hidden" },
  pill_info: { backgroundColor: c.chipBg, color: c.chipInk },
  pill_success: { backgroundColor: c.successBg, color: c.success },
  pill_warning: { backgroundColor: c.warningBg, color: c.warning },
  pill_muted: { backgroundColor: c.surfaceAlt, color: c.muted },
  visitRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.border },
  visitNo: { width: 26, textAlign: "center", fontFamily: fonts.extrabold, fontSize: 13, color: c.chipInk },
  visitDate: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: c.text }
}));
