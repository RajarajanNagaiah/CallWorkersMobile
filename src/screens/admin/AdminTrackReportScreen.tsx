import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getActivityReport } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminActivityReport } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { failedCheckText } from "./adminKit";
import { actionLabel, rangeLabel, rangeTimes, type RangeKey } from "./trackingKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminTrackReport">;
const RANGES: RangeKey[] = ["today", "7d", "30d"];

/** Problems report: failed actions (grouped) and why workers in a search ring were not invited. */
export function AdminTrackReportScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [range, setRange] = useState<RangeKey>("7d");
  const times = useMemo(() => rangeTimes(range), [range]);
  const report = useQuery<AdminActivityReport, ApiError>({
    queryKey: ["admin", "activity", "report", "page", range],
    queryFn: () => getActivityReport(times.from, times.to)
  });
  const r = report.data;
  const maxCheck = Math.max(1, ...(r?.failedChecks.map((c) => c.times) ?? [1]));

  return (
    <Screen refreshing={report.isRefetching} onRefresh={() => void report.refetch()}>
      <View style={styles.seg}>
        {RANGES.map((x) => (
          <Pressable key={x} accessibilityRole="button" accessibilityState={{ selected: range === x }} onPress={() => setRange(x)}
            style={[styles.segBtn, { backgroundColor: range === x ? colors.inverse : colors.surfaceAlt }]}>
            <Text style={[styles.segText, { color: range === x ? colors.onInverse : colors.text }]}>{rangeLabel(x)}</Text>
          </Pressable>
        ))}
      </View>
      {report.isPending ? <Loading text={tr("Loading…")} /> : null}
      {report.error ? <Banner tone="error" text={report.error.message} /> : null}
      {r ? (
        <>
          <View style={styles.stats}>
            <Stat n={r.events} label={tr("Events")} color={colors.text} />
            <Stat n={r.failed} label={tr("Failed")} color={colors.danger} />
            <Stat n={r.noWorker} label={tr("No worker")} color={colors.link} />
          </View>

          <Text style={styles.section}>{tr("Failed actions")}</Text>
          {r.failures.length === 0 ? <Banner tone="success" text={tr("No failures in this time.")} /> : (
            <View style={styles.box}>
              {r.failures.map((f, i) => (
                <Pressable
                  key={`${f.action}|${f.statusCode}|${f.resultCode}`}
                  accessibilityRole="button"
                  onPress={() => navigation.navigate("AdminActivity", { action: f.action, onlyFailures: true, range })}
                  style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && styles.pressed]}
                >
                  <View style={styles.rowMain}>
                    <Text style={styles.rowTitle}>{actionLabel({ action: f.action, resultCode: f.resultCode, succeeded: false })}</Text>
                    <Text style={styles.rowSub}>{[f.action, f.statusCode, f.resultCode].filter((x) => x !== null && x !== "").join(" · ")}</Text>
                  </View>
                  <Text style={[styles.count, { color: colors.danger }]}>{f.times.toLocaleString("en-IN")}</Text>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              ))}
            </View>
          )}

          <Text style={styles.section}>{tr("Why workers were not invited")}</Text>
          {r.failedChecks.length === 0 ? <Banner tone="info" text={tr("No searches in this time.")} /> : (
            <View style={[styles.box, styles.bars]}>
              {r.failedChecks.map((c) => (
                <View key={c.check} style={styles.barRow} accessible accessibilityLabel={`${tr(failedCheckText(c.check))}: ${c.times}`}>
                  <View style={styles.barLabelBox}>
                    <Text style={styles.barLabel} numberOfLines={1}>{tr(failedCheckText(c.check))}</Text>
                    <Text style={styles.barCode} numberOfLines={1}>{c.check}</Text>
                  </View>
                  <View style={styles.track}><View style={[styles.fill, { width: `${Math.max(2, Math.round((c.times / maxCheck) * 100))}%` }]} /></View>
                  <Text style={styles.barN}>{c.times.toLocaleString("en-IN")}</Text>
                </View>
              ))}
              <Text style={styles.note}>{tr("A worker can fail more than one check in the same search.")}</Text>
            </View>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ n, label, color }: { n: number; label: string; color: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={[styles.statN, { color }]}>{n.toLocaleString("en-IN")}</Text>
      <Text style={styles.statL}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  seg: { flexDirection: "row", gap: 6 },
  segBtn: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segText: { fontFamily: fonts.extrabold, fontSize: 12.5 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  statN: { fontFamily: fonts.extrabold, fontSize: 19 },
  statL: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  section: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  box: { borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 9, paddingHorizontal: 12 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  pressed: { opacity: 0.7 },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 10.5, color: c.muted },
  count: { fontFamily: fonts.extrabold, fontSize: 16 },
  chev: { fontFamily: fonts.extrabold, fontSize: 18, color: c.link },
  bars: { padding: 12, gap: 8 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  barLabelBox: { width: 130 },
  barLabel: { fontFamily: fonts.bold, fontSize: 12, color: c.text },
  barCode: { fontFamily: fonts.regular, fontSize: 9.5, color: c.muted },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: c.surfaceAlt, overflow: "hidden" },
  fill: { height: 12, borderRadius: 6, backgroundColor: c.accent },
  barN: { width: 44, textAlign: "right", fontFamily: fonts.extrabold, fontSize: 12, color: c.text },
  note: { fontFamily: fonts.regular, fontSize: 11, color: c.muted }
}));
