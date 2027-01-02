import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getReport, listReports } from "../../api/admin";
import { getCategories } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import { adminListAreas } from "../../api/priceLock";
import type { AdminReportInfo, AdminReportQuery, AdminTable } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { ExportBar } from "./exportKit";
import { parseDay } from "./trackingKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminReport">;
type DateKey = "today" | "7d" | "month" | "lastMonth" | "dates";
const DATES: DateKey[] = ["today", "7d", "month", "lastMonth", "dates"];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function dateRange(k: DateKey, from: string, to: string): { from?: string; to?: string } | null {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (k) {
    case "today": return { from: ymd(today), to: ymd(today) };
    case "7d": return { from: ymd(new Date(today.getTime() - 6 * 86400_000)), to: ymd(today) };
    case "month": return { from: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), to: ymd(today) };
    case "lastMonth": return { from: ymd(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: ymd(new Date(today.getFullYear(), today.getMonth(), 0)) };
    default: {
      const f = parseDay(from), t = parseDay(to);
      if ((from.trim() && !f) || (to.trim() && !t) || (!f && !t)) return null;
      if (f && t && t < f) return null;
      return { from: f ? ymd(f) : undefined, to: t ? ymd(t) : undefined };
    }
  }
}

const dateLabel = (k: DateKey) =>
  k === "today" ? tr("Today") : k === "7d" ? tr("7 days") : k === "month" ? tr("This month") : k === "lastMonth" ? tr("Last month") : tr("Dates…");

const statusLabel = (s: string) => tr(s.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()));

/** One report: criteria → preview (how many rows, the first few) → Excel / PDF / share. */
export function AdminReportScreen({ route, navigation }: Props) {
  const { report } = route.params;
  const styles = useStyles();
  const reports = useQuery<AdminReportInfo[], ApiError>({ queryKey: ["admin", "reports"], queryFn: listReports, staleTime: 10 * 60_000 });
  const info = reports.data?.find((r) => r.key === report);
  const uses = (c: string) => !!info?.criteria.includes(c);

  const areas = useQuery({ queryKey: ["admin", "areas"], queryFn: adminListAreas, enabled: uses("area"), staleTime: 5 * 60_000 });
  const categories = useQuery({ queryKey: ["categories"], queryFn: getCategories, enabled: uses("service"), staleTime: 10 * 60_000 });

  const [dates, setDates] = useState<DateKey>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [area, setArea] = useState<number | undefined>();
  const [category, setCategory] = useState<number | undefined>();
  const [status, setStatus] = useState<string | undefined>();
  const [worker, setWorker] = useState("");
  const [mobile, setMobile] = useState("");

  const range = dateRange(dates, from, to);
  const workerId = /^\d{1,12}$/.test(worker.trim()) ? Number(worker.trim()) : undefined;
  const mobileOk = mobile.trim() === "" || /^\d{10}$/.test(mobile.trim());
  const problem = uses("dates") && !range ? tr("Type the dates like 2026-12-30 or 30-12-2026.")
    : worker.trim() && workerId === undefined ? `Worker ID: ${tr("numbers only")}`
    : !mobileOk ? tr("Mobile must be 10 digits.") : null;

  const query: AdminReportQuery = useMemo(() => ({
    ...(uses("dates") && range ? range : {}),
    localityId: uses("area") ? area : undefined,
    categoryId: uses("service") ? category : undefined,
    status: uses("status") ? status : undefined,
    workerId: uses("worker") ? workerId : undefined,
    mobile: uses("mobile") && mobile.trim() ? mobile.trim() : undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [info, range?.from, range?.to, area, category, status, workerId, mobile]);

  const table = useQuery<AdminTable, ApiError>({
    queryKey: ["admin", "report", report, query],
    queryFn: () => getReport(report, query),
    enabled: !!info && !problem
  });

  if (reports.isPending) return <Loading text={tr("Loading…")} />;
  if (!info) return <Screen><Banner tone="error" text={reports.error?.message ?? tr("Unknown report")} /></Screen>;

  const t = table.data;
  return (
    <Screen refreshing={table.isRefetching} onRefresh={() => void table.refetch()}
      footer={<ExportBar table={problem ? undefined : t} xlsxPath={`/api/admin/reports/${report}/xlsx`} xlsxParams={query} />}>
      <Text style={styles.h1} accessibilityRole="header">{tr(info.title)}</Text>
      <Text style={styles.desc}>{tr(info.description)}</Text>

      {uses("dates") ? (
        <>
          <View style={styles.chips}>
            {DATES.map((k) => <Pick key={k} text={dateLabel(k)} on={dates === k} onPress={() => setDates(k)} />)}
          </View>
          {dates === "dates" ? (
            <View style={styles.grid}>
              <View style={styles.cell}><TextField label={tr("From")} value={from} onChangeText={setFrom} placeholder="2026-12-01" /></View>
              <View style={styles.cell}><TextField label={tr("To")} value={to} onChangeText={setTo} placeholder="2026-12-30" /></View>
            </View>
          ) : null}
        </>
      ) : null}

      {uses("area") && areas.data?.length ? (
        <Group label={tr("Area")}>
          <Pick text={tr("All")} on={area === undefined} onPress={() => setArea(undefined)} />
          {areas.data.map((a) => <Pick key={a.localityId} text={a.name} on={area === a.localityId} onPress={() => setArea(a.localityId)} />)}
        </Group>
      ) : null}
      {uses("service") && categories.data?.length ? (
        <Group label={tr("Service")}>
          <Pick text={tr("All")} on={category === undefined} onPress={() => setCategory(undefined)} />
          {categories.data.filter((c) => c.parentCategoryId === null).map((c) => (
            <Pick key={c.categoryId} text={c.categoryName} on={category === c.categoryId} onPress={() => setCategory(c.categoryId)} />
          ))}
        </Group>
      ) : null}
      {uses("status") && info.statuses.length ? (
        <Group label={report === "tracking" ? tr("Who / result") : tr("Status")}>
          <Pick text={tr("All")} on={status === undefined} onPress={() => setStatus(undefined)} />
          {info.statuses.map((s) => <Pick key={s} text={statusLabel(s)} on={status === s} onPress={() => setStatus(s)} />)}
        </Group>
      ) : null}
      {uses("worker") || uses("mobile") ? (
        <View style={styles.grid}>
          {uses("worker") ? <View style={styles.cell}><TextField label={tr("Worker ID")} value={worker} onChangeText={setWorker} keyboardType="number-pad" placeholder="603" /></View> : null}
          {uses("mobile") ? <View style={styles.cell}><TextField label={report === "tracking" ? tr("Actor mobile") : tr("Customer mobile")} value={mobile} onChangeText={setMobile} keyboardType="phone-pad" maxLength={10} placeholder="6000000001" /></View> : null}
        </View>
      ) : null}

      {problem ? <Banner tone="warning" text={problem} /> : null}
      {table.error ? <Banner tone="error" text={table.error.message} /> : null}
      {table.isFetching && !t ? <Loading text={tr("Loading…")} /> : null}
      {t && !problem ? (
        <View style={styles.preview}>
          <View style={styles.previewTop}>
            <Text style={styles.previewTitle}>{tr("Preview")}</Text>
            <Text style={styles.previewCount}>{t.total.toLocaleString("en-IN")} {tr("rows")}{t.subtitle ? ` · ${t.subtitle}` : ""}</Text>
          </View>
          {t.truncated ? <Text style={styles.warn}>{tr("The file has the first")} {t.rows.length.toLocaleString("en-IN")}. {tr("Narrow the dates for the rest.")}</Text> : null}
          <Text style={styles.cols} numberOfLines={2}>{t.columns.map((c) => tr(c)).join(" · ")}</Text>
          {t.rows.slice(0, 5).map((r, i) => (
            <Text key={i} style={styles.mono} numberOfLines={1}>{r.filter((x) => x !== null && x !== "").join(" · ")}</Text>
          ))}
          {t.rows.length === 0 ? <Text style={styles.desc}>{tr("Nothing found for these filters.")}</Text> : null}
        </View>
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.back}><Text style={styles.backText}>{tr("Other reports")}</Text></Pressable>
    </Screen>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips}>{children}</View>
    </View>
  );
}

function Pick({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={[styles.pick, { backgroundColor: on ? colors.inverse : colors.surfaceAlt }]}>
      <Text style={[styles.pickText, { color: on ? colors.onInverse : colors.text }]}>{text}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  h1: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  group: { gap: 6 },
  label: { fontFamily: fonts.extrabold, fontSize: 12, color: c.muted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexBasis: "47%", flexGrow: 1 },
  pick: { minHeight: 34, paddingHorizontal: 12, borderRadius: 10, justifyContent: "center" },
  pickText: { fontFamily: fonts.extrabold, fontSize: 12.5 },
  preview: { gap: 4, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  previewTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  previewTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  previewCount: { flexShrink: 1, textAlign: "right", fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  warn: { fontFamily: fonts.bold, fontSize: 12, color: c.link },
  cols: { fontFamily: fonts.bold, fontSize: 11, color: c.muted },
  mono: { fontFamily: "monospace", fontSize: 11, color: c.text },
  back: { alignSelf: "center", minHeight: 40, justifyContent: "center", paddingHorizontal: 14 },
  backText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link }
}));
