import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getDailySummary } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { DailySummary } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { rupees } from "./adminKit";
import { ExportBar } from "./exportKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminDaily">;

/** yyyy-MM-dd of a local date. */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * "Yesterday" (mockup NxDaily, 2026-12-31): one day's numbers and where workers were short. The morning push opens it;
 * ‹ › move a day. Built from existing data (no new table).
 */
export function AdminDailyScreen({ route, navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [date, setDate] = useState(() => route.params?.date ?? iso(new Date(Date.now() - 86_400_000)));
  const summary = useQuery<DailySummary, ApiError>({ queryKey: ["admin", "daily", date], queryFn: () => getDailySummary(date) });

  const today = iso(new Date());
  const move = (by: number) => {
    const d = new Date(`${date}T00:00:00`);
    d.setDate(d.getDate() + by);
    const next = iso(d);
    if (next <= today) setDate(next);
  };
  const label = new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

  const s = summary.data;
  const kpis = s ? [
    { n: String(s.bookings), l: tr("Bookings"), c: colors.text },
    { n: String(s.completed), l: tr("Done"), c: colors.success },
    { n: String(s.noWorker), l: tr("No worker"), c: colors.danger },
    { n: rupees(s.revenue), l: tr("Revenue"), c: colors.text }
  ] : [];

  return (
    <Screen refreshing={summary.isRefetching} onRefresh={() => void summary.refetch()}
      footer={<ExportBar table={s?.table} xlsxPath="/api/admin/daily-summary/xlsx" xlsxParams={{ date }} />}>
      <View style={styles.dayRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Day before")} onPress={() => move(-1)} hitSlop={10}>
          <Text style={styles.arrow}>‹</Text>
        </Pressable>
        <Text style={styles.day}>{label}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Next day")} disabled={date >= today} onPress={() => move(1)} hitSlop={10}>
          <Text style={[styles.arrow, date >= today && styles.off]}>›</Text>
        </Pressable>
      </View>
      {summary.isPending ? <Loading text={tr("Loading…")} /> : null}
      {summary.error ? <Banner tone="error" text={summary.error.message} /> : null}
      {s ? (
        <>
          <View style={styles.kpis}>
            {kpis.map((k) => (
              <View key={k.l} style={styles.kpi}>
                <Text style={[styles.kpiNo, { color: k.c }]} numberOfLines={1} adjustsFontSizeToFit>{k.n}</Text>
                <Text style={styles.kpiLabel} numberOfLines={1}>{k.l}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.section}>{tr("Where workers were short")}</Text>
          <View style={styles.list}>
            {s.short.length === 0 ? <Text style={styles.empty}>{tr("Every search found a worker.")}</Text> : null}
            {s.short.slice(0, 20).map((r) => (
              <Row key={`${r.area}-${r.service}`} icon="📍" bg={colors.errorBg} title={`${r.area} · ${r.service}`} sub={tr(r.why)}
                value={`${r.count} ✕`} tone={colors.danger}
                onPress={() => navigation.navigate("AdminReport", { report: "noworker" })} />
            ))}
            <Row icon="🛡" bg={colors.surfaceAlt} title={tr("Waiting for approval")}
              sub={s.waitingOver2Days > 0 ? `${s.waitingOver2Days} ${tr("for more than 2 days")}` : tr("none waiting long")}
              value={String(s.waitingApproval)} tone="#A84A0F" onPress={() => navigation.navigate("AdminHome")} />
            <Row icon="⚠" bg={colors.surfaceAlt} title={tr("Errors / SOS")} sub={`${s.errors} ${tr("errors")} · ${s.sos} SOS`}
              value={String(s.errors + s.sos)} tone={colors.muted} onPress={() => navigation.navigate(s.sos > 0 ? "AdminSafety" : "AdminErrors")} />
          </View>
          <View style={styles.tip}>
            <Text style={styles.tipText}>⏰ {tr("Every morning admins get a push with this. The hour is in Dispatch settings → Workers.")}</Text>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function Row({ icon, bg, title, sub, value, tone, onPress }: { icon: string; bg: string; title: string; sub: string; value: string; tone: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${sub}, ${value}`} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.icon, { backgroundColor: bg }]}><Text style={styles.iconText}>{icon}</Text></View>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowSub} numberOfLines={1}>{sub}</Text>
      </View>
      <Text style={[styles.rowValue, { color: tone }]}>{value}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  dayRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6 },
  day: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  arrow: { fontFamily: fonts.extrabold, fontSize: 26, color: c.link, paddingHorizontal: 10 },
  off: { opacity: 0.3 },
  kpis: { flexDirection: "row", gap: 8 },
  kpi: { flex: 1, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  kpiNo: { fontFamily: fonts.extrabold, fontSize: 18 },
  kpiLabel: { fontFamily: fonts.regular, fontSize: 10.5, color: c.muted },
  section: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  list: { borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: c.border },
  pressed: { opacity: 0.7 },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  iconText: { fontSize: 16 },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted },
  rowValue: { fontFamily: fonts.extrabold, fontSize: 13 },
  empty: { padding: 14, fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
  tip: { padding: 12, borderRadius: 14, backgroundColor: c.chipBg },
  tipText: { fontFamily: fonts.bold, fontSize: 12.5, color: c.chipInk }
}));
