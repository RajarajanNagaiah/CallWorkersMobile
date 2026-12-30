import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getDashboardList, type DashListKind } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminDashboardList, AdminListRow } from "../../api/types";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme, type Palette } from "../../theme";
import { ExportBar } from "./exportKit";

type Nav = NativeStackNavigationProp<AdminStackParamList>;

const META: Record<DashListKind, { title: string; sub: string; kind: "done" | "job" | "location" | "menu" | "message" }> = {
  online: { title: "Online workers", sub: "Right now · with GPS age", kind: "done" },
  onjob: { title: "Workers on a job", sub: "Tap for that booking’s tracking", kind: "job" },
  searching: { title: "Searching right now", sub: "Refreshes every 5 s", kind: "location" },
  bookings: { title: "Today's bookings", sub: "By status · tap for tracking", kind: "menu" },
  approvals: { title: "Waiting for approval", sub: "Oldest first", kind: "message" }
};

function tone(t: string, c: Palette) {
  switch (t) {
    case "ok": return { bg: c.successBg, ink: c.success };
    case "bad": return { bg: c.errorBg, ink: c.danger };
    case "warn": return { bg: c.chipBg, ink: c.chipInk };
    case "info": return { bg: c.infoBg, ink: c.link };
    default: return { bg: c.surfaceAlt, ink: c.muted };
  }
}

const initials = (title: string) => {
  const words = title.replace(/[#→·].*$/, "").trim().split(/\s+/).filter(Boolean);
  return (words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toUpperCase();
};

/** The list behind one dashboard tile, in a popup, with area / status chips and Excel / PDF / share. */
export function DashListPopup({ kind, onClose }: { kind: DashListKind; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<Nav>();
  const [group, setGroup] = useState<string | null>(null);
  const meta = META[kind];
  const list = useQuery<AdminDashboardList, ApiError>({
    queryKey: ["admin", "dashlist", kind],
    queryFn: () => getDashboardList(kind),
    refetchInterval: kind === "searching" ? 5_000 : 20_000
  });
  const items = (list.data?.items ?? []).filter((i) => !group || i.group === group);

  const open = (r: AdminListRow) => {
    onClose();
    if (kind === "approvals" && r.workerId) navigation.navigate("AdminWorker", { workerId: r.workerId });
    else if (r.bookingId) navigation.navigate("AdminTrackBooking", { bookingId: r.bookingId });
    else if (r.workerId) navigation.navigate("AdminWorker", { workerId: r.workerId });
  };

  return (
    <ActionPopup kind={meta.kind} onClose={onClose} queue={list.data ? String(list.data.count) : undefined} accessibilityLabel={tr(meta.title)}>
      <View style={styles.head}>
        <Text style={styles.title}>{tr(meta.title)}{list.data ? ` · ${list.data.count}` : ""}</Text>
        <Text style={styles.sub}>{tr(meta.sub)}</Text>
      </View>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.isPending ? <Loading text={tr("Loading…")} /> : null}
      {list.data && list.data.groups.length > 1 ? (
        <View style={styles.chips}>
          <Chip text={`${tr("All")} ${list.data.count}`} on={!group} onPress={() => setGroup(null)} />
          {list.data.groups.map((g) => <Chip key={g.name} text={`${tr(g.name)} ${g.count}`} on={group === g.name} onPress={() => setGroup(g.name)} />)}
        </View>
      ) : null}
      {list.data && items.length === 0 ? <Text style={styles.empty}>{tr("Nobody here right now.")}</Text> : null}
      {items.length ? (
        <View style={styles.box}>
          {items.map((r, i) => {
            const t = tone(r.tone, colors);
            return (
              <Pressable key={r.key} accessibilityRole="button" onPress={() => open(r)} style={({ pressed }) => [styles.row, i > 0 && styles.rowBorder, pressed && styles.pressed]}>
                <View style={[styles.av, { backgroundColor: t.bg }]}><Text style={[styles.avText, { color: t.ink }]}>{initials(r.title)}</Text></View>
                <View style={styles.main}>
                  <View style={styles.top}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{r.title}</Text>
                    {r.tag ? <Text style={[styles.tag, { color: t.ink }]}>{tr(r.tag)}</Text> : null}
                  </View>
                  {r.line1 ? <Text style={styles.line} numberOfLines={1}>{r.line1}</Text> : null}
                  {r.line2 ? <Text style={styles.line} numberOfLines={2}>{r.line2}</Text> : null}
                </View>
                <Text style={styles.chev}>›</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {kind === "approvals" ? <PopupButton title={tr("Open the approval page")} tone="main" height={50} onPress={() => { onClose(); navigation.replace("AdminHome"); }} /> : null}
      <ExportBar table={list.data?.table} xlsxPath={`/api/admin/dashboard/lists/${kind}/xlsx`} />
    </ActionPopup>
  );
}

function Chip({ text, on, onPress }: { text: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={[styles.chip, { backgroundColor: on ? colors.inverse : colors.surfaceAlt }]}>
      <Text style={[styles.chipText, { color: on ? colors.onInverse : colors.text }]}>{text}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  head: { alignItems: "center", gap: 2 },
  title: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text, textAlign: "center" },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 32, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center" },
  chipText: { fontFamily: fonts.extrabold, fontSize: 12 },
  empty: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, textAlign: "center" },
  box: { borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" },
  row: { flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 9, paddingHorizontal: 11 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  pressed: { opacity: 0.7 },
  av: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  avText: { fontFamily: fonts.extrabold, fontSize: 13 },
  main: { flex: 1, minWidth: 0 },
  top: { flexDirection: "row", gap: 6, alignItems: "baseline" },
  rowTitle: { flex: 1, minWidth: 0, fontFamily: fonts.extrabold, fontSize: 13.5, color: c.text },
  tag: { fontFamily: fonts.extrabold, fontSize: 11 },
  line: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted },
  chev: { fontFamily: fonts.extrabold, fontSize: 18, color: c.link }
}));
