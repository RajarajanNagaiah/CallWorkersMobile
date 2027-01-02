import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";

import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { InfoTip, type TipText } from "../../admin/InfoTip";
import { getDispatchSettings, resetDispatchSetting, updateDispatchSetting } from "../../api/admin";
import { getPlanAheadAreas, setPlanAheadArea, type PlanAheadArea, type PlanAheadAreas } from "../../api/adminSchedules";
import type { ApiError } from "../../api/client";
import type { DispatchSettingItem, DispatchSettingsResponse } from "../../api/types";
import { Screen } from "../../components/Screen";
import { ValueSlider } from "../../components/ValueSlider";
import { Banner, Button, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import { fonts, makeStyles, useTheme } from "../../theme";
import { ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";

const KEY = ["admin", "dispatch-settings"];
const AREAS_KEY = ["admin", "plan-ahead-areas"];
const BLUE = "#2F80ED";

/*
 * Admin: 📅 plan-ahead settings (mockups PxAdminSet / PxAdminSheet, 2027-01-01). Nothing is typed:
 * on/off = switch, ranges = slider with quick chips, small numbers = − / +. Every change still asks
 * "Are you sure?" with a reason (reason chips) and goes to the change log under "Scheduled jobs".
 */

type Control =
  | { kind: "switch" }
  | { kind: "slider"; step: number; quick: number[]; max?: number }
  | { kind: "stepper"; step: number; quick?: number[] };

interface RowDef { key: string; title: string; sub: string; unit: string; icon: string; control: Control }

const SECTIONS: { title: string; rows: RowDef[] }[] = [
  {
    title: "📅 Booking",
    rows: [
      { key: "ScheduleMaxDaysAhead", title: "Furthest ahead", sub: "Days for the first visit", unit: "days", icon: "📆", control: { kind: "slider", step: 1, quick: [30, 90, 180, 365] } },
      { key: "ScheduleMinLeadHours", title: "Earliest booking", sub: "Hours from now", unit: "h", icon: "⏱", control: { kind: "stepper", step: 1, quick: [2, 4, 12, 24] } },
      { key: "ScheduleQuoteHours", title: "Quotes open for", sub: "Hours after the request (0 = until the customer chooses)", unit: "h", icon: "⏳", control: { kind: "slider", step: 1, quick: [0, 24, 48, 72] } },
      { key: "ScheduleQuoteCloseHours", title: "Quotes close before the job", sub: "Hours before the first visit", unit: "h", icon: "🔒", control: { kind: "stepper", step: 1 } },
      { key: "ScheduleQuotesShown", title: "Most quotes shown", sub: "First come first", unit: "", icon: "📨", control: { kind: "stepper", step: 1, quick: [3, 5, 10] } },
      { key: "ScheduleMaxVisits", title: "Most visits in a series", sub: "Repeating requests", unit: "", icon: "🔁", control: { kind: "slider", step: 1, quick: [12, 26, 52] } },
      { key: "ScheduleVisitLeadDays", title: "Visits created", sub: "Days before each visit", unit: "days", icon: "🗓", control: { kind: "stepper", step: 1 } },
      { key: "ScheduleDetailsRequired", title: "Job details required", sub: "Description + at least 1 photo", unit: "", icon: "📝", control: { kind: "switch" } }
    ]
  },
  {
    title: "🗓 Visit day",
    rows: [
      { key: "ScheduleFreeCancelHours", title: "Free cancel until", sub: "Hours before a visit; then the late-cancel charge", unit: "h", icon: "↩", control: { kind: "stepper", step: 1, quick: [2, 6, 12, 24] } },
      { key: "ScheduleLateMinutes", title: "Worker counts as late after", sub: "Minutes into the slot, not started", unit: "min", icon: "🚨", control: { kind: "stepper", step: 5, quick: [15, 30, 45, 60] } },
      { key: "ScheduleNotHomeMinutes", title: "Wait for the customer", sub: "Minutes at the place before “not there”", unit: "min", icon: "🚪", control: { kind: "stepper", step: 5, quick: [10, 15, 20, 30] } },
      { key: "ScheduleStrikeHours", title: "Strike if the worker cancels within", sub: "Hours before the visit (0 = never)", unit: "h", icon: "⚠", control: { kind: "stepper", step: 1, quick: [0, 6, 12, 24] } }
    ]
  },
  {
    title: "🎟 Worker 📅 plan",
    rows: [
      { key: "PlanAheadRequired", title: "📅 Plan needed", sub: "Off = free trial: every ₹500 worker gets 📅 requests", unit: "", icon: "🎟", control: { kind: "switch" } },
      { key: "PlanAheadFee", title: "📅 Plan price", sub: "₹ per month, on top of the ₹500 plan", unit: "", icon: "💳", control: { kind: "slider", step: 10, quick: [100, 200, 300, 500], max: 2000 } }
    ]
  },
  {
    title: "🔔 Notices to workers",
    rows: [
      { key: "ScheduleInviteBatch", title: "Workers per request", sub: "Nearest first; the daily search asks the next ones", unit: "", icon: "📨", control: { kind: "slider", step: 10, quick: [50, 100, 200, 500] } },
      { key: "SchedulePushesPerDay", title: "Separate notices per worker a day", sub: "The rest come in one 6 pm summary", unit: "", icon: "🔔", control: { kind: "slider", step: 1, quick: [3, 5, 10, 20], max: 30 } }
    ]
  },
  {
    title: "💬 Messages",
    rows: [
      { key: "ScheduleMessagesEnabled", title: "Private messages", sub: "Customer ↔ chosen worker, text only", unit: "", icon: "💬", control: { kind: "switch" } },
      { key: "ScheduleMessageMax", title: "Longest message", sub: "Letters", unit: "", icon: "✍", control: { kind: "slider", step: 50, quick: [200, 300, 500] } }
    ]
  }
];
const ALL_ROWS = SECTIONS.flatMap((s) => s.rows);

const REPEATS: { bit: number; label: string }[] = [
  { bit: 1, label: "Once" }, { bit: 2, label: "Daily" }, { bit: 4, label: "Weekly" }, { bit: 8, label: "Monthly" },
  { bit: 32, label: "Every 3 months" }, { bit: 64, label: "Every 6 months" }, { bit: 16, label: "Yearly" }
];

const show = (v: string | number, unit: string) => (unit ? `${v} ${tr(unit)}` : String(v));
/** The value as the list shows it: on/off, "Until chosen", "₹300". */
const valueText = (r: RowDef | undefined, key: string, v: string) =>
  r?.control.kind === "switch" ? (v === "1" ? tr("On") : tr("Off"))
    : key === "ScheduleQuoteHours" && v === "0" ? tr("Until chosen")
    : key === "ScheduleStrikeHours" && v === "0" ? tr("Never")
    : key === "PlanAheadFee" ? `₹${v}` : show(v, r?.unit ?? "");

export function AdminScheduleSettingsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<DispatchSettingItem | null>(null);
  const [draft, setDraft] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const settings = useQuery<DispatchSettingsResponse, ApiError>({ queryKey: KEY, queryFn: getDispatchSettings });
  const areas = useQuery<PlanAheadAreas, ApiError>({ queryKey: AREAS_KEY, queryFn: getPlanAheadAreas });

  const items = settings.data?.settings.filter((s) => s.group === "SCHEDULE") ?? [];
  const find = (key: string) => items.find((s) => s.key === key);
  const rowOf = (key: string) => ALL_ROWS.find((r) => r.key === key);

  const change = useMutation<unknown, ApiError, { item: DispatchSettingItem; to: string | null; title: string; from: string; toText: string }>({
    mutationFn: ({ item, to, title, from, toText }) => {
      describeNextChange({ setting: title, screen: "Scheduled jobs", from, to: toText, impact: "Applies to new scheduled requests within a minute." });
      return to === null ? resetDispatchSetting(item.key, "") : updateDispatchSetting(item.key, to, "");
    },
    onSuccess: (_d, v) => {
      setNotice(`${tr(v.title)}: ${v.toText}`);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: KEY });
      void queryClient.invalidateQueries({ queryKey: AREAS_KEY });
    }
  });

  const areaChange = useMutation<unknown, ApiError, PlanAheadArea>({
    mutationFn: (a) => {
      describeNextChange({ setting: `📅 ${a.name}`, screen: "Scheduled jobs", from: a.open ? "Open" : "Closed", to: a.open ? "Closed" : "Open",
        impact: a.open ? "Customers in this area can no longer book 📅." : "Customers in this area can book 📅." });
      return setPlanAheadArea(a.localityId, !a.open);
    },
    onSuccess: (_d, a) => {
      setNotice(`📅 ${a.name}: ${a.open ? tr("Closed") : tr("Open")}`);
      void queryClient.invalidateQueries({ queryKey: AREAS_KEY });
    }
  });

  if (settings.isPending) return <Loading text={tr("Loading settings…")} />;
  const master = find("ScheduleEnabled");
  const repeats = find("ScheduleRepeatTypes");
  const areaMode = find("ScheduleAreaMode");
  const on = master?.effectiveValue === "1";
  const bits = Number(repeats?.effectiveValue ?? 15);
  const words = (b: number) => REPEATS.filter((r) => (b & r.bit) !== 0).map((r) => r.label).join(", ");
  const chosenAreas = areaMode?.effectiveValue === "1";
  const busy = change.isPending || areaChange.isPending;

  const tip = (item: DispatchSettingItem, title: string): TipText => {
    const r = rowOf(item.key);
    return {
      title,
      what: item.description,
      facts: [
        { k: "Now", v: valueText(r, item.key, item.effectiveValue) },
        { k: "Default", v: valueText(r, item.key, item.defaultValue) },
        { k: "Allowed", v: `${item.min}–${item.max}` }
      ]
    };
  };

  const open = (item: DispatchSettingItem) => {
    change.reset();
    setEditing(item);
    setDraft(Number(item.effectiveValue));
  };
  const flip = (item: DispatchSettingItem, title: string) => {
    const now1 = item.effectiveValue === "1";
    change.mutate({ item, to: now1 ? "0" : "1", title, from: now1 ? "On" : "Off", toText: now1 ? "Off" : "On" });
  };

  const er = editing ? rowOf(editing.key) : undefined;
  const lo = editing ? Number(editing.min) : 0;
  const hi = editing ? Math.min(Number(editing.max), er?.control.kind === "slider" && er.control.max ? er.control.max : Number(editing.max)) : 0;
  const quick = er && er.control.kind !== "switch" ? (er.control.quick ?? []).filter((n) => n >= lo && n <= Number(editing?.max ?? 0)) : [];
  const step = er && er.control.kind !== "switch" ? er.control.step : 1;
  const fmt = (n: number) => (editing ? valueText(er, editing.key, String(n)) : String(n));

  return (
    <Screen refreshing={settings.isRefetching} onRefresh={() => { void settings.refetch(); void areas.refetch(); }}>
      {settings.error ? <Banner tone="error" text={settings.error.message} /> : null}
      {notice ? <Banner tone="success" text={notice} /> : null}
      {(change.error && !isCancelledChange(change.error) && !editing) ? <Banner tone="error" text={change.error.message} /> : null}
      {areaChange.error && !isCancelledChange(areaChange.error) ? <Banner tone="error" text={areaChange.error.message} /> : null}
      {!master ? <Banner tone="warning" text={tr("The server does not have the scheduled jobs settings yet. Update the API.")} /> : null}

      {master ? (
        <View style={styles.master}>
          <View style={styles.flex}>
            <Text style={styles.masterTitle}>📅 {tr("Scheduled jobs")}</Text>
            <Text style={styles.masterSub}>{tr("Off = nobody sees “Schedule”. Already confirmed jobs go on.")}</Text>
          </View>
          <Switch value={on} disabled={busy} accessibilityLabel={tr("Scheduled jobs")}
            trackColor={{ true: "#2E9E5B", false: "#5B6B7C" }} thumbColor="#FFFFFF"
            onValueChange={(v) => change.mutate({ item: master, to: v ? "1" : "0", title: "Scheduled jobs", from: on ? "On" : "Off", toText: v ? "On" : "Off" })} />
        </View>
      ) : null}

      {/* 📍 Where customers can book 📅 – workers get requests wherever they are. */}
      {areaMode ? (
        <>
          <SectionTitle title={`📍 ${tr("Where is plan ahead open?")}`} />
          <View style={[styles.card, { borderColor: colors.border }]}>
            <View style={[styles.seg, { backgroundColor: colors.surfaceAlt }]}>
              {[{ v: "0", t: "All areas" }, { v: "1", t: "Chosen areas" }].map((o) => {
                const sel = (areaMode.effectiveValue === "1" ? "1" : "0") === o.v;
                return (
                  <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ selected: sel, disabled: busy }} disabled={busy || sel}
                    onPress={() => change.mutate({ item: areaMode, to: o.v, title: "Where is plan ahead open?", from: sel ? tr(o.t) : (o.v === "1" ? tr("All areas") : tr("Chosen areas")), toText: tr(o.t) })}
                    style={[styles.segBtn, sel && { backgroundColor: colors.surface }]}>
                    <Text style={[styles.segText, { color: sel ? colors.text : colors.muted }]}>{tr(o.t)}</Text>
                  </Pressable>
                );
              })}
            </View>
            {chosenAreas ? (
              areas.data && !areas.data.ready ? (
                <Banner tone="warning" text={tr("Run the Plan Ahead 002 SQL script to choose areas.")} />
              ) : (
                <View style={styles.chips}>
                  {(areas.data?.areas ?? []).map((a) => (
                    <Pressable key={a.localityId} accessibilityRole="checkbox" accessibilityState={{ checked: a.open, disabled: busy }} disabled={busy}
                      onPress={() => areaChange.mutate(a)} style={[styles.areaChip, { backgroundColor: a.open ? BLUE : colors.surfaceAlt }]}>
                      <Text style={[styles.chipText, { color: a.open ? "#FFFFFF" : colors.text }]}>{a.open ? "✓ " : ""}{a.name}</Text>
                    </Pressable>
                  ))}
                  {areas.data && areas.data.areas.length === 0 ? <Text style={styles.note}>{tr("No areas yet. Add them in Launch areas.")}</Text> : null}
                </View>
              )
            ) : null}
            <Text style={styles.note}>{tr("Only for the customer’s job place. Workers get requests wherever they are.")}</Text>
          </View>
        </>
      ) : null}

      {items.length > 0 ? SECTIONS.map((sec) => {
        const present = sec.rows.filter((r) => find(r.key));
        if (!present.length) return null;
        return (
          <View key={sec.title}>
            <SectionTitle title={tr(sec.title)} />
            <ListBox>
              {present.map((r, i) => {
                const item = find(r.key)!;
                const changed = item.overrideValue != null;
                const text = valueText(r, r.key, item.effectiveValue);
                return r.control.kind === "switch" ? (
                  <ListRow key={r.key} first={i === 0} title={`${r.icon}  ${tr(r.title)}`} sub={tr(r.sub)}
                    titleRight={<InfoTip tip={tip(item, r.title)} onChange={() => flip(item, r.title)} />}
                    right={<Switch value={item.effectiveValue === "1"} disabled={busy} accessibilityLabel={tr(r.title)}
                      trackColor={{ true: "#2E9E5B", false: "#5B6B7C" }} thumbColor="#FFFFFF" onValueChange={() => flip(item, r.title)} />} />
                ) : (
                  <ListRow key={r.key} first={i === 0} title={`${r.icon}  ${tr(r.title)}`} sub={tr(r.sub)}
                    titleRight={<InfoTip tip={tip(item, r.title)} onChange={() => open(item)} />}
                    right={<Text style={[styles.value, changed && { color: colors.link }]}>{text}</Text>}
                    onPress={() => open(item)} />
                );
              })}
            </ListBox>
          </View>
        );
      }) : null}

      {repeats ? (
        <>
          <SectionTitle title={tr("Repeat types allowed")} />
          <View style={styles.chips}>
            {REPEATS.map((r) => {
              const sel = (bits & r.bit) !== 0;
              const next = sel ? bits & ~r.bit : bits | r.bit;
              return (
                <Pressable key={r.bit} accessibilityRole="checkbox" accessibilityState={{ checked: sel, disabled: busy }}
                  disabled={busy || next === 0}
                  onPress={() => change.mutate({ item: repeats, to: String(next), title: "Repeat types allowed", from: words(bits), toText: words(next) })}
                  style={[styles.chip, { backgroundColor: sel ? colors.inverse : colors.surfaceAlt }]}>
                  <Text style={[styles.chipText, { color: sel ? colors.onInverse : colors.text }]}>{tr(r.label)}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.note}>{tr("At least one must stay on.")}</Text>
        </>
      ) : null}

      {/* The editor: a slider or − / + with quick chips. Nothing to type. */}
      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing && er ? `${er.icon} ${tr(er.title)}` : ""}
        sub={editing ? tr(editing.description) : undefined}>
        {change.error && !isCancelledChange(change.error) ? <Banner tone="error" text={change.error.message} /> : null}
        {editing && er ? (
          <>
            {er.control.kind === "slider" ? (
              <ValueSlider min={lo} max={Math.max(hi, draft)} step={step} value={draft} onChange={setDraft} format={fmt} accessibilityLabel={tr(er.title)} />
            ) : (
              <View style={styles.stepper}>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("Less")} disabled={draft - step < lo}
                  onPress={() => setDraft((d) => Math.max(lo, d - step))} style={[styles.stepBtn, { backgroundColor: colors.surfaceAlt }, draft - step < lo && styles.dim]}>
                  <Text style={[styles.stepSign, { color: colors.text }]}>−</Text>
                </Pressable>
                <Text style={[styles.stepValue, { color: colors.text }]} accessibilityLiveRegion="polite">{fmt(draft)}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={tr("More")} disabled={draft + step > Number(editing.max)}
                  onPress={() => setDraft((d) => Math.min(Number(editing.max), d + step))} style={[styles.stepBtn, { backgroundColor: colors.inverse }, draft + step > Number(editing.max) && styles.dim]}>
                  <Text style={[styles.stepSign, { color: colors.onInverse }]}>+</Text>
                </Pressable>
              </View>
            )}
            {quick.length ? (
              <View style={styles.quick}>
                {quick.map((n) => (
                  <Pressable key={n} accessibilityRole="button" accessibilityState={{ selected: draft === n }} onPress={() => setDraft(n)}
                    style={[styles.quickChip, { backgroundColor: draft === n ? colors.inverse : colors.surfaceAlt }]}>
                    <Text style={[styles.chipText, { color: draft === n ? colors.onInverse : colors.text }]}>{fmt(n)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Text style={styles.note}>{tr("Default")} {fmt(Number(editing.defaultValue))} · {tr("Allowed")} {fmt(lo)}–{fmt(Number(editing.max))}</Text>
            <Button title={tr("Save")} loading={change.isPending && change.variables?.to !== null}
              disabled={String(draft) === editing.effectiveValue || change.isPending}
              onPress={() => change.mutate({ item: editing, to: String(draft), title: er.title, from: fmt(Number(editing.effectiveValue)), toText: fmt(draft) })} />
            {editing.overrideValue != null ? (
              <Button title={`↺ ${tr("Reset to default")}`} variant="secondary" disabled={change.isPending}
                onPress={() => change.mutate({ item: editing, to: null, title: er.title, from: fmt(Number(editing.effectiveValue)), toText: `${fmt(Number(editing.defaultValue))} (default)` })} />
            ) : null}
            <Button title={tr("Cancel")} variant="link" onPress={() => setEditing(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  master: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, backgroundColor: "#102A43" },
  masterTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: "#FFFFFF" },
  masterSub: { fontFamily: fonts.regular, fontSize: 12, color: "#FFFFFF", opacity: 0.85 },
  card: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10, backgroundColor: c.surface },
  seg: { flexDirection: "row", gap: 6, padding: 4, borderRadius: 14 },
  segBtn: { flex: 1, height: 38, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segText: { fontFamily: fonts.extrabold, fontSize: 13 },
  value: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  areaChip: { height: 36, paddingHorizontal: 13, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  chipText: { fontFamily: fonts.extrabold, fontSize: 13 },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18, paddingVertical: 8 },
  stepBtn: { width: 58, height: 58, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  stepSign: { fontFamily: fonts.extrabold, fontSize: 28 },
  stepValue: { minWidth: 110, textAlign: "center", fontFamily: fonts.extrabold, fontSize: 26 },
  dim: { opacity: 0.4 },
  quick: { flexDirection: "row", gap: 8 },
  quickChip: { flex: 1, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" }
}));
