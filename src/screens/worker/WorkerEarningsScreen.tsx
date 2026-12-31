import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import type { WorkerEarnings } from "../../api/types";
import { getMyEarnings } from "../../api/worker";
import { money } from "../../components/PriceLock";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import { fonts, makeStyles, useTheme } from "../../theme";

const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * "My earnings" (mockup NxEarn, 2026-12-31): money the worker recorded as received this month, by service, the last
 * 7 days, and what the ₹500 subscription brought. MaasilV never holds job money – this is his own record.
 */
export function WorkerEarningsScreen() {
  const styles = useStyles();
  const { colors, dark } = useTheme();
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const earnings = useQuery<WorkerEarnings, ApiError>({ queryKey: ["worker", "earnings", month], queryFn: () => getMyEarnings(month) });

  const thisMonth = monthKey(new Date());
  const shift = (by: number) => {
    const [y, m] = month.split("-").map(Number);
    const next = monthKey(new Date(y!, m! - 1 + by, 1));
    if (next <= thisMonth) setMonth(next);
  };
  const label = (() => {
    const [y, m] = month.split("-").map(Number);
    return new Date(y!, m! - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  })();

  if (earnings.isPending) return <Loading text={tr("Loading…")} />;
  const e = earnings.data;
  const maxDay = Math.max(1, ...(e?.days ?? []).map((d) => d.amount));
  const best = (e?.days ?? []).reduce((b, d, i, all) => (d.amount > (all[b]?.amount ?? -1) ? i : b), 0);

  return (
    <Screen refreshing={earnings.isRefetching} onRefresh={() => void earnings.refetch()}>
      {earnings.error ? <Banner tone="error" text={earnings.error.message} /> : null}
      <View style={styles.monthRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Previous month")} onPress={() => shift(-1)} hitSlop={10}>
          <Text style={styles.arrow}>‹</Text>
        </Pressable>
        <Text style={styles.month}>{label}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Next month")} disabled={month >= thisMonth} onPress={() => shift(1)} hitSlop={10}>
          <Text style={[styles.arrow, month >= thisMonth && styles.off]}>›</Text>
        </Pressable>
      </View>

      {e ? (
        <>
          <View style={styles.hero} accessible accessibilityLabel={`${tr("Earned")} ${money(e.total)}, ${e.jobs} ${tr("jobs")}`}>
            <Text style={styles.heroSmall}>{tr("as you recorded")}</Text>
            <Text style={styles.heroAmount}>{money(e.total)}</Text>
            <Text style={styles.heroLine}>
              {e.jobs} {tr("jobs")}{e.rating != null ? ` · ★ ${e.rating}` : ""}{e.hoursOnline != null ? ` · ${e.hoursOnline} ${tr("h online")}` : ""}
            </Text>
            {e.subscriptionFee > 0 && e.total > 0 ? (
              <View style={styles.heroPill}>
                <Text style={styles.heroPillText}>💚 {money(e.subscriptionFee)} {tr("subscription")} → {money(e.total)} · {e.timesFee}×</Text>
              </View>
            ) : null}
          </View>

          {month === thisMonth ? (
            <View style={styles.bars} accessible accessibilityLabel={tr("Last 7 days")}>
              {e.days.map((d, i) => {
                const day = new Date(`${d.date}T00:00:00`);
                return (
                  <View key={d.date} style={styles.barCol}>
                    <View style={styles.barBox}>
                      <View style={[styles.bar, {
                        height: `${Math.max(4, (d.amount / maxDay) * 100)}%`,
                        backgroundColor: i === best && d.amount > 0 ? "#FF8A3D" : dark ? "#3A4A5C" : "#D6DEE8"
                      }]} />
                    </View>
                    <Text style={styles.barDay}>{DAY_LETTERS[day.getDay()]}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={styles.list}>
            {e.services.map((s) => (
              <Line key={s.name} icon="🧰" bg={colors.chipBg} title={s.name} sub={`${s.jobs} ${tr("jobs")} · ${tr("avg")} ${money(s.average)}`} value={money(s.amount)} />
            ))}
            {e.travelAmount > 0 ? (
              <Line icon="🚗" bg={colors.surfaceAlt} title={tr("Travel charges")} sub={`${e.travelJobs} ${tr("jobs")}`} value={money(e.travelAmount)} />
            ) : null}
            {e.cancelCharges > 0 ? (
              <Line icon="↩" bg={colors.surfaceAlt} title={tr("Late-cancel charges")} value={money(e.cancelCharges)} />
            ) : null}
            {e.waitingAmount > 0 ? (
              <Line icon="⚠" bg={colors.errorBg} title={tr("Payment not confirmed yet")} sub={`${e.waitingJobs} ${tr("jobs – customer has not answered")}`}
                value={money(e.waitingAmount)} danger />
            ) : null}
            {e.services.length === 0 && e.waitingAmount === 0 ? <Text style={styles.empty}>{tr("No finished jobs this month yet.")}</Text> : null}
          </View>
          <Text style={styles.note}>{tr("Job money goes straight to you. These are the amounts you marked as received.")}</Text>
        </>
      ) : null}
    </Screen>
  );
}

function Line({ icon, bg, title, sub, value, danger }: { icon: string; bg: string; title: string; sub?: string; value: string; danger?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      <View style={[styles.lineIcon, { backgroundColor: bg }]}><Text style={styles.lineIconText}>{icon}</Text></View>
      <View style={styles.flex}>
        <Text style={styles.lineTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={styles.lineSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Text style={[styles.lineValue, danger && { color: colors.danger }]}>{value}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  monthRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6 },
  month: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  arrow: { fontFamily: fonts.extrabold, fontSize: 26, color: c.link, paddingHorizontal: 10 },
  off: { opacity: 0.3 },
  hero: { padding: 16, borderRadius: 20, backgroundColor: "#102A43", gap: 4 },
  heroSmall: { fontFamily: fonts.regular, fontSize: 12.5, color: "#FFFFFF", opacity: 0.8 },
  heroAmount: { fontFamily: fonts.extrabold, fontSize: 34, color: "#FFFFFF" },
  heroLine: { fontFamily: fonts.regular, fontSize: 13, color: "#FFFFFF", opacity: 0.9 },
  heroPill: { marginTop: 6, paddingVertical: 8, paddingHorizontal: 11, borderRadius: 12, backgroundColor: "rgba(46,158,91,0.25)" },
  heroPillText: { fontFamily: fonts.bold, fontSize: 13, color: "#FFFFFF" },
  bars: { flexDirection: "row", gap: 6, height: 110, padding: 10, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  barCol: { flex: 1, alignItems: "center", gap: 4 },
  barBox: { flex: 1, width: "100%", justifyContent: "flex-end" },
  bar: { width: "100%", borderRadius: 6 },
  barDay: { fontFamily: fonts.regular, fontSize: 10, color: c.muted },
  list: { borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: c.border },
  lineIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  lineIconText: { fontSize: 16 },
  lineTitle: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  lineSub: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted },
  lineValue: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  empty: { padding: 14, fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted }
}));
