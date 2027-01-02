import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp, NativeStackScreenProps } from "@react-navigation/native-stack";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";

import { getActivityReport, listActivity, type ActivityFilter } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminActivityItem, AdminActivityReport, Paged } from "../../api/types";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import {
  ActivityDetailPopup, actionLabel, detailsSummary, rangeLabel, rangeTimes, roleColors, roleIcon, roleLabel, ROLES, shortTime, type RangeKey
} from "./trackingKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminActivity">;
type Nav = NativeStackNavigationProp<AdminStackParamList>;

/** The filters the admin chose (the time range is kept apart so the totals use it too). */
interface Filters {
  bookingId?: number;
  activityId?: number;
  workerId?: number;
  mobileNumber?: string;
  role?: string;
  action?: string;
  onlyFailures?: boolean;
}

const RANGES: RangeKey[] = ["1h", "today", "7d", "30d", "all", "dates"];

/** "#314" / "314" → booking, "w603" / "w#603" → worker, "a15023" → activity, 10 digits → mobile. */
function parseSearch(text: string): Filters | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, "");
  if (!t) return {};
  let m = /^w#?(\d{1,12})$/.exec(t);
  if (m) return { workerId: Number(m[1]) };
  m = /^a#?(\d{1,15})$/.exec(t);
  if (m) return { activityId: Number(m[1]) };
  if (/^\d{10}$/.test(t)) return { mobileNumber: t };
  m = /^#?(\d{1,9})$/.exec(t);
  if (m) return { bookingId: Number(m[1]) };
  return null;
}

/**
 * Tracking details: every API action and system event (dbo.ActivityLogs), newest first, with who did it (name, role,
 * mobile), which booking and worker, and whether it worked. Search a booking #, filter by anything, tap a row for
 * everything about it.
 */
export function AdminActivityScreen({ route }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const p = route.params;

  const [filters, setFilters] = useState<Filters>({
    bookingId: p?.bookingId, workerId: p?.workerId, mobileNumber: p?.mobileNumber, action: p?.action, onlyFailures: p?.onlyFailures
  });
  // A booking or one activity is looked at whole, whenever it happened.
  const [range, setRange] = useState<RangeKey>(p?.range ?? (p?.bookingId ? "all" : "today"));
  const [dates, setDates] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const [search, setSearch] = useState(p?.bookingId ? `#${p.bookingId}` : "");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [open, setOpen] = useState<AdminActivityItem | null>(null);

  const times = useMemo(() => rangeTimes(range, dates.from, dates.to), [range, dates]);
  const query: ActivityFilter = { ...filters, ...times };

  const list = useInfiniteQuery<Paged<AdminActivityItem>, ApiError>({
    queryKey: ["admin", "activity", query],
    queryFn: ({ pageParam }) => listActivity(pageParam as number, query),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
    refetchInterval: (q) => ((q.state.data?.pages.length ?? 1) === 1 ? 15_000 : false)
  });
  const totals = useQuery<AdminActivityReport, ApiError>({
    queryKey: ["admin", "activity", "report", times],
    queryFn: () => getActivityReport(times.from, times.to),
    enabled: range !== "all",
    refetchInterval: 30_000
  });
  const items = list.data?.pages.flatMap((pg) => pg.items) ?? [];
  const found = list.data?.pages[0]?.totalCount ?? 0;

  const runSearch = () => {
    const f = parseSearch(search);
    if (f === null) { setSearchError(tr("Type a booking # (314), w603 for a worker, a15023 for an activity, or a 10-digit mobile.")); return; }
    setSearchError(null);
    if (f.bookingId || f.activityId) setRange("all");
    setFilters((cur) => ({ role: cur.role, action: cur.action, onlyFailures: cur.onlyFailures, ...f }));
  };
  const drop = (key: keyof Filters) => {
    setFilters((cur) => ({ ...cur, [key]: undefined }));
    if (key === "bookingId" || key === "workerId" || key === "activityId" || key === "mobileNumber") setSearch("");
  };

  const chips: { key: keyof Filters | "range"; text: string; danger?: boolean }[] = [];
  chips.push({ key: "range", text: range === "dates" ? `${dates.from || "…"} – ${dates.to || "…"}` : rangeLabel(range) });
  if (filters.bookingId) chips.push({ key: "bookingId", text: `${tr("Booking")} #${filters.bookingId}` });
  if (filters.workerId) chips.push({ key: "workerId", text: `${tr("Worker")} #${filters.workerId}` });
  if (filters.activityId) chips.push({ key: "activityId", text: `${tr("Activity")} #${filters.activityId}` });
  if (filters.mobileNumber) chips.push({ key: "mobileNumber", text: `📱 ${filters.mobileNumber}` });
  if (filters.role) chips.push({ key: "role", text: `${roleIcon(filters.role)} ${roleLabel(filters.role)}` });
  if (filters.action) chips.push({ key: "action", text: filters.action });
  if (filters.onlyFailures) chips.push({ key: "onlyFailures", text: tr("Failures only"), danger: true });
  const filterCount = chips.length - 1;

  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => { void list.refetch(); void totals.refetch(); }}>
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>🔎</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={runSearch}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={tr("Booking # · w603 · mobile")}
            placeholderTextColor={colors.muted}
            accessibilityLabel={tr("Search a booking, worker or mobile")}
            style={styles.searchInput}
          />
          {search ? <Pressable accessibilityRole="button" accessibilityLabel={tr("Clear")} hitSlop={8} onPress={() => { setSearch(""); setSearchError(null); setFilters((c) => ({ ...c, bookingId: undefined, workerId: undefined, activityId: undefined, mobileNumber: undefined })); }}><Text style={styles.clearX}>✕</Text></Pressable> : null}
        </View>
        <Pressable accessibilityRole="button" onPress={() => setFilterOpen(true)} style={styles.filterBtn}>
          <Text style={styles.filterBtnText}>⚙ {tr("Filter")}{filterCount ? ` · ${filterCount}` : ""}</Text>
        </Pressable>
      </View>
      {searchError ? <Banner tone="error" text={searchError} /> : null}

      <View style={styles.chips}>
        {chips.map((c) => (
          <Pressable
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={c.key === "range" ? tr("Change the time") : `${tr("Remove")} ${c.text}`}
            onPress={() => (c.key === "range" ? setFilterOpen(true) : drop(c.key))}
            style={[styles.chip, { backgroundColor: c.danger ? colors.errorBg : c.key === "range" ? colors.chipBg : colors.surfaceAlt }]}
          >
            <Text style={[styles.chipText, { color: c.danger ? colors.danger : c.key === "range" ? colors.chipInk : colors.text }]} numberOfLines={1}>
              {c.text} {c.key === "range" ? "▾" : "✕"}
            </Text>
          </Pressable>
        ))}
        <View style={[styles.chip, { backgroundColor: colors.successBg }]}><Text style={[styles.chipText, { color: colors.success }]}>↻ {tr("Live")}</Text></View>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate("AdminTrackReport")} style={[styles.chip, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.chipText, { color: colors.link }]}>📊 {tr("Problems report")}</Text>
        </Pressable>
      </View>

      {range !== "all" && totals.data ? (
        <View style={styles.stats}>
          <Stat n={totals.data.events} label={tr("Events")} color={colors.text} onPress={() => setFilters({})} />
          <Stat n={totals.data.failed} label={tr("Failed")} color={colors.danger} onPress={() => setFilters({ onlyFailures: true })} />
          <Stat n={totals.data.noWorker} label={tr("No worker")} color={colors.link} onPress={() => setFilters({ action: "DISPATCH_SEARCH_ENDED", onlyFailures: true })} />
        </View>
      ) : null}

      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.isPending ? <Loading text={tr("Loading activity…")} /> : null}
      {!list.isPending && items.length === 0 && !list.error ? <Banner tone="info" text={tr("Nothing found for these filters.")} /> : null}
      {filters.bookingId && items.length ? (
        <Button title={`📋 ${tr("Booking")} #${filters.bookingId} – ${tr("start to end")}`} variant="secondary" onPress={() => navigation.navigate("AdminTrackBooking", { bookingId: filters.bookingId! })} />
      ) : null}
      {items.length ? (
        <>
          <Text style={styles.found}>{found} {tr("found")}</Text>
          <View style={styles.box}>
            {items.map((a, i) => <Row key={a.activityId} a={a} first={i === 0} onPress={() => setOpen(a)} />)}
          </View>
        </>
      ) : null}
      {list.hasNextPage ? (
        <Button title={tr("Show older")} variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : items.length ? <Text style={styles.end}>{tr("That’s all.")}</Text> : null}

      {filterOpen ? (
        <FilterPopup
          filters={filters}
          range={range}
          dates={dates}
          onClose={() => setFilterOpen(false)}
          onApply={(f, r, d) => {
            setFilters(f); setRange(r); setDates(d); setFilterOpen(false);
            setSearch(f.bookingId ? `#${f.bookingId}` : f.workerId ? `w${f.workerId}` : f.activityId ? `a${f.activityId}` : f.mobileNumber ?? "");
            setSearchError(null);
          }}
        />
      ) : null}
      {open ? (
        <ActivityDetailPopup
          item={open}
          onClose={() => setOpen(null)}
          onBooking={(id) => { setOpen(null); navigation.navigate("AdminTrackBooking", { bookingId: id }); }}
          onWorker={(id) => { setOpen(null); setSearch(`w${id}`); setFilters({ workerId: id }); }}
          onMobile={(m) => { setOpen(null); setSearch(m); setFilters({ mobileNumber: m }); }}
        />
      ) : null}
    </Screen>
  );
}

function Stat({ n, label, color, onPress }: { n: number; label: string; color: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${n} ${label}`} onPress={onPress} style={styles.stat}>
      <Text style={[styles.statN, { color }]}>{n.toLocaleString("en-IN")}</Text>
      <Text style={styles.statL}>{label}</Text>
    </Pressable>
  );
}

function Row({ a, first, onPress }: { a: AdminActivityItem; first: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const rc = roleColors(a.actorRole, colors);
  const who = a.actorRole === "WORKER" && a.workerId
    ? `${a.actorName ?? tr("Worker")} #${a.workerId}`
    : a.actorName ?? roleLabel(a.actorRole);
  const sub = [
    a.actorMobile,
    a.bookingId ? `#${a.bookingId}` : null,
    a.workerId && a.actorRole !== "WORKER" ? `W#${a.workerId}${a.workerName ? ` ${a.workerName}` : ""}` : null,
    !a.succeeded && a.statusCode ? String(a.statusCode) : null,
    a.resultCode && !a.succeeded ? a.resultCode : null,
    detailsSummary(a.details)
  ].filter(Boolean).join(" · ");
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, !first && styles.rowBorder, pressed && styles.pressed]}>
      <View style={[styles.rowIcon, { backgroundColor: rc.bg }]}><Text style={styles.rowIconText}>{roleIcon(a.actorRole)}</Text></View>
      <View style={styles.rowMain}>
        <View style={styles.rowTop}>
          <Text style={styles.rowTitle} numberOfLines={1}>{actionLabel(a)}</Text>
          <Text style={styles.rowTime}>{shortTime(a.occurredAt)}</Text>
        </View>
        <Text style={styles.rowSub} numberOfLines={2}>
          <Text style={[styles.rowWho, { color: rc.ink }]}>{who}</Text>{sub ? ` · ${sub}` : ""}
        </Text>
      </View>
      <View style={[styles.okDot, { backgroundColor: a.succeeded ? "#2E9E5B" : colors.danger }]}>
        <Text style={styles.okText}>{a.succeeded ? "✓" : "✕"}</Text>
      </View>
    </Pressable>
  );
}

const asNumber = (s: string) => {
  const t = s.trim().replace(/^#/, "");
  return /^\d{1,15}$/.test(t) ? Number(t) : undefined;
};

function FilterPopup({ filters, range, dates, onClose, onApply }: {
  filters: Filters;
  range: RangeKey;
  dates: { from: string; to: string };
  onClose: () => void;
  onApply: (f: Filters, r: RangeKey, d: { from: string; to: string }) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [booking, setBooking] = useState(filters.bookingId ? String(filters.bookingId) : "");
  const [activity, setActivity] = useState(filters.activityId ? String(filters.activityId) : "");
  const [worker, setWorker] = useState(filters.workerId ? String(filters.workerId) : "");
  const [mobile, setMobile] = useState(filters.mobileNumber ?? "");
  const [role, setRole] = useState<string | undefined>(filters.role);
  const [action, setAction] = useState(filters.action ?? "");
  const [fails, setFails] = useState(!!filters.onlyFailures);
  const [r, setR] = useState<RangeKey>(range);
  const [from, setFrom] = useState(dates.from);
  const [to, setTo] = useState(dates.to);
  const [error, setError] = useState<string | null>(null);

  const apply = () => {
    const check = (s: string, label: string) => {
      if (!s.trim()) return undefined;
      const n = asNumber(s);
      if (n === undefined) throw new Error(`${label}: ${tr("numbers only")}`);
      return n;
    };
    try {
      const f: Filters = {
        bookingId: check(booking, "Booking ID"),
        activityId: check(activity, "Activity ID"),
        workerId: check(worker, "Worker ID"),
        mobileNumber: mobile.trim() || undefined,
        role,
        action: action.trim() || undefined,
        onlyFailures: fails || undefined
      };
      if (f.mobileNumber && !/^\d{10}$/.test(f.mobileNumber)) throw new Error(tr("Mobile must be 10 digits."));
      if (r === "dates") {
        const t = rangeTimes("dates", from, to);
        if (!t.from && !t.to) throw new Error(tr("Type the dates like 2026-12-30 or 30-12-2026."));
        if (t.from && t.to && t.to <= t.from) throw new Error(tr("The end date must be after the start date."));
      }
      onApply(f, r, { from: from.trim(), to: to.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ActionPopup kind="menu" onClose={onClose} accessibilityLabel={tr("Filter")}>
      <Text style={styles.popTitle}>{tr("Filter")}</Text>
      {error ? <Banner tone="error" text={error} /> : null}
      <View style={styles.grid}>
        <View style={styles.cell}><TextField label={tr("Booking ID")} value={booking} onChangeText={setBooking} keyboardType="number-pad" placeholder="314" /></View>
        <View style={styles.cell}><TextField label={tr("Activity ID")} value={activity} onChangeText={setActivity} keyboardType="number-pad" placeholder="15023" /></View>
        <View style={styles.cell}><TextField label={tr("Worker ID")} value={worker} onChangeText={setWorker} keyboardType="number-pad" placeholder="603" /></View>
        <View style={styles.cell}><TextField label={tr("Actor mobile")} value={mobile} onChangeText={setMobile} keyboardType="phone-pad" maxLength={10} placeholder="6000000001" /></View>
      </View>
      <Text style={styles.label}>{tr("Who did it (actor role)")}</Text>
      <View style={styles.chips}>
        <Pick text={tr("All")} on={!role} onPress={() => setRole(undefined)} />
        {ROLES.map((x) => <Pick key={x} text={`${roleIcon(x)} ${roleLabel(x)}`} on={role === x} onPress={() => setRole(x)} />)}
      </View>
      <TextField label={tr("Action (exact)")} value={action} onChangeText={setAction} autoCapitalize="none" autoCorrect={false} placeholder="WorkerJobs.Complete" />
      <Text style={styles.label}>{tr("Time")}</Text>
      <View style={styles.chips}>
        {RANGES.map((x) => <Pick key={x} text={rangeLabel(x)} on={r === x} onPress={() => setR(x)} />)}
      </View>
      {r === "dates" ? (
        <View style={styles.grid}>
          <View style={styles.cell}><TextField label={tr("From")} value={from} onChangeText={setFrom} placeholder="2026-12-01" /></View>
          <View style={styles.cell}><TextField label={tr("To")} value={to} onChangeText={setTo} placeholder="2026-12-30" /></View>
        </View>
      ) : null}
      <View style={[styles.failRow, { backgroundColor: colors.errorBg }]}>
        <Text style={[styles.failText, { color: colors.danger }]}>{tr("Only failures")}</Text>
        <Switch value={fails} onValueChange={setFails} accessibilityLabel={tr("Only failures")} trackColor={{ true: colors.danger, false: colors.border }} />
      </View>
      <View style={styles.buttons}>
        <PopupButton title={tr("Clear")} flex={1} height={52} onPress={() => { setBooking(""); setActivity(""); setWorker(""); setMobile(""); setRole(undefined); setAction(""); setFails(false); setR("today"); setError(null); }} />
        <PopupButton title={tr("Show")} tone="main" flex={1} height={52} onPress={apply} />
      </View>
    </ActionPopup>
  );
}

function Pick({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={[styles.pick, { backgroundColor: on ? colors.accent : colors.surface, borderColor: on ? colors.accent : colors.border }]}>
      <Text style={[styles.pickText, { color: on ? colors.onAccent : colors.text }]}>{text}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  searchRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  searchBox: { flex: 1, minWidth: 0, height: 48, paddingHorizontal: 12, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 2, borderColor: c.accent, backgroundColor: c.surface },
  searchIcon: { fontSize: 15 },
  searchInput: { flex: 1, minWidth: 0, height: 44, fontFamily: fonts.bold, fontSize: 14.5, color: c.text },
  clearX: { fontFamily: fonts.extrabold, fontSize: 15, color: c.muted, paddingHorizontal: 4 },
  filterBtn: { height: 48, paddingHorizontal: 12, borderRadius: 14, justifyContent: "center", backgroundColor: c.chipBg },
  filterBtnText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.chipInk },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 32, paddingHorizontal: 11, borderRadius: 999, justifyContent: "center", maxWidth: "100%" },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  statN: { fontFamily: fonts.extrabold, fontSize: 19 },
  statL: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  found: { fontFamily: fonts.bold, fontSize: 12, color: c.muted },
  box: { borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" },
  row: { flexDirection: "row", gap: 10, paddingVertical: 9, paddingHorizontal: 11, alignItems: "center" },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  pressed: { opacity: 0.7 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowIconText: { fontSize: 15 },
  rowMain: { flex: 1, minWidth: 0 },
  rowTop: { flexDirection: "row", gap: 6, alignItems: "baseline" },
  rowTitle: { flex: 1, minWidth: 0, fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  rowTime: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  rowSub: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted },
  rowWho: { fontFamily: fonts.extrabold },
  okDot: { minWidth: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  okText: { color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 12 },
  end: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
  popTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text, textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexBasis: "47%", flexGrow: 1 },
  label: { fontFamily: fonts.extrabold, fontSize: 12, color: c.muted },
  pick: { minHeight: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, justifyContent: "center" },
  pickText: { fontFamily: fonts.extrabold, fontSize: 12.5 },
  failRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14 },
  failText: { flex: 1, fontFamily: fonts.extrabold, fontSize: 13.5 },
  buttons: { flexDirection: "row", gap: 10 }
}));
