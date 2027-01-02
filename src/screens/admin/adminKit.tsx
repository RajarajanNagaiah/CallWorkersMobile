import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, ToastAndroid, Vibration, View } from "react-native";

import { Icon, type IconName } from "../../components/brand";
import type { AdminStackParamList } from "../../navigation/types";
import { useRealtimeConnection, useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

/** The six admin sections (bottom tab bar). Each is a stack screen opened without animation. */
type TabKey = "AdminDash" | "AdminHome" | "AdminCustomers" | "AdminMoney" | "AdminReports" | "AdminMore";
const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "AdminDash", label: "Dashboard", icon: "dashboard" },
  { key: "AdminHome", label: "Workers", icon: "wrench" },
  { key: "AdminCustomers", label: "Customers", icon: "users" },
  { key: "AdminMoney", label: "Money", icon: "rupee" },
  { key: "AdminReports", label: "Reports", icon: "chart" },
  { key: "AdminMore", label: "More", icon: "more" }
];
export const ADMIN_TABS = TABS.map((t) => t.key);

export function AdminTabBar({ active }: { active: TabKey }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<AdminStackParamList>>();

  // SOS: whichever admin section is open (tab screens stay mounted under pushed screens), a new press interrupts.
  useRealtimeConnection();
  useServerEvent<{ incidentId: number; bookingId: number; raisedByRole: string; status: string; pressCount: number }>("SafetyAlert", (e) => {
    if (!e || e.status !== "OPEN") return;   // acknowledge / resolve updates refresh lists only
    Vibration.vibrate([0, 600, 250, 600]);
    Alert.alert(
      `SOS – booking #${e.bookingId}`,
      `${e.raisedByRole === "WORKER" ? tr("The worker pressed SOS") : tr("The customer pressed SOS")}${e.pressCount > 1 ? ` (${e.pressCount} ${tr("times")})` : ""}.`,
      [
        { text: tr("Later"), style: "cancel" },
        { text: tr("Open"), onPress: () => navigation.navigate("AdminSos", { incidentId: e.incidentId }) }
      ]
    );
  });

  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={tr(t.label)}
            accessibilityHint={tr("Long press shows the name")}
            accessibilityState={{ selected: on }}
            // Tabs replace each other, so Back from a tab leaves the admin app instead of walking through every tab.
            onPress={() => !on && navigation.replace(t.key)}
            // Icons only (2027-01-01): names did not line up, worse in Tamil. A long press shows the name.
            onLongPress={() => (Platform.OS === "android" ? ToastAndroid.show(tr(t.label), ToastAndroid.SHORT) : undefined)}
            style={styles.tab}
          >
            <View style={[styles.pill, on && styles.pillOn]}>
              <Icon name={t.icon} size={23} color={on ? colors.link : colors.muted} strokeWidth={t.icon === "more" ? 3 : 2} />
            </View>
            <View style={[styles.dot, on && styles.dotOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** Current time, refreshed every `ms` (keeps "x s left" / "x min ago" moving without impure renders). */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Number tile (dashboard / money). */
export function StatTile({ value, label, sub, tone = "text", subTone, onPress }: {
  value: string;
  label: string;
  sub?: string;
  tone?: "text" | "success" | "warning" | "link" | "danger";
  /** Colour of the small line (default muted). */
  subTone?: "danger" | "warning";
  onPress?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const body = (
    <>
      <Text style={[styles.statValue, { color: colors[tone] }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
      {sub ? <Text style={[styles.statSub, subTone ? { color: colors[subTone], fontFamily: fonts.bold } : null]} numberOfLines={1}>{sub}</Text> : null}
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ""}`} onPress={onPress}
      style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}${sub ? `, ${sub}` : ""}`}>{body}</View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

export function LinkText({ text, onPress }: { text: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10}>
      <Text style={styles.link}>{text}</Text>
    </Pressable>
  );
}

/** Rounded list box: children rows are separated by hairlines. */
export function ListBox({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <View style={styles.box}>{children}</View>;
}

export function ListRow({ title, titleRight, sub, right, onPress, first }: {
  title: string;
  /** Next to the title, e.g. an ⓘ button. */
  titleRight?: ReactNode;
  sub?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  first?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const inner = (
    <>
      <View style={styles.rowMain}>
        {titleRight ? (
          <View style={styles.rowTitleLine}>
            <Text style={[styles.rowTitle, styles.rowTitleShrink]} numberOfLines={1}>{title}</Text>
            {titleRight}
          </View>
        ) : (
          <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        )}
        {sub ? <Text style={styles.rowSub} numberOfLines={2}>{sub}</Text> : null}
      </View>
      {right}
      {onPress ? <Icon name="chevronRight" size={18} color={colors.muted} /> : null}
    </>
  );
  const style = [styles.row, !first && styles.rowBorder];
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [...style, pressed && styles.pressed]}>{inner}</Pressable>
  ) : (
    <View style={style}>{inner}</View>
  );
}

/** Bottom sheet for small edit forms (keyboard-safe, closes with Back). */
export function Sheet({ visible, title, sub, onClose, children }: { visible: boolean; title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <Pressable style={styles.backdropTap} accessibilityLabel={tr("Close")} onPress={onClose} />
        <View style={styles.sheet} accessibilityViewIsModal>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            <Text style={styles.sheetTitle} accessibilityRole="header">{title}</Text>
            {sub ? <Text style={styles.sheetSub}>{sub}</Text> : null}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Horizontal filter chips (one selected). */
export function FilterTabs<K extends string>({ items, value, onChange }: { items: { key: K; label: string }[]; value: K; onChange: (k: K) => void }) {
  const styles = useStyles();
  return (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        {items.map((x) => (
          <Pressable
            key={x.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: value === x.key }}
            onPress={() => onChange(x.key)}
            style={[styles.ftab, value === x.key && styles.ftabOn]}
          >
            <Text style={[styles.ftabText, value === x.key && styles.ftabTextOn]}>{tr(x.label)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export function bookingChip(status: string) {
  switch (status) {
    case "SEARCHING": return <Chip text={tr("Searching")} tone="info" />;
    case "ASSIGNED": return <Chip text={tr("In progress")} tone="info" />;
    case "COMPLETED": return <Chip text={tr("Completed")} tone="success" />;
    case "NO_WORKER_AVAILABLE": return <Chip text={tr("No worker")} tone="warning" />;
    case "CANCELLED": return <Chip text={tr("Cancelled")} tone="muted" />;
    default: return <Chip text={status} tone="muted" />;
  }
}

/** Why a worker in the ring was not invited – plain words for the admin. */
export function failedCheckText(code: string, locationAgeSeconds?: number | null): string {
  switch (code) {
    case "NOT_APPROVED": return "Not approved";
    case "SUSPENDED": return "Suspended";
    case "ACCOUNT_INACTIVE": return "Account inactive";
    case "NO_ACTIVE_SUBSCRIPTION": return "No active subscription";
    case "NOT_AVAILABLE_NOW": return "Not online";
    case "STALE_LOCATION": return locationAgeSeconds ? `Location ${Math.round(locationAgeSeconds / 60)} min old` : "Location too old";
    case "POOR_GPS_ACCURACY": return "Poor GPS accuracy";
    case "OUT_OF_RANGE": return "Too far";
    case "INSIDE_EARLIER_TIER": return "Asked in an earlier ring";
    case "CATEGORY_NOT_SERVED": return "Does not do this service";
    case "OUTSIDE_SERVICE_AREA": return "Outside service area";
    case "HAS_ACTIVE_JOB": return "On another job";
    case "HAS_OPEN_INVITATION": return "Answering another offer";
    case "EXCLUDED_FOR_THIS_BOOKING": return "Already asked for this booking";
    default: return code.replace(/_/g, " ").toLowerCase();
  }
}

/** 9840012345 → "98•••• 2345" (the server masks its own customer data; this is for the dispatch log). */
export const maskMobile = (m: string | null | undefined) =>
  !m ? "—" : m.length >= 10 ? `${m.slice(0, 2)}•••• ${m.slice(-4)}` : `••${m.slice(-2)}`;

export const fmtTime = (d: Date | null) =>
  !d ? "—" : d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

export const rupees = (n: number) =>
  n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 10000 ? `₹${(n / 1000).toFixed(1)}k` : `₹${Math.round(n).toLocaleString("en-IN")}`;

const useStyles = makeStyles((c) => ({
  rowTitleLine: { flexDirection: "row", alignItems: "center", gap: 2 },
  rowTitleShrink: { flexShrink: 1 },
  bar: {
    flexDirection: "row",
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 6,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.border
  },
  tab: { flex: 1, minWidth: 0, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 4 },
  pill: { width: 56, height: 36, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  pillOn: { backgroundColor: c.chipBg },
  dot: { width: 5, height: 5, borderRadius: 999, backgroundColor: "transparent" },
  dotOn: { backgroundColor: c.link },
  stat: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  pressed: { opacity: 0.75 },
  statValue: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.5 },
  statLabel: { fontFamily: fonts.bold, fontSize: 12, color: c.text },
  statSub: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  section: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  sectionTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  link: { fontFamily: fonts.extrabold, fontSize: 13, color: c.link },
  box: { borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, minHeight: 48 },
  rowBorder: { borderTopWidth: 1, borderTopColor: c.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: 2 },
  tabs: { gap: 8, paddingRight: 8 },
  ftab: { height: 38, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  ftabOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  ftabText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.muted },
  ftabTextOn: { color: c.onInverse },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  backdropTap: { flex: 1 },
  sheet: { maxHeight: "88%", borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.surface },
  sheetBody: { gap: 12, padding: 20, paddingBottom: 32 },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  sheetSub: { fontFamily: fonts.regular, fontSize: 13, color: c.muted }
}));
