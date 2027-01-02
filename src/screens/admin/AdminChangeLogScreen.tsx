import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { listAdminUsers, listChangeLog } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminChangeLogItem, AdminChangeLogResponse, AdminUser } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { FilterTabs, Sheet } from "./adminKit";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

const SCREENS: { key: string; label: string }[] = [
  { key: "", label: "All" },
  { key: "DISPATCH", label: "Dispatch" },
  { key: "PRICING", label: "Job & pricing" },
  { key: "FEE", label: "Fee" },
  { key: "CATEGORIES", label: "Categories" },
  { key: "AREAS", label: "Areas" },
  { key: "ADMINS", label: "Admins" },
  { key: "SCHEDULE", label: "Scheduled jobs" }
];
const SCREEN_LABEL = Object.fromEntries(SCREENS.map((s) => [s.key, s.label]));

type Range = "7" | "30" | "all";

const istDate = (daysAgo: number) => {
  const d = new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
};

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return sameDay ? `Today ${time}` : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })} ${time}`;
};

const maskMobile = (m: string | null) => (!m ? "" : m.length >= 10 ? `+91 ${m.slice(0, 2)}••• ••${m.slice(-3)}` : m);

/** Admin: who changed which setting, old → new, why, from which phone. Read only. */
export function AdminChangeLogScreen() {
  const styles = useStyles();
  const [screen, setScreen] = useState("");
  const [range, setRange] = useState<Range>("30");
  const [adminId, setAdminId] = useState<number | undefined>(undefined);
  const [open, setOpen] = useState<AdminChangeLogItem | null>(null);

  const admins = useQuery<AdminUser[], ApiError>({ queryKey: ["admin", "admins"], queryFn: listAdminUsers });
  const log = useInfiniteQuery<AdminChangeLogResponse, ApiError>({
    queryKey: ["admin", "change-log", screen, range, adminId],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => listChangeLog({
      screen: screen || undefined,
      adminId,
      from: range === "all" ? undefined : istDate(Number(range)),
      page: pageParam as number
    }),
    getNextPageParam: (last) => (last.changes.page < last.changes.totalPages ? last.changes.page + 1 : undefined)
  });

  if (log.isPending) return <Loading text={tr("Loading the change log…")} />;
  const first = log.data?.pages[0];
  const rows = log.data?.pages.flatMap((p) => p.changes.items) ?? [];

  return (
    <Screen refreshing={log.isRefetching} onRefresh={() => void log.refetch()}>
      {log.error ? <Banner tone="error" text={log.error.message} /> : null}
      {first && !first.ready ? (
        <Banner tone="warning" text={tr("The change log is not set up yet. Run “Settings Safety and Language\\001” in SQL Server; changes are recorded from then on.")} />
      ) : null}
      {first?.owner ? (
        <View style={styles.owner}>
          <Text style={styles.ownerLabel}>{tr("Main admin")}</Text>
          <Text style={styles.ownerName}>{first.owner.fullName ?? "—"} · {maskMobile(first.owner.mobileNumber)}</Text>
        </View>
      ) : null}

      <FilterTabs<string> items={SCREENS} value={screen} onChange={setScreen} />
      <View style={styles.filters}>
        <FilterTabs<Range> items={[{ key: "7", label: "7 days" }, { key: "30", label: "30 days" }, { key: "all", label: "All" }]} value={range} onChange={setRange} />
      </View>
      {admins.data && admins.data.length > 1 ? (
        <FilterTabs<string>
          items={[{ key: "", label: "All admins" }, ...admins.data.map((a) => ({ key: String(a.userId), label: a.fullName ?? a.mobileNumber }))]}
          value={adminId ? String(adminId) : ""}
          onChange={(k) => setAdminId(k ? Number(k) : undefined)}
        />
      ) : null}

      <View style={styles.table} accessibilityRole="list">
        <View style={[styles.tr, styles.th]}>
          <Text style={[styles.thText, styles.c1]}>{tr("WHEN · WHO")}</Text>
          <Text style={[styles.thText, styles.c2]}>{tr("SETTING · REASON")}</Text>
          <Text style={[styles.thText, styles.c3]}>{tr("OLD → NEW")}</Text>
        </View>
        {rows.length === 0 ? <Text style={styles.empty}>{tr("No changes in this view.")}</Text> : null}
        {rows.map((r) => (
          <Pressable key={r.changeId} accessibilityRole="button" onPress={() => setOpen(r)} style={({ pressed }) => [styles.tr, styles.td, pressed && styles.pressed]}>
            <View style={styles.c1}>
              <Text style={styles.strong}>{when(r.changedAt)}</Text>
              <Text style={styles.small} numberOfLines={1}>{r.adminName ?? r.mobileNumber ?? "—"}</Text>
            </View>
            <View style={styles.c2}>
              <Text style={styles.strong} numberOfLines={1}>{r.settingName}</Text>
              <Text style={styles.small} numberOfLines={2}>{SCREEN_LABEL[r.screen] ?? r.screen} · “{r.reason}”</Text>
            </View>
            <Text style={[styles.c3, styles.change]} numberOfLines={3}>
              <Text style={styles.old}>{r.oldValue ?? "—"}</Text> → {r.newValue ?? "—"}
            </Text>
          </Pressable>
        ))}
      </View>
      {log.hasNextPage ? <Button title={tr("Show more")} variant="secondary" loading={log.isFetchingNextPage} onPress={() => void log.fetchNextPage()} /> : null}
      <Text style={styles.note}>{tr("Read only. Nobody can edit or delete these rows.")}</Text>

      <Sheet visible={!!open} title={open ? `Change #${open.changeId}` : ""} sub={open ? `${SCREEN_LABEL[open.screen] ?? open.screen} · ${open.settingKey}` : undefined} onClose={() => setOpen(null)}>
        {open ? (
          <>
            <Text style={styles.detailTitle}>{open.settingName}</Text>
            <Text style={styles.detailChange}><Text style={styles.old}>{open.oldValue ?? "—"}</Text>  →  {open.newValue ?? "—"}</Text>
            <View style={styles.reason}><Text style={styles.reasonText}><Text style={styles.strong}>{tr("Reason:")}{" "}</Text>{open.reason}</Text></View>
            <View style={styles.facts}>
              {[
                ["Changed by", `${open.adminName ?? "—"}${open.wasOwner ? " (Main admin)" : ""}`],
                ["Mobile", open.mobileNumber ? `+91 ${open.mobileNumber}` : "—"],
                ["When", new Date(open.changedAt).toLocaleString("en-IN")],
                ["Phone", [open.deviceModel, open.platform].filter(Boolean).join(" · ") || "—"],
                ["App", open.appVersion ?? "—"],
                ["IP", open.ipAddress ?? "—"],
                ["Confirmed", open.confirmed ? "Yes – “I am sure” ticked" : open.source === "IMPORTED" ? "Older history (before the confirm box)" : "No"]
              ].map(([k, v], i) => (
                <View key={k} style={[styles.fact, i > 0 && styles.factLine]}>
                  <Text style={styles.factKey}>{k}</Text>
                  <Text style={styles.factValue}>{v}</Text>
                </View>
              ))}
            </View>
            {open.source === "IMPORTED" ? <Chip text={tr("Copied from the older history")} tone="muted" /> : null}
            <Button title={tr("Close")} variant="link" onPress={() => setOpen(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  owner: { padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, gap: 2 },
  ownerLabel: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  ownerName: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  filters: { marginTop: -4 },
  table: { borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  tr: { flexDirection: "row", gap: 8, paddingHorizontal: 12 },
  th: { paddingVertical: 9, backgroundColor: c.surfaceAlt },
  td: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border },
  thText: { fontFamily: fonts.extrabold, fontSize: 10.5, letterSpacing: 0.3, color: c.muted },
  c1: { width: 78 },
  c2: { flex: 1, minWidth: 0 },
  c3: { width: 92, textAlign: "right" },
  strong: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 15, color: c.muted },
  change: { fontFamily: fonts.extrabold, fontSize: 12, color: c.text },
  old: { color: c.muted },
  empty: { padding: 16, fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  pressed: { opacity: 0.7 },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  detailTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  detailChange: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  reason: { padding: 12, borderRadius: 12, backgroundColor: c.surfaceAlt },
  reasonText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text },
  facts: { borderRadius: 14, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  fact: { flexDirection: "row", gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
  factLine: { borderTopWidth: 1, borderTopColor: c.border },
  factKey: { width: 92, fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  factValue: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: c.text }
}));
