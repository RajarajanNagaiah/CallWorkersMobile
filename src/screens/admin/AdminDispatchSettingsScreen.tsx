import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { getDispatchSettingHistory, getDispatchSettings, resetDispatchSetting, updateDispatchSetting } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { DispatchSettingHistoryItem, DispatchSettingItem, DispatchSettingsResponse } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { fmtTime, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";

/** Plain names for the admin-editable dispatch settings (keys from DispatchSettingsProvider). */
const LABELS: Record<string, { title: string; unit: string; keyboard: "numeric" | "default"; hint?: string }> = {
  TierTimeoutSeconds: { title: "Time per tier", unit: "s", keyboard: "numeric" },
  MinSearchSeconds: { title: "Shortest search", unit: "s", keyboard: "numeric", hint: "\"No worker\" is never shown sooner. 0 = off" },
  TierRadiusKm: { title: "Tier rings", unit: "km", keyboard: "default", hint: "Comma separated and increasing, e.g. 3,5,10" },
  LocationFreshSeconds: { title: "Location freshness", unit: "s", keyboard: "numeric" },
  MaxInvitationsPerTier: { title: "Invitations per tier", unit: "workers", keyboard: "numeric" },
  MaxConsentShiftKm: { title: "Map-pin limit from booking point", unit: "km", keyboard: "numeric" },
  MaxLocationUpdates: { title: "Location corrections per job", unit: "", keyboard: "numeric" }
};
const label = (s: DispatchSettingItem) => LABELS[s.key] ?? { title: s.key, unit: s.unit, keyboard: "default" as const };
const show = (v: string, unit: string) => (unit === "km" && v.includes(",") ? `${v.split(",").join(" / ")} km` : `${v}${unit ? ` ${unit}` : ""}`);

/** Admin-editable dispatch settings (Phase 7): each change needs a reason and is kept in history. */
export function AdminDispatchSettingsScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<DispatchSettingItem | null>(null);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const settings = useQuery<DispatchSettingsResponse, ApiError>({ queryKey: ["admin", "dispatch-settings"], queryFn: getDispatchSettings });
  const history = useQuery<DispatchSettingHistoryItem[], ApiError>({
    queryKey: ["admin", "dispatch-settings", "history"],
    queryFn: getDispatchSettingHistory,
    enabled: showHistory
  });

  const save = useMutation<unknown, ApiError, "save" | "reset">({
    mutationFn: (kind) => (kind === "save" ? updateDispatchSetting(editing!.key, value, reason) : resetDispatchSetting(editing!.key, reason)),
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
    setReason("");
  };

  if (settings.isPending) return <Loading text="Loading settings…" />;

  return (
    <Screen refreshing={settings.isRefetching} onRefresh={() => void settings.refetch()}>
      <Text style={styles.intro}>Changes apply to new searches within a minute. Every change needs a reason and is kept in history.</Text>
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
                title={l.title}
                sub={`${s.min}–${s.max}${l.unit && l.unit !== "workers" ? ` ${l.unit}` : ""} · default ${show(s.defaultValue, l.unit)}${changed && s.updatedByName ? ` · by ${s.updatedByName}` : ""}`}
                right={
                  <View style={styles.right}>
                    <Text style={[styles.value, changed && styles.valueChanged]}>{show(s.effectiveValue, l.unit)}</Text>
                    {changed ? <Chip text="Changed" tone="info" /> : null}
                  </View>
                }
                onPress={() => open(s)}
              />
            );
          })}
        </ListBox>
      ) : null}

      <Button title={showHistory ? "Hide change history" : "Show change history"} variant="link" onPress={() => setShowHistory((v) => !v)} />
      {showHistory ? (
        history.isPending ? <Loading text="Loading history…" /> : history.data?.length ? (
          <>
            <SectionTitle title="Change history" />
            <ListBox>
              {history.data.map((h, i) => (
                <ListRow
                  key={h.historyId}
                  first={i === 0}
                  title={`${LABELS[h.key]?.title ?? h.key}: ${h.oldValue ?? "default"} → ${h.newValue ?? "default"}`}
                  sub={`${fmtTime(new Date(h.changedAt))} · ${h.changedByName ?? "admin"} · ${h.reason}`}
                />
              ))}
            </ListBox>
          </>
        ) : <Text style={styles.intro}>No changes yet.</Text>
      ) : null}

      <Sheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? label(editing).title : ""}
        sub={editing ? `${editing.description} Allowed ${editing.min}–${editing.max}. Default ${editing.defaultValue}.` : undefined}
      >
        {save.error ? <Banner tone="error" text={save.error.message} /> : null}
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
            <TextField label="Reason (required)" value={reason} onChangeText={setReason} multiline maxLength={300}
              hint="5–300 letters. Kept in the change history." />
            <Button title="Save" loading={save.isPending && save.variables === "save"}
              disabled={!value.trim() || reason.trim().length < 5 || save.isPending} onPress={() => save.mutate("save")} />
            {editing.overrideValue != null ? (
              <Button title="Reset to default" variant="secondary" loading={save.isPending && save.variables === "reset"}
                disabled={reason.trim().length < 5 || save.isPending} onPress={() => save.mutate("reset")} />
            ) : null}
            <Button title="Cancel" variant="link" onPress={() => setEditing(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  right: { alignItems: "flex-end", gap: 4 },
  value: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  valueChanged: { color: c.link }
}));
