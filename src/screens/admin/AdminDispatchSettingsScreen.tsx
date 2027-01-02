import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getDispatchSettingHistory, getDispatchSettings, resetDispatchSetting, updateDispatchSetting } from "../../api/admin";
import type { ApiError } from "../../api/client";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { InfoTip, type TipText } from "../../admin/InfoTip";
import type { DispatchSettingHistoryItem, DispatchSettingItem, DispatchSettingsResponse } from "../../api/types";
import { Screen } from "../../components/Screen";
import type { AdminStackParamList } from "../../navigation/types";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { fmtTime, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";
import { tr } from "../../i18n";

/** Plain names for the admin-editable dispatch settings (keys from DispatchSettingsProvider). */
const LABELS: Record<string, { title: string; unit: string; keyboard: "numeric" | "default"; hint?: string }> = {
  TierTimeoutSeconds: { title: "Time per tier", unit: "s", keyboard: "numeric" },
  MinSearchSeconds: { title: "Shortest search", unit: "s", keyboard: "numeric", hint: "\"No worker\" is never shown sooner. 0 = off" },
  TierRadiusKm: { title: "Tier rings", unit: "km", keyboard: "default", hint: "Comma separated and increasing, e.g. 3,5,10" },
  LocationFreshSeconds: { title: "Location freshness", unit: "s", keyboard: "numeric" },
  MaxInvitationsPerTier: { title: "Invitations per tier", unit: "workers", keyboard: "numeric" },
  MaxConsentShiftKm: { title: "Map-pin limit from booking point", unit: "km", keyboard: "numeric" },
  MaxLocationUpdates: { title: "Location corrections per job", unit: "", keyboard: "numeric" },
  AutoOfflineMinutes: { title: "Old GPS → offline by itself", unit: "min", keyboard: "numeric", hint: "0 = off, else 10–240" },
  DemandAlertEnabled: { title: "“People near you are searching” alert", unit: "", keyboard: "numeric", hint: "1 = on, 0 = off" },
  DailySummaryHour: { title: "Morning summary to admins", unit: "h IST", keyboard: "numeric", hint: "Hour of the day, e.g. 8. 0 = off" }
};
const label = (s: DispatchSettingItem) => LABELS[s.key] ?? { title: s.key, unit: s.unit, keyboard: "default" as const };
const show = (v: string, unit: string) => (unit === "km" && v.includes(",") ? `${v.split(",").join(" / ")} km` : `${v}${unit ? ` ${unit}` : ""}`);

/** ⓘ text: what each setting does, when to change it and what people see. */
const TIPS: Record<string, Omit<TipText, "title" | "facts">> = {
  TierTimeoutSeconds: {
    what: "How long each ring (3 km, 5 km, 10 km) waits for a worker to accept before the next, wider ring is asked.",
    when: "Raise it if workers say the alert ends before they can answer. Lower it if customers wait too long.",
    effect: "Worker: the countdown on a new job. Customer: how fast the search widens.",
    example: "20 s → the whole 3-ring search takes about 1 minute."
  },
  MinSearchSeconds: {
    what: "When no worker is free, the search keeps looking (every 5 s) this long before the customer sees “No worker”. A free worker is still asked at once.",
    when: "Raise it when few workers are online and many searches end in “No worker”. 0 turns it off.",
    effect: "Customer: “Searching for 0:45” with “all workers are busy” or “nobody joined yet”.",
    example: "120 s → a customer waits up to 2 minutes before “No worker”."
  },
  TierRadiusKm: {
    what: "The search rings, nearest first. Each ring searches the whole circle from the customer's place.",
    when: "Make them wider in areas with few workers; never more than 10 km.",
    effect: "Worker: jobs farther away may be offered.",
    example: "3,5,10 → 3 km first, then 5 km, then 10 km."
  },
  LocationFreshSeconds: {
    what: "A worker's GPS older than this is ignored (they are treated as not near).",
    when: "Raise it if phones send location slowly and good workers are missed.",
    effect: "Worker: must keep the app sharing location while online.",
    example: "120 s → location must be less than 2 minutes old."
  },
  MaxInvitationsPerTier: {
    what: "How many workers in one ring get the job alert at the same time. The first to accept gets it.",
    when: "Raise it if jobs often go unanswered; lower it if many workers complain of lost jobs.",
    effect: "Worker: “assigned to another worker” when someone else accepted first."
  },
  MaxConsentShiftKm: {
    what: "How far the customer may move the map pin from the place they booked at, when sharing the exact place.",
    when: "Keep small so a worker is not sent somewhere far from where the job was offered."
  },
  MaxLocationUpdates: {
    what: "How many times the customer may correct the job place during one job.",
    when: "Keep small to stop misuse."
  },
  AutoOfflineMinutes: {
    what: "A worker who shows Online but sends no GPS for this long goes Offline by itself. At half the time he gets a push: “We can't see your location – open the app”.",
    when: "Keep it on so the dashboard and the search only count workers who can really get a job. Old test data clears itself too.",
    effect: "Worker: a push, then Offline. He goes online again with one tap.",
    example: "30 min → push at 15 min, Offline at 30 min."
  },
  DemandAlertEnabled: {
    what: "Offline workers get “3 people near you need an Electrician – go online now” when customers near them search for their service.",
    when: "Turn off if workers find it too much. It is sent at most once in 2 hours per worker, never 10 pm – 7 am.",
    effect: "Worker: a push that opens “Work is waiting near you” with a Go online button."
  },
  DailySummaryHour: {
    what: "Every morning at this hour (IST) admins get a push with yesterday's numbers and where workers were short.",
    when: "0 turns it off.",
    effect: "Admin: the push opens “Yesterday” with Excel and PDF downloads."
  }
};
const tipFor = (s: DispatchSettingItem): TipText => {
  const l = label(s);
  return {
    title: l.title,
    what: TIPS[s.key]?.what ?? s.description,
    when: TIPS[s.key]?.when,
    effect: TIPS[s.key]?.effect,
    example: TIPS[s.key]?.example,
    facts: [
      { k: "Now", v: show(s.effectiveValue, l.unit) },
      { k: "Default", v: show(s.defaultValue, l.unit) },
      { k: "Allowed", v: `${s.min}–${s.max}` }
    ]
  };
};

/** Admin-editable dispatch settings (Phase 7): each change needs a reason and is kept in history. */
export function AdminDispatchSettingsScreen() {
  const styles = useStyles();
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<DispatchSettingItem | null>(null);
  const [value, setValue] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const settings = useQuery<DispatchSettingsResponse, ApiError>({ queryKey: ["admin", "dispatch-settings"], queryFn: getDispatchSettings });
  const history = useQuery<DispatchSettingHistoryItem[], ApiError>({
    queryKey: ["admin", "dispatch-settings", "history"],
    queryFn: getDispatchSettingHistory,
    enabled: showHistory
  });

  const save = useMutation<unknown, ApiError, "save" | "reset">({
    mutationFn: (kind) => {
      const l = label(editing!);
      describeNextChange({
        setting: l.title,
        screen: "Dispatch settings",
        from: show(editing!.effectiveValue, l.unit),
        to: kind === "save" ? show(value.trim(), l.unit) : `${show(editing!.defaultValue, l.unit)} (default)`,
        impact: TIPS[editing!.key]?.effect ?? "Applies to every new search within a minute."
      });
      return kind === "save" ? updateDispatchSetting(editing!.key, value, "") : resetDispatchSetting(editing!.key, "");
    },
    onSuccess: (_d, kind) => {
      setNotice(`${label(editing!).title} ${kind === "save" ? "updated" : "reset to default"}. New searches use it within a minute.`);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "dispatch-settings"] });
    }
  });

  const open = (s: DispatchSettingItem) => {
    save.reset();
    setEditing(s);
    setValue(s.effectiveValue);
  };

  if (settings.isPending) return <Loading text={tr("Loading settings…")} />;

  return (
    <Screen refreshing={settings.isRefetching} onRefresh={() => void settings.refetch()}>
      <Text style={styles.intro}>{tr("Changes apply to new searches within a minute. Tap ⓘ to see what a setting does. Every change asks “Are you sure?” and a reason, and is kept in the Change log.")}</Text>
      {settings.error ? <Banner tone="error" text={settings.error.message} /> : null}
      {notice ? <Banner tone="success" text={notice} /> : null}

      {settings.data ? (
        <ListBox>
          {settings.data.settings.filter((s) => (s.group ?? "DISPATCH") === "DISPATCH").map((s, i) => {
            const l = label(s);
            const changed = s.overrideValue != null;
            return (
              <ListRow
                key={s.key}
                first={i === 0}
                title={tr(l.title)}
                titleRight={<InfoTip tip={tipFor(s)} onChange={() => open(s)} />}
                sub={`${s.min}–${s.max}${l.unit && l.unit !== "workers" ? ` ${l.unit}` : ""} · ${tr("default")} ${show(s.defaultValue, l.unit)}${changed && s.updatedByName ? ` · ${tr("by")} ${s.updatedByName}` : ""}`}
                right={
                  <View style={styles.right}>
                    <Text style={[styles.value, changed && styles.valueChanged]}>{show(s.effectiveValue, l.unit)}</Text>
                    {changed ? <Chip text={tr("Changed")} tone="info" /> : null}
                  </View>
                }
                onPress={() => open(s)}
              />
            );
          })}
        </ListBox>
      ) : null}

      {settings.data && settings.data.settings.some((x) => x.group === "WORKERS") ? (
        <>
          <SectionTitle title={tr("Workers")} />
          <AutoOfflineCard item={settings.data.settings.find((x) => x.key === "AutoOfflineMinutes")}
            onDone={(text) => { setNotice(text); void queryClient.invalidateQueries({ queryKey: ["admin", "dispatch-settings"] }); }} />
          <ListBox>
            {settings.data.settings.filter((x) => x.group === "WORKERS" && x.key !== "AutoOfflineMinutes").map((x, i) => {
              const l = label(x);
              const changed = x.overrideValue != null;
              const text = x.key === "DemandAlertEnabled" ? (x.effectiveValue === "1" ? tr("On") : tr("Off"))
                : x.effectiveValue === "0" ? tr("Off") : show(x.effectiveValue, l.unit);
              return (
                <ListRow key={x.key} first={i === 0} title={tr(l.title)}
                  titleRight={<InfoTip tip={tipFor(x)} onChange={() => open(x)} />}
                  sub={l.hint ? tr(l.hint) : undefined}
                  right={<Text style={[styles.value, changed && styles.valueChanged]}>{text}</Text>}
                  onPress={() => open(x)} />
              );
            })}
          </ListBox>
        </>
      ) : null}

      <Button title={tr("Settings change log (all screens)")} variant="secondary" onPress={() => navigation.navigate("AdminChangeLog")} />
      <Button title={showHistory ? tr("Hide change history") : tr("Show change history")} variant="link" onPress={() => setShowHistory((v) => !v)} />
      {showHistory ? (
        history.isPending ? <Loading text={tr("Loading history…")} /> : history.data?.length ? (
          <>
            <SectionTitle title={tr("Change history")} />
            <ListBox>
              {history.data.map((h, i) => (
                <ListRow
                  key={h.historyId}
                  first={i === 0}
                  title={`${tr(LABELS[h.key]?.title ?? h.key)}: ${h.oldValue ?? tr("default")} → ${h.newValue ?? tr("default")}`}
                  sub={`${fmtTime(new Date(h.changedAt))} · ${h.changedByName ?? tr("admin")} · ${h.reason}`}
                />
              ))}
            </ListBox>
          </>
        ) : <Text style={styles.intro}>{tr("No changes yet.")}</Text>
      ) : null}

      <Sheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? label(editing).title : ""}
        sub={editing ? `${editing.description} Allowed ${editing.min}–${editing.max}. Default ${editing.defaultValue}.` : undefined}
      >
        {save.error && !isCancelledChange(save.error) ? <Banner tone="error" text={save.error.message} /> : null}
        {editing ? (
          <>
            <TextField
              label={`New value${label(editing).unit ? ` (${label(editing).unit})` : ""}`}
              value={value}
              onChangeText={setValue}
              keyboardType={label(editing).keyboard === "numeric" ? "decimal-pad" : "default"}
              hint={label(editing).hint}
              maxLength={100}
            />
            <Button title={tr("Save")} loading={save.isPending && save.variables === "save"}
              disabled={!value.trim() || value.trim() === editing.effectiveValue || save.isPending} onPress={() => save.mutate("save")} />
            {editing.overrideValue != null ? (
              <Button title={tr("Reset to default")} variant="secondary" loading={save.isPending && save.variables === "reset"}
                disabled={save.isPending} onPress={() => save.mutate("reset")} />
            ) : null}
            <Button title={tr("Cancel")} variant="link" onPress={() => setEditing(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

/** Old GPS → offline: 15 min / 30 min / 1 h / Off chips (mockup NxOnline). Each tap asks “Are you sure?” with a reason. */
function AutoOfflineCard({ item, onDone }: { item?: DispatchSettingItem; onDone: (text: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const choices = [{ v: "15", t: "15 min" }, { v: "30", t: "30 min" }, { v: "60", t: "1 h" }, { v: "0", t: tr("Off") }];
  const word = (v: string) => (v === "0" ? "Off" : `${v} min`);
  const save = useMutation<unknown, ApiError, string>({
    mutationFn: (v) => {
      describeNextChange({
        setting: "Old GPS → offline by itself", screen: "Dispatch settings", from: word(item?.effectiveValue ?? ""), to: word(v),
        impact: "Online workers whose GPS stops get a push at half the time, then go Offline."
      });
      return updateDispatchSetting("AutoOfflineMinutes", v, "");
    },
    onSuccess: (_d, v) => onDone(`${tr("Old GPS → offline by itself")}: ${v === "0" ? tr("Off") : word(v)}.`)
  });
  if (!item) return null;
  const now = item.effectiveValue;
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{tr("Old GPS → offline by itself")}</Text>
      <Text style={styles.intro}>{tr("A worker who shows Online but sends no GPS for this long goes Offline by itself. He gets a push first: “We can't see your location – open the app”.")}</Text>
      {save.error && !isCancelledChange(save.error) ? <Banner tone="error" text={save.error.message} /> : null}
      <View style={styles.chips} accessibilityRole="radiogroup">
        {choices.map((c) => {
          const on = now === c.v;
          return (
            <Pressable key={c.v} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: save.isPending }}
              disabled={save.isPending || on} onPress={() => save.mutate(c.v)}
              style={[styles.seg, { backgroundColor: on ? colors.inverse : colors.surfaceAlt }]}>
              <Text style={[styles.segText, { color: on ? colors.onInverse : colors.text }]}>{c.t}</Text>
            </Pressable>
          );
        })}
      </View>
      {!choices.some((c) => c.v === now) ? <Text style={styles.intro}>{tr("Now")}: {word(now)}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  chips: { flexDirection: "row", gap: 6 },
  seg: { flex: 1, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segText: { fontFamily: fonts.extrabold, fontSize: 12.5 },
  intro: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  right: { alignItems: "flex-end", gap: 4 },
  value: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  valueChanged: { color: c.link }
}));
