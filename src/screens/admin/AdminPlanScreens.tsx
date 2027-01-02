import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getIncomeSplit, getPlanAccess, getPlanFunnel, getPlanTiles, getPlanUpcoming, type FunnelKey, type IncomeSplit, type PlanFunnel, type PlanGap, type PlanTiles, type PlanUpcoming } from "../../api/adminPlanInsights";
import type { ApiError } from "../../api/client";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import { NOTICE_COLORS } from "../../notifications/notificationColors";
import { useSettingsStore } from "../../store/settingsStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { LinkText, SectionTitle, StatTile, rupees } from "./adminKit";

/*
 * Step 5 (mockups PzDashBoth / PzDashPlan / PzFunnel / PzRevenue / PzUpcoming, 2027-01-02).
 * One login, one switch: ⚡ now / 📅 plan ahead / both (default, remembered). 6 tiles per view at most.
 * Money only for the Main admin (the server refuses it to others too).
 */

type Nav = { navigate: (screen: string, params?: object) => void };
const ORANGE = NOTICE_COLORS.orange;
const BLUE = NOTICE_COLORS.blue;

const timeText = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export const useCanSeeMoney = () =>
  useQuery({ queryKey: ["admin", "plan-access"], queryFn: getPlanAccess, staleTime: 5 * 60_000 }).data?.canSeeMoney ?? false;

/** ⚡ / 📅 / Both, remembered on this phone. */
export function AdminViewSwitch() {
  const styles = useStyles();
  const { colors } = useTheme();
  const view = useSettingsStore((s) => s.adminView);
  const setView = useSettingsStore((s) => s.setAdminView);
  const items: { key: "now" | "plan" | "both"; label: string }[] = [
    { key: "now", label: `⚡ ${tr("Now")}` }, { key: "plan", label: `📅 ${tr("Plan ahead")}` }, { key: "both", label: tr("Both") }
  ];
  return (
    <View style={[styles.seg, { backgroundColor: colors.surfaceAlt }]} accessibilityRole="tablist">
      {items.map((i) => {
        const sel = view === i.key;
        return (
          <Pressable key={i.key} accessibilityRole="tab" accessibilityState={{ selected: sel }} onPress={() => setView(i.key)}
            style={[styles.segBtn, sel && { backgroundColor: colors.surface }]}>
            <Text style={[styles.segText, { color: sel ? colors.text : colors.muted }]}>{i.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function UpdatedLine({ at }: { at?: string }) {
  const styles = useStyles();
  return at ? <Text style={styles.updated}>↻ {tr("Updated {time} · every minute", { time: timeText(at) })}</Text> : null;
}

function Gaps({ gaps, title }: { gaps: PlanGap[]; title: string }) {
  const styles = useStyles();
  if (!gaps.length) return null;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>🧭 {title}</Text>
      {gaps.map((g) => (
        <View key={`${g.category}-${g.area}`} style={styles.gapRow}>
          <Text style={styles.gapName} numberOfLines={1}>{g.category}</Text>
          <Text style={styles.muted} numberOfLines={1}>{g.area}</Text>
          <Text style={styles.gapPill}>{tr("{n} requests", { n: g.requests })}</Text>
        </View>
      ))}
    </View>
  );
}

/** 📅 block of the dashboard: 6 tiles (full) or 3 (in "Both"), places needing workers, and links. */
export function PlanDashBlock({ compact }: { compact?: boolean }) {
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const money = useCanSeeMoney();
  const q = useQuery<PlanTiles, ApiError>({ queryKey: ["admin", "plan-tiles"], queryFn: getPlanTiles, refetchInterval: 60_000 });
  const d = q.data;
  const list = (tab: "ISSUES" | "OPEN" | "ALL") => navigation.navigate("AdminSchedules", { tab });

  return (
    <>
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {d ? (
        compact ? (
          <View style={styles.grid}>
            <StatTile value={String(d.waitingForPrices)} label={`📅 ${tr("Waiting for prices")}`} sub={tr("{n} new today", { n: d.newToday })} tone="link" onPress={() => list("OPEN")} />
            <StatTile value={String(d.visitsThisWeek)} label={`📅 ${tr("Visits this week")}`} sub={tr("{n} today", { n: d.visitsToday })} tone="link" onPress={() => list("OPEN")} />
            <StatTile value={String(d.problems)} label={`🔴 ${tr("Problems")}`} sub={tr("needs action")} tone={d.problems > 0 ? "danger" : "text"} onPress={() => list("ISSUES")} />
          </View>
        ) : (
          <>
            <UpdatedLine at={d.updatedAt} />
            <View style={styles.grid}>
              <StatTile value={String(d.waitingForPrices)} label={tr("Waiting for prices")} sub={tr("oldest {n} days", { n: d.oldestWaitingDays })} tone="link" onPress={() => list("OPEN")} />
              <StatTile value={String(d.pricesNotChosen)} label={tr("Prices, not chosen")} sub={tr("{n} prices waiting", { n: d.pricesWaiting })} tone="warning" onPress={() => list("OPEN")} />
              <StatTile value={String(d.confirmed)} label={tr("Confirmed")} sub={tr("+{n} this month", { n: d.confirmedThisMonth })} tone="success" onPress={() => list("ALL")} />
            </View>
            <View style={styles.grid}>
              <StatTile value={`${d.visitsToday} / ${d.visitsThisWeek}`} label={tr("Today / this week")} sub={tr("visits")} tone="link" onPress={() => list("OPEN")} />
              <StatTile value={String(d.problems)} label={`🔴 ${tr("Problems")}`} sub={tr("late · missed")} tone={d.problems > 0 ? "danger" : "text"} onPress={() => list("ISSUES")} />
              <StatTile value={String(d.noPrice48h)} label={tr("No price at all")} sub={tr("over 48 hours")} tone={d.noPrice48h > 0 ? "danger" : "text"} onPress={() => list("OPEN")} />
            </View>
            <Gaps gaps={d.gaps} title={tr("No prices here – workers needed")} />
          </>
        )
      ) : q.isPending ? <Loading text={tr("Loading…")} /> : null}
      <View style={styles.links}>
        <LinkText text={`📉 ${tr("Where do we lose them?")} ›`} onPress={() => navigation.navigate("AdminPlanFunnel")} />
        <LinkText text={`🔭 ${tr("Coming up")} ›`} onPress={() => navigation.navigate("AdminPlanUpcoming")} />
        {money ? <LinkText text={`💰 ${tr("Income ⚡ / 📅")} ›`} onPress={() => navigation.navigate("AdminIncome")} /> : null}
      </View>
    </>
  );
}

/** Thin ⚡ / 📅 income bar for the "Both" view (Main admin only). */
export function MoneyBar() {
  const styles = useStyles();
  const navigation = useNavigation<Nav>();
  const money = useCanSeeMoney();
  const q = useQuery<IncomeSplit, ApiError>({ queryKey: ["admin", "income"], queryFn: getIncomeSplit, enabled: money, refetchInterval: 5 * 60_000 });
  if (!money || !q.data) return null;
  const d = q.data;
  const total = d.nowIncome + d.planIncome;
  const nowPart = total > 0 ? (d.nowIncome / total) * 100 : 100;
  return (
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate("AdminIncome")} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.row}>
        <Text style={[styles.cardTitle, styles.flex]}>💰 {tr("This month’s income")}</Text>
        <Text style={styles.mainBadge}>👑 {tr("Main admin only")}</Text>
      </View>
      <View style={styles.bar}>
        <View style={{ width: `${nowPart}%`, backgroundColor: ORANGE }} />
        <View style={{ flex: 1, backgroundColor: BLUE }} />
      </View>
      <View style={styles.row}>
        <Text style={[styles.small, styles.flex]}>⚡ {rupees(d.nowIncome)}</Text>
        <Text style={[styles.small, styles.flex]}>📅 {rupees(d.planIncome)}</Text>
        <Text style={styles.total}>{rupees(total)}</Text>
      </View>
    </Pressable>
  );
}

function DaysChips({ value, onChange }: { value: number; onChange: (d: number) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.chips}>
      {[7, 30, 90].map((d) => (
        <Pressable key={d} accessibilityRole="radio" accessibilityState={{ selected: value === d }} onPress={() => onChange(d)}
          style={[styles.chip, { backgroundColor: value === d ? colors.inverse : colors.surfaceAlt }]}>
          <Text style={[styles.chipText, { color: value === d ? colors.onInverse : colors.text }]}>{tr("{n} days", { n: d })}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const STEP_LABEL: Record<FunnelKey, string> = {
  REQUESTS: "Requests", GOT_PRICE: "Got a price", CHOSEN: "Worker chosen", FIRST_VISIT: "First visit done", ALL_DONE: "All visits done"
};
const DROP_LABEL: Partial<Record<FunnelKey, string>> = {
  GOT_PRICE: "↓ {n} got no price", CHOSEN: "↓ {n} did not choose ({p}%)", FIRST_VISIT: "↓ {n} cancelled / missed"
};

export function AdminPlanFunnelScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [days, setDays] = useState(30);
  const q = useQuery<PlanFunnel, ApiError>({ queryKey: ["admin", "plan-funnel", days], queryFn: () => getPlanFunnel(days) });
  const d = q.data;
  const top = d?.steps[0]?.count ?? 0;
  const chosenDrop = d ? (d.steps[1]?.count ?? 0) - (d.steps[2]?.count ?? 0) : 0;
  const chosenPct = d && (d.steps[1]?.count ?? 0) > 0 ? Math.round((chosenDrop / d.steps[1].count) * 100) : 0;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <DaysChips value={days} onChange={setDays} />
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {q.isPending ? <Loading text={tr("Loading…")} /> : null}
      {d ? (
        <>
          <UpdatedLine at={d.updatedAt} />
          {!d.enoughData ? <Banner text={tr("Not enough data yet ({n} requests). The % will steady after about 20.", { n: top })} /> : null}
          <View style={styles.card}>
            {d.steps.map((s, i) => {
              const prev = i > 0 ? d.steps[i - 1].count : s.count;
              const pct = top > 0 ? Math.round((s.count / top) * 100) : 0;
              const drop = prev - s.count;
              const dropText = i === d.steps.length - 1
                ? (d.stillGoing > 0 ? tr("{n} still going on", { n: d.stillGoing }) : "")
                : DROP_LABEL[s.key] && drop > 0 ? tr(DROP_LABEL[s.key]!, { n: drop, p: chosenPct }) : "";
              return (
                <View key={s.key} style={styles.step}>
                  <View style={styles.row}>
                    <Text style={[styles.stepName, styles.flex]}>{tr(STEP_LABEL[s.key])}</Text>
                    <Text style={styles.stepCount}>{s.count}</Text>
                    <Text style={styles.stepPct}>{pct}%</Text>
                  </View>
                  <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                    <View style={[styles.fill, { width: `${Math.max(pct, s.count > 0 ? 3 : 0)}%` }]} />
                  </View>
                  {dropText ? <Text style={[styles.drop, { color: s.key === "FIRST_VISIT" ? colors.warning : s.key === "ALL_DONE" ? colors.muted : colors.danger }]}>{dropText}</Text> : null}
                </View>
              );
            })}
          </View>
          {d.enoughData && chosenPct >= 30 && d.priceVsBudgetPercent != null && d.priceVsBudgetPercent > 10 ? (
            <Text style={styles.hint}>💡 {tr("{p}% got prices but did not choose → prices too high? The average price is {b}% above the customer’s budget.", { p: chosenPct, b: d.priceVsBudgetPercent })}</Text>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

export function AdminPlanUpcomingScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const [days, setDays] = useState(30);
  const q = useQuery<PlanUpcoming, ApiError>({ queryKey: ["admin", "plan-upcoming", days], queryFn: () => getPlanUpcoming(days) });
  const d = q.data;
  const max = Math.max(1, ...(d?.byCategory.map((c) => c.visits) ?? [1]));
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <DaysChips value={days} onChange={setDays} />
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {q.isPending ? <Loading text={tr("Loading…")} /> : null}
      {d ? (
        <>
          <UpdatedLine at={d.updatedAt} />
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={[styles.cardTitle, styles.flex]}>📅 {tr("Booked visits – next {n} days", { n: d.days })}</Text>
              <Text style={[styles.big, { color: BLUE }]}>{d.visits}</Text>
            </View>
            {d.byCategory.length === 0 ? <Text style={styles.muted}>{tr("No visits booked in this time yet.")}</Text> : null}
            {d.byCategory.map((c) => (
              <View key={c.category} style={styles.row}>
                <Text style={styles.catName} numberOfLines={1}>{c.category}</Text>
                <View style={[styles.catTrack, { backgroundColor: colors.surfaceAlt }]}><View style={[styles.catFill, { width: `${(c.visits / max) * 100}%` }]} /></View>
                <Text style={styles.catCount}>{c.visits}</Text>
              </View>
            ))}
          </View>
          <View style={[styles.card, styles.row]}>
            <Text style={styles.icon}>🔁</Text>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>{tr("Plans due for renewal")}</Text>
              <Text style={styles.muted}>{tr("⚡ {a} · 📅 {b} workers", { a: d.renewNowWorkers, b: d.renewPlanWorkers })}</Text>
            </View>
            {d.renewAmount != null ? <Text style={styles.total}>{rupees(d.renewAmount)}</Text> : null}
          </View>
          <Gaps gaps={d.gaps} title={tr("Not enough workers")} />
          <Text style={styles.sure}>✓ {tr("All of these are already booked – not guesses.")}</Text>
        </>
      ) : null}
    </Screen>
  );
}

export function AdminIncomeScreen() {
  const styles = useStyles();
  const q = useQuery<IncomeSplit, ApiError>({ queryKey: ["admin", "income"], queryFn: getIncomeSplit });
  const d = q.data;
  const totalWorkers = d ? d.nowOnlyWorkers + d.bothWorkers : 0;
  const diff = d ? d.nowIncome - d.nowIncomeLastMonth : 0;
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Text style={styles.mainBanner}>👑 {tr("Only the main admin can see this")}</Text>
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {q.isPending ? <Loading text={tr("Loading…")} /> : null}
      {d ? (
        <>
          <UpdatedLine at={d.updatedAt} />
          <SectionTitle title={`💰 ${d.month}`} />
          <View style={styles.grid}>
            <View style={[styles.moneyBox, { borderColor: ORANGE }]}>
              <Text style={[styles.moneyKey, { color: ORANGE }]}>⚡ {tr("Now ₹500")}</Text>
              <Text style={styles.big}>{rupees(d.nowIncome)}</Text>
              <Text style={styles.muted}>{tr("{n} payments", { n: d.nowPayments })} · {diff >= 0 ? "+" : "−"}{rupees(Math.abs(diff))} {tr("vs last month")}</Text>
            </View>
            <View style={[styles.moneyBox, { borderColor: BLUE }]}>
              <Text style={[styles.moneyKey, { color: BLUE }]}>📅 {tr("Plan ahead")}</Text>
              <Text style={styles.big}>{rupees(d.planIncome)}</Text>
              <Text style={styles.muted}>{tr("{n} payments", { n: d.planPayments })}</Text>
            </View>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>👷 {tr("Worker plans")}</Text>
            <View style={styles.bar}>
              <View style={{ width: `${totalWorkers ? (d.nowOnlyWorkers / totalWorkers) * 100 : 100}%`, backgroundColor: ORANGE }} />
              <View style={{ flex: 1, backgroundColor: BLUE }} />
            </View>
            <View style={styles.row}>
              <Text style={[styles.small, styles.flex]}>⚡ {tr("only")} {d.nowOnlyWorkers}</Text>
              <Text style={styles.small}>⚡+📅 {tr("both")} {d.bothWorkers}</Text>
            </View>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>⏳ {tr("Ending in 7 days")}</Text>
            {d.endingIn7Days.length === 0 ? <Text style={styles.muted}>{tr("No plan ends in the next 7 days.")}</Text> : null}
            {d.endingIn7Days.map((w) => (
              <View key={w.workerId} style={styles.row}>
                <Text style={[styles.small, styles.flex]} numberOfLines={1}>{w.name}{w.category ? ` · ${w.category}` : ""}</Text>
                <Text style={[styles.planTag, { color: w.plans === "BOTH" ? NOTICE_COLORS.red : w.plans === "PLAN" ? BLUE : ORANGE }]}>
                  {w.plans === "BOTH" ? "⚡ + 📅" : w.plans === "PLAN" ? "📅" : "⚡"}
                </Text>
                <Text style={styles.daysLeft}>{w.daysLeft === 0 ? tr("today") : tr("{n} days", { n: w.daysLeft })}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  grid: { flexDirection: "row", gap: 8 },
  seg: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14 },
  segBtn: { flex: 1, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segText: { fontFamily: fonts.extrabold, fontSize: 13 },
  updated: { fontFamily: fonts.medium, fontSize: 11.5, color: c.muted },
  card: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  pressed: { opacity: 0.85 },
  cardTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  muted: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted },
  small: { fontFamily: fonts.medium, fontSize: 13, color: c.text },
  total: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  big: { fontFamily: fonts.extrabold, fontSize: 22, color: c.text },
  mainBadge: { fontFamily: fonts.extrabold, fontSize: 10.5, color: "#8A5300", backgroundColor: "#FFF4E5", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  mainBanner: { fontFamily: fonts.extrabold, fontSize: 12, color: "#8A5300", backgroundColor: "#FFF4E5", padding: 10, borderRadius: 12, overflow: "hidden" },
  bar: { flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden" },
  links: { gap: 4 },
  gapRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  gapName: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: c.text },
  gapPill: { fontFamily: fonts.extrabold, fontSize: 11, color: "#C62828", backgroundColor: "#FDECEA", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  chips: { flexDirection: "row", gap: 8 },
  chip: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  chipText: { fontFamily: fonts.extrabold, fontSize: 13 },
  step: { gap: 4 },
  stepName: { fontFamily: fonts.bold, fontSize: 13.5, color: c.text },
  stepCount: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  stepPct: { width: 44, textAlign: "right", fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  track: { height: 14, borderRadius: 7, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: BLUE, borderRadius: 7 },
  drop: { fontFamily: fonts.extrabold, fontSize: 11.5 },
  hint: { fontFamily: fonts.medium, fontSize: 13, color: "#8A5300", backgroundColor: "#FFF4E5", padding: 12, borderRadius: 14, overflow: "hidden" },
  catName: { width: 120, fontFamily: fonts.medium, fontSize: 12.5, color: c.text },
  catTrack: { flex: 1, height: 10, borderRadius: 5, overflow: "hidden" },
  catFill: { height: "100%", backgroundColor: BLUE },
  catCount: { width: 32, textAlign: "right", fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  icon: { fontSize: 22 },
  sure: { fontFamily: fonts.medium, fontSize: 12, color: c.muted, backgroundColor: c.surfaceAlt, padding: 10, borderRadius: 12, overflow: "hidden" },
  moneyBox: { flex: 1, gap: 2, padding: 12, borderRadius: 16, borderWidth: 2, backgroundColor: c.surface },
  moneyKey: { fontFamily: fonts.extrabold, fontSize: 12 },
  planTag: { fontFamily: fonts.extrabold, fontSize: 12 },
  daysLeft: { width: 60, textAlign: "right", fontFamily: fonts.medium, fontSize: 12.5, color: c.muted }
}));
