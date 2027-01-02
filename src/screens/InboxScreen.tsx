import { useNavigation } from "@react-navigation/native";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { ApiError } from "../api/client";
import { getInbox } from "../api/inbox";
import type { InboxItem, InboxLane } from "../api/types";
import { ActionPopup } from "../components/ActionPopup";
import { Icon } from "../components/brand";
import { Screen } from "../components/Screen";
import { Banner, Loading } from "../components/ui";
import { tr } from "../i18n";
import { NOTICE_COLORS, NOTICE_LEGEND, noticeLevel } from "../notifications/notificationColors";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { fonts, makeStyles, useTheme } from "../theme";

/*
 * 🔔 Inbox (2027-01-01; mockups PvInboxCust / PvInboxWorker). One list for customers and workers, split into
 * ⚡ Now and 📅 Plan ahead. A worker's plan-ahead request turns grey "✓ Already booked" once the customer chose
 * someone else – it cannot be opened and shows nothing about the job. Read / unread is kept on this phone.
 */

const PLAN_BLUE = NOTICE_COLORS.blue;
const NOW_ORANGE = NOTICE_COLORS.orange;

const seenKey = (userId: number | undefined, lane: InboxLane) => `${userId ?? 0}:${lane}`;

/** Unread counts for the 🔔 button (both lanes). */
export function useInboxUnread() {
  const userId = useAuthStore((s) => s.session?.userId);
  const seen = useSettingsStore((s) => s.inboxSeen);
  const q = useQuery<InboxItem[], ApiError>({ queryKey: ["inbox", "all"], queryFn: () => getInbox(), refetchInterval: 90_000, enabled: !!userId });
  const count = (lane: InboxLane) => (q.data ?? []).filter((i) => i.lane === lane && i.notificationId > (seen[seenKey(userId, lane)] ?? 0)).length;
  const now = count("NOW"), plan = count("PLAN");
  return { now, plan, total: now + plan };
}

/** The round 🔔 button for a home header, with the unread count. */
export function InboxBell({ onPress }: { onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { total } = useInboxUnread();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={total > 0 ? tr("Inbox, {n} new", { n: total }) : tr("Inbox")} onPress={onPress}
      style={({ pressed }) => [styles.bell, pressed && styles.pressed]} hitSlop={6}>
      <Icon name="bell" size={20} color={colors.text} />
      {total > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{total > 9 ? "9+" : total}</Text></View> : null}
    </Pressable>
  );
}

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

export function InboxScreen() {
  const styles = useStyles();
  // Shared by the customer and the worker stacks; routes are checked by role below.
  const navigation = useNavigation<{ navigate: (screen: string, params?: object) => void }>();
  const session = useAuthStore((s) => s.session);
  const isWorker = session?.role === "WORKER";
  const seen = useSettingsStore((s) => s.inboxSeen);
  const setSeen = useSettingsStore((s) => s.setInboxSeen);
  const { now: nowNew, plan: planNew } = useInboxUnread();
  const [lane, setLane] = useState<InboxLane>(planNew > 0 && nowNew === 0 ? "PLAN" : "NOW");
  const q = useQuery<InboxItem[], ApiError>({ queryKey: ["inbox", lane], queryFn: () => getInbox(lane), refetchInterval: 60_000 });
  const key = seenKey(session?.userId, lane);
  // What was unread when this screen opened stays bold while you look; each tab is then marked read.
  const [before] = useState<Record<string, number>>(() => {
    const all = useSettingsStore.getState().inboxSeen;
    const uid = useAuthStore.getState().session?.userId;
    return { NOW: all[seenKey(uid, "NOW")] ?? 0, PLAN: all[seenKey(uid, "PLAN")] ?? 0 };
  });
  const newest = q.data?.[0]?.notificationId ?? 0;
  useEffect(() => {
    if (newest && (seen[key] ?? 0) < newest) setSeen(key, newest);
  }, [key, newest, seen, setSeen]);
  const seenBefore = before[lane] ?? 0;
  // Colour legend: shown once on the first visit, then behind the ⓘ button.
  const legendSeen = useSettingsStore((s) => s.colorLegendSeen);
  const setLegendSeen = useSettingsStore((s) => s.setColorLegendSeen);
  const [legend, setLegend] = useState(() => !useSettingsStore.getState().colorLegendSeen);
  const closeLegend = () => { setLegend(false); if (!legendSeen) setLegendSeen(true); };
  // Red ones that still need you come first; the rest stay newest first.
  const items = [...(q.data ?? [])].sort((a, b) => {
    const ra = a.state === "OPEN" && noticeLevel(a.eventType) === "red" ? 1 : 0;
    const rb = b.state === "OPEN" && noticeLevel(b.eventType) === "red" ? 1 : 0;
    return rb - ra || b.notificationId - a.notificationId;
  });

  const open = (i: InboxItem) => {
    if (!i.canOpen) return;
    if (i.lane === "PLAN" && i.seriesId) navigation.navigate(isWorker ? "WorkerScheduleDetail" : "ScheduleDetail", { seriesId: i.seriesId });
    else if (isWorker) navigation.navigate("WorkerHome");
    else if (i.bookingId) navigation.navigate("BookingProgress", { bookingId: i.bookingId });
  };

  const tabs: { key: InboxLane; label: string; n: number; color: string }[] = [
    { key: "NOW", label: `⚡ ${tr("Now")}`, n: nowNew, color: NOW_ORANGE },
    { key: "PLAN", label: `📅 ${tr("Plan ahead")}`, n: planNew, color: PLAN_BLUE }
  ];

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {tabs.map((t) => (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityState={{ selected: lane === t.key }} onPress={() => setLane(t.key)}
            style={({ pressed }) => [styles.tab, lane === t.key && styles.tabOn, pressed && styles.pressed]}>
            <Text style={[styles.tabText, lane === t.key && styles.tabTextOn]}>{t.label}</Text>
            {t.n > 0 && lane !== t.key ? <View style={[styles.dot, { backgroundColor: t.color }]}><Text style={styles.dotText}>{t.n}</Text></View> : null}
          </Pressable>
        ))}
      </View>

      {q.isPending ? <Loading text={tr("Loading…")} /> : null}
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {q.data && q.data.length === 0 ? (
        <Banner text={lane === "NOW" ? tr("No messages about instant jobs yet.") : tr("No messages about plan-ahead jobs yet.")} />
      ) : null}

      <Pressable accessibilityRole="button" onPress={() => setLegend(true)} style={({ pressed }) => [styles.legendLink, pressed && styles.pressed]}>
        <View style={styles.legendDots}>{NOTICE_LEGEND.map((g) => <View key={g.level} style={[styles.legendDot, { backgroundColor: NOTICE_COLORS[g.level] }]} />)}</View>
        <Text style={styles.legendLinkText}>ⓘ {tr("What the colours mean")}</Text>
      </Pressable>

      {items.map((i) => {
        const locked = i.state !== "OPEN";
        const unread = !locked && i.notificationId > seenBefore;
        const level = noticeLevel(i.eventType);
        const stripe = locked ? null : NOTICE_COLORS[level];
        return (
          <Pressable key={i.notificationId} disabled={!i.canOpen} accessibilityRole={i.canOpen ? "button" : undefined}
            accessibilityState={{ disabled: !i.canOpen }} onPress={() => open(i)}
            style={({ pressed }) => [styles.item, locked && styles.itemLocked, stripe ? { borderLeftColor: stripe } : null,
              !locked && level === "red" ? styles.itemRed : null, pressed && styles.pressed]}>
            <View style={styles.itemHead}>
              {stripe ? <View style={[styles.levelDot, { backgroundColor: stripe }]} /> : null}
              <Text style={[styles.title, unread && styles.titleUnread, locked && styles.muted]} numberOfLines={2}>{i.title}</Text>
              <Text style={styles.time}>{when(i.createdAt)}</Text>
            </View>
            {i.body ? <Text style={[styles.body, locked && styles.muted]} numberOfLines={3}>{i.body}</Text> : null}
            {locked ? (
              <Text style={styles.lockPill}>{i.state === "ALREADY_BOOKED" ? `✓ ${tr("Already booked")}` : tr("Closed")}</Text>
            ) : null}
          </Pressable>
        );
      })}
      {lane === "PLAN" && isWorker ? (
        <Text style={styles.small}>{tr("“Already booked” means the customer chose another worker. These cannot be opened.")}</Text>
      ) : null}

      {legend ? (
        <ActionPopup kind="message" onClose={closeLegend} accessibilityLabel={tr("What the colours mean")}>
          <Text style={styles.legendTitle}>{tr("What the colours mean")}</Text>
          {NOTICE_LEGEND.map((g) => (
            <View key={g.level} style={styles.legendRow}>
              <View style={[styles.legendBig, { backgroundColor: NOTICE_COLORS[g.level] }]} />
              <Text style={styles.legendName}>{tr(g.name)}</Text>
              <Text style={styles.legendMeaning}>{tr(g.meaning)}</Text>
            </View>
          ))}
          <Text style={styles.small}>{tr("The same colour shows on your phone’s notification icon.")}</Text>
        </ActionPopup>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  pressed: { opacity: 0.85 },
  bell: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginRight: 8 },
  badge: { position: "absolute", top: -3, right: -3, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: c.danger, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fonts.extrabold, fontSize: 10.5, color: "#FFFFFF" },
  tabs: { flexDirection: "row", gap: 6, padding: 4, borderRadius: 16, backgroundColor: c.surfaceAlt, marginBottom: 12 },
  tab: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  tabOn: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  tabText: { fontFamily: fonts.bold, fontSize: 14.5, color: c.muted },
  tabTextOn: { color: c.text },
  dot: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  dotText: { fontFamily: fonts.extrabold, fontSize: 11, color: "#FFFFFF" },
  item: { padding: 12, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderLeftWidth: 5, borderLeftColor: c.border, gap: 4, marginBottom: 8 },
  itemRed: { backgroundColor: c.danger + "14" },
  levelDot: { width: 10, height: 10, borderRadius: 5, marginTop: 5 },
  legendLink: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-end", marginBottom: 8, paddingVertical: 4 },
  legendDots: { flexDirection: "row", gap: 3 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLinkText: { fontFamily: fonts.bold, fontSize: 12.5, color: c.link },
  legendTitle: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text, marginBottom: 6 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  legendBig: { width: 18, height: 18, borderRadius: 9 },
  legendName: { width: 80, fontFamily: fonts.bold, fontSize: 14, color: c.text },
  legendMeaning: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, color: c.muted },
  itemLocked: { backgroundColor: c.surfaceAlt, opacity: 0.7 },
  itemHead: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: c.text },
  titleUnread: { fontFamily: fonts.extrabold },
  time: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted },
  body: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  muted: { color: c.muted },
  lockPill: { alignSelf: "flex-start", fontFamily: fonts.extrabold, fontSize: 11.5, color: c.muted, backgroundColor: c.surface, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted, marginTop: 6 }
}));
