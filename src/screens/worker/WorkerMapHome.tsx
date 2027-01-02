import * as Location from "expo-location";
import { useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, ToastAndroid, useWindowDimensions, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { Icon, PulseRings, ThemeToggle, type IconName } from "../../components/brand";
import { mapsEnabled } from "../../config/env";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

type Point = { latitude: number; longitude: number };

/**
 * Worker home when approved and paid, with no current job – driver-app style (Ola / Uber):
 * full-screen map with the worker's position, a status pill on top and a bottom sheet with the big GO button,
 * today's numbers, incoming job offers and shortcuts.
 */
export function WorkerMapHome({
  name,
  online,
  switching,
  onGoOnline,
  onGoOffline,
  position,
  offers,
  offerCount,
  notices,
  todayJobs,
  rating,
  live,
  onHistory,
  onServices,
  onAlerts,
  onPayments,
  onEarnings,
  onSchedules,
  onPlans,
  schedulesNew = 0,
  onInbox,
  inboxNew = 0,
  onProfile,
  onLogout
}: {
  name: string;
  online: boolean;
  switching: boolean;
  onGoOnline: () => void;
  onGoOffline: () => void;
  position: Point | null;
  /** InvitationCard list (shown in the sheet like an incoming ride request). */
  offers: ReactNode;
  offerCount: number;
  /** Errors / warnings to show in the sheet. */
  notices: ReactNode;
  todayJobs: number;
  rating: number | null;
  live: boolean;
  onHistory: () => void;
  onServices: () => void;
  /** "Job alert check": make alerts reach a locked phone. */
  onAlerts: () => void;
  onPayments: () => void;
  onEarnings: () => void;
  /** Scheduled jobs (2027-01-01): shown only while the admin switch is on. */
  onSchedules?: () => void;
  onPlans?: () => void;
  /** 🔔 inbox and its unread count. */
  onInbox?: () => void;
  inboxNew?: number;
  /** Open requests not opened yet (dot on the icon). */
  schedulesNew?: number;
  onProfile: () => void;
  onLogout: () => void;
}) {
  const styles = useStyles();
  const { colors, dark } = useTheme();
  const { height } = useWindowDimensions();
  const here = useLastKnownPosition(position);

  return (
    <View style={styles.root}>
      {mapsEnabled && here ? (
        <MapView
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          customMapStyle={dark ? DARK_MAP : []}
          region={{ ...here, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
          toolbarEnabled={false}
          rotateEnabled={false}
          showsCompass={false}
          showsMyLocationButton={false}
          mapPadding={{ top: 0, right: 0, bottom: height * 0.32, left: 0 }}
        >
          <Marker coordinate={here} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false} accessibilityLabel={tr("You")}>
            <View style={styles.meRing}>
              <View style={[styles.meDot, { backgroundColor: online ? colors.accent : colors.muted }]} />
            </View>
          </Marker>
        </MapView>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noMap]}>
          <View style={styles.noMapArt}>
            <PulseRings width={340} height={300} />
          </View>
        </View>
      )}

      <SafeAreaView style={styles.overlay} edges={["top", "bottom", "left", "right"]} pointerEvents="box-none">
        <View style={styles.topBar} pointerEvents="box-none">
          <View style={styles.namePill}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(name || "W").slice(0, 1).toUpperCase()}</Text>
            </View>
            <Text style={styles.nameText} numberOfLines={1}>{name || tr("Worker")}</Text>
          </View>
          <ThemeToggle />
        </View>

        <View style={styles.statusWrap} pointerEvents="none">
          <View style={[styles.status, online ? styles.statusOn : styles.statusOff]} accessibilityLiveRegion="polite">
            <PulseDot on={online} />
            <Text style={[styles.statusText, online && styles.statusTextOn]}>
              {online ? (offerCount > 0 ? `New job offer${offerCount > 1 ? "s" : ""}` : tr("Online · Finding jobs")) : tr("Offline")}
            </Text>
          </View>
        </View>

        <View style={styles.sheet}>
          {!online ? (
            <View style={styles.goBox}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("Go online")}
                accessibilityState={{ busy: switching }}
                disabled={switching}
                onPress={onGoOnline}
                style={({ pressed }) => [styles.go, pressed && styles.goPressed, switching && styles.dim]}
              >
                <Text style={styles.goText}>{switching ? "…" : "GO"}</Text>
              </Pressable>
            </View>
          ) : null}

          <ScrollView style={{ maxHeight: height * 0.62 }} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
            {!online ? (
              <>
                <Text style={styles.sheetTitle} accessibilityRole="header">{tr("You’re offline")}</Text>
                <Text style={styles.sheetText}>{tr("Tap GO to start getting job offers near you.")}</Text>
              </>
            ) : offerCount > 0 ? (
              offers
            ) : (
              <>
                <Text style={styles.sheetTitle} accessibilityRole="header">{tr("You’re online")}</Text>
                <Text style={styles.sheetText}>{tr("Finding jobs near you… A new offer rings with an alert sound.")}</Text>
              </>
            )}

            {notices}

            {offerCount === 0 ? (
              <View style={styles.stats}>
                <Stat value={String(todayJobs)} label={tr("jobs today")} />
                <Stat value={rating !== null ? `★ ${rating.toFixed(1)}` : "—"} label={tr("your rating")} />
              </View>
            ) : null}

            {online && offerCount === 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ busy: switching }}
                disabled={switching}
                onPress={onGoOffline}
                style={({ pressed }) => [styles.offline, pressed && styles.offlinePressed, switching && styles.dim]}
              >
                <Text style={styles.offlineText}>{switching ? tr("Going offline…") : tr("Go offline")}</Text>
              </Pressable>
            ) : null}

            <View style={styles.links}>
              <LinkButton icon="clock" label={tr("Job history")} onPress={onHistory} />
              <LinkButton icon="wrench" label={tr("My services")} onPress={onServices} />
              <LinkButton icon="bell" label={tr("Job alert check")} onPress={onAlerts} />
              <LinkButton icon="rupee" label={tr("Payments")} onPress={onPayments} />
              {onInbox ? (
                <LinkButton icon="bell" onPress={onInbox} dot={inboxNew > 0}
                  label={inboxNew > 0 ? tr("Inbox, {n} new", { n: inboxNew }) : tr("Inbox")} />
              ) : null}
              <LinkButton icon="chart" label={tr("My earnings")} onPress={onEarnings} />
              {onSchedules ? (
                <LinkButton icon="calendar" onPress={onSchedules} dot={schedulesNew > 0}
                  label={schedulesNew > 0 ? tr("Scheduled jobs ({n} new)", { n: schedulesNew }) : tr("Scheduled jobs")} />
              ) : null}
              {onPlans ? <LinkButton icon="calendar" label={tr("My plans")} onPress={onPlans} /> : null}
              <LinkButton icon="user" label={tr("Profile")} onPress={onProfile} />
              <LinkButton icon="logout" label={tr("Log out")} onPress={onLogout} danger />
            </View>
            <Text style={styles.live}>{live ? tr("● Live updates on") : tr("○ Live updates connecting…")}</Text>
          </ScrollView>
        </View>
      </SafeAreaView>
    </View>
  );
}

/** Uses the tracked position; until the first upload, the phone's last known position (if permission was given). */
function useLastKnownPosition(tracked: Point | null): Point | null {
  const [lastKnown, setLastKnown] = useState<Point | null>(null);
  useEffect(() => {
    if (tracked) return;
    let cancelled = false;
    void (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!perm.granted) return;
        const p = await Location.getLastKnownPositionAsync();
        if (p && !cancelled) setLastKnown({ latitude: p.coords.latitude, longitude: p.coords.longitude });
      } catch {
        // No position: the drawn rings are shown instead of the map.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tracked]);
  return tracked ?? lastKnown;
}

function PulseDot({ on }: { on: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) return;
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }));
      loop.start();
    });
    return () => {
      cancelled = true;
      loop?.stop();
      pulse.setValue(0);
    };
  }, [on, pulse]);
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] });
  const color = on ? colors.success : colors.muted;
  return (
    <View style={styles.dotBox}>
      {on ? <Animated.View style={[styles.dotPulse, { backgroundColor: color, opacity, transform: [{ scale }] }]} /> : null}
      <View style={[styles.dot, { backgroundColor: color }]} />
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

/**
 * Icon-only menu button (2027-01-01): seven labels in one row did not line up (worse in Tamil), so the row shows icons
 * of the same size only. The name is still read out by TalkBack, and a long press shows it.
 */
function LinkButton({ icon, label, onPress, danger, dot }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; dot?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const showName = () => {
    if (Platform.OS === "android") ToastAndroid.show(label, ToastAndroid.SHORT);
    else void AccessibilityInfo.announceForAccessibility(label);
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={tr("Long press shows the name")}
      onPress={onPress} onLongPress={showName} hitSlop={4}
      style={({ pressed }) => [styles.link, danger && styles.linkDanger, pressed && styles.linkPressed]}>
      <Icon name={icon} size={22} color={danger ? colors.danger : colors.text} />
      {dot ? <View style={styles.linkDot} /> : null}
    </Pressable>
  );
}

/** Calm dark map for the dark theme (navy land, muted roads, no business pins). */
const DARK_MAP = [
  { elementType: "geometry", stylers: [{ color: "#10263d" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#a3b4c6" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0b1622" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#1d3a58" }] },
  { featureType: "road", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#2a4d73" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0b1622" }] }
];

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  noMap: { backgroundColor: c.surfaceAlt, alignItems: "center" },
  noMapArt: { marginTop: 120, width: 340, height: 300 },
  overlay: { flex: 1, justifyContent: "space-between" },
  meRing: { width: 34, height: 34, borderRadius: 999, backgroundColor: "rgba(255,138,61,0.25)", alignItems: "center", justifyContent: "center" },
  meDot: { width: 16, height: 16, borderRadius: 999, borderWidth: 3, borderColor: "#FFFFFF" },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingHorizontal: 16, paddingTop: 8 },
  namePill: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingLeft: 6,
    paddingRight: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4
  },
  avatar: { width: 34, height: 34, borderRadius: 999, backgroundColor: c.inverse, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.onInverse },
  nameText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 15, color: c.text },
  statusWrap: { position: "absolute", top: 72, left: 0, right: 0, alignItems: "center" },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 5
  },
  statusOn: { backgroundColor: "#102A43" },
  statusOff: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  statusText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  statusTextOn: { color: "#FFFFFF" },
  dotBox: { width: 12, height: 12, alignItems: "center", justifyContent: "center" },
  dot: { width: 10, height: 10, borderRadius: 999 },
  dotPulse: { position: "absolute", width: 10, height: 10, borderRadius: 999 },
  sheet: {
    marginTop: "auto",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: c.border,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12
  },
  sheetContent: { gap: 12, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12 },
  goBox: { alignItems: "center", marginTop: -56 },
  go: {
    width: 104,
    height: 104,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.accent,
    borderWidth: 6,
    borderColor: c.surface,
    shadowColor: "#FF8A3D",
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10
  },
  goPressed: { transform: [{ scale: 0.96 }] },
  goText: { fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: 1, color: c.onAccent },
  dim: { opacity: 0.6 },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.5, color: c.text, textAlign: "center" },
  sheetText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted, textAlign: "center" },
  stats: { flexDirection: "row", gap: 10 },
  stat: { flex: 1, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt, alignItems: "center" },
  statValue: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.5, color: c.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  offline: {
    height: 54,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border
  },
  offlinePressed: { backgroundColor: c.errorBg },
  offlineText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.danger },
  links: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  linkDot: { position: "absolute", top: 6, right: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: c.danger },
  link: {
    flex: 1,
    maxWidth: 52,
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  linkDanger: { backgroundColor: c.errorBg, borderColor: c.errorBg },
  linkPressed: { backgroundColor: c.chipBg },
  live: { fontFamily: fonts.regular, fontSize: 11, color: c.muted, textAlign: "center" }
}));
