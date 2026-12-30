import { useMutation, useQuery } from "@tanstack/react-query";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  Vibration,
  View
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ApiError } from "../api/client";
import { getSos, raiseSos, type SosPosition } from "../api/safety";
import type { SosStatus } from "../api/types";
import { fonts, makeStyles, useTheme } from "../theme";
import { Icon, ThemeToggle } from "./brand";
import { tr } from "../i18n";

const SOS_RED = "#D62828";
const HOLD_MS = 2000;
/** Mirrors the server: SOS works during the job and for 2 hours after it closes. */
export const SOS_AFTER_CLOSE_MS = 2 * 60 * 60 * 1000;

export interface SosContext {
  bookingId: number;
  categoryName: string;
  /** The other person's name, used only in the text the user chooses to share. */
  otherName?: string | null;
  role: "CUSTOMER" | "WORKER";
}

/**
 * Red SOS button. Hold for 2 seconds (a short tap only shows how), then the SOS screen opens and the alert is sent.
 * Screen-reader users can activate it directly (they cannot see the hold ring).
 */
export function SosButton({ context, variant = "round" }: { context: SosContext; variant?: "round" | "pill" }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  const start = () => {
    setHint(false);
    anim.current = Animated.timing(progress, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false });
    anim.current.start();
  };
  const stop = () => {
    anim.current?.stop();
    progress.setValue(0);
  };
  const activate = () => {
    stop();
    Vibration.vibrate(200);
    setOpen(true);
  };

  const fill = progress.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });

  return (
    <>
      <View style={variant === "pill" ? styles.pillWrap : styles.roundWrap}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("SOS emergency")}
          accessibilityHint="Press and hold for 2 seconds. Opens emergency options and alerts MaasilV."
          accessibilityActions={[{ name: "activate" }]}
          onAccessibilityAction={(e) => e.nativeEvent.actionName === "activate" && activate()}
          onPressIn={start}
          onPressOut={stop}
          onPress={() => setHint(true)}
          delayLongPress={HOLD_MS}
          onLongPress={activate}
          hitSlop={8}
          style={({ pressed }) => [variant === "pill" ? styles.pill : styles.round, pressed && styles.pressed]}
        >
          <Animated.View pointerEvents="none" style={[styles.fill, { width: fill }]} />
          {variant === "pill" ? <Icon name="shield" size={18} color="#FFFFFF" /> : null}
          <Text style={variant === "pill" ? styles.pillText : styles.roundText}>SOS</Text>
        </Pressable>
        {hint ? <Text style={styles.hint} accessibilityLiveRegion="polite">{tr("Hold for 2 seconds")}</Text> : null}
      </View>
      {open ? <SosScreen context={context} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** Full-screen emergency view: Call 112 first, then the alert status and sharing. */
function SosScreen({ context, onClose }: { context: SosContext; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [position, setPosition] = useState<SosPosition | null>(null);

  const send = useMutation<SosStatus, Error>({
    mutationFn: async () => {
      const p = await currentPosition();
      setPosition(p);
      return raiseSos(context.bookingId, p);
    }
  });

  // Send once when the screen opens (the hold was the confirmation).
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    send.mutate();
    void AccessibilityInfo.announceForAccessibility("Emergency. Call 112 if you are in danger.");
  }, [send]);

  // After sending: watch for "seen by MaasilV".
  const status = useQuery<SosStatus, ApiError>({
    queryKey: ["sos", context.bookingId],
    queryFn: () => getSos(context.bookingId),
    enabled: send.isSuccess,
    refetchInterval: 15_000
  });
  const s = status.data ?? send.data;

  const call112 = () => void Linking.openURL("tel:112");
  const share = () => {
    const map = position ? `https://maps.google.com/?q=${position.latitude.toFixed(6)},${position.longitude.toFixed(6)}` : null;
    const who = context.role === "CUSTOMER" ? "worker" : "customer";
    void Share.share({
      message:
        `I need help. I pressed SOS in the MaasilV app.\n` +
        `Booking #${context.bookingId} · ${context.categoryName}` +
        `${context.otherName ? `\nThe ${who}: ${context.otherName}` : ""}` +
        `${map ? `\nMy location: ${map}` : ""}`
    });
  };
  const time = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen" statusBarTranslucent>
      <SafeAreaView style={styles.screen} edges={["top", "bottom", "left", "right"]}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.topBar}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={onClose} hitSlop={8} style={styles.close}>
              <Icon name="close" size={20} color={colors.text} />
            </Pressable>
            <ThemeToggle />
          </View>

          <View style={styles.head}>
            <View style={styles.badge}><Text style={styles.badgeText}>SOS</Text></View>
            <Text style={styles.title} accessibilityRole="header">{tr("Emergency")}</Text>
            <Text style={styles.sub}>{tr("If you are in danger, call 112 now.")}</Text>
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel={tr("Call 112")} onPress={call112}
            style={({ pressed }) => [styles.call, pressed && styles.pressed]}>
            <Icon name="phone" size={24} color="#FFFFFF" strokeWidth={2.2} />
            <Text style={styles.callText}>{tr("Call 112")}</Text>
          </Pressable>

          <View style={[styles.status, { backgroundColor: send.isError ? colors.errorBg : send.isSuccess ? colors.successBg : colors.surfaceAlt }]}
            accessibilityLiveRegion="polite">
            <Icon name={send.isError ? "alert" : send.isSuccess ? "check" : "clock"} size={22}
              color={send.isError ? colors.danger : send.isSuccess ? colors.success : colors.muted} strokeWidth={2.4} />
            <View style={styles.statusBody}>
              {send.isPending ? (
                <Text style={styles.statusTitle}>{tr("Sending alert to MaasilV…")}</Text>
              ) : send.isError ? (
                <>
                  <Text style={styles.statusTitle}>{tr("Alert not sent")}</Text>
                  <Text style={styles.statusText}>{send.error.message} {tr("Call 112 if you are in danger.")}</Text>
                </>
              ) : s ? (
                <>
                  <Text style={styles.statusTitle}>
                    {s.status === "ACKNOWLEDGED" ? `Seen by MaasilV · ${time(s.acknowledgedAt)}` : `Alert sent to MaasilV · ${time(s.createdAt)}`}
                  </Text>
                  <Text style={styles.statusText}>
                    {tr("Booking #")}{context.bookingId}{tr(", both your names")}{position ? tr(" and your location at this moment") : ""} {tr("were shared with the MaasilV team.")}</Text>
                </>
              ) : null}
            </View>
          </View>
          {send.isError ? (
            <Pressable accessibilityRole="button" onPress={() => send.mutate()} style={({ pressed }) => [styles.outline, pressed && styles.pressed]}>
              <Text style={styles.outlineText}>{tr("Try sending the alert again")}</Text>
            </Pressable>
          ) : null}

          <Text style={styles.warn}>{tr("MaasilV may not see this at once. Do not wait for us – call 112 if you are in danger.")}</Text>

          <Pressable accessibilityRole="button" onPress={share} style={({ pressed }) => [styles.outline, pressed && styles.pressed]}>
            <Icon name="arrowRight" size={20} color={colors.text} />
            <Text style={styles.outlineText}>{tr("Share with family or a friend")}</Text>
          </Pressable>
          <Text style={styles.small}>{tr("Shares the booking details")}{position ? tr(" and a map link") : ""} {tr("through WhatsApp, SMS or another app you choose.")}</Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** One position for the alert: a fresh fix (max 8 s), else the last known one, else none. Never asks twice, never tracks. */
async function currentPosition(): Promise<SosPosition | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const fresh = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), 8000))
    ]);
    const p = fresh ?? (await Location.getLastKnownPositionAsync());
    if (!p) return null;
    return {
      latitude: p.coords.latitude,
      longitude: p.coords.longitude,
      accuracyMeters: p.coords.accuracy ?? null,
      capturedAt: new Date(p.timestamp).toISOString()
    };
  } catch {
    return null;   // the alert is still sent without a position
  }
}

const useStyles = makeStyles((c) => ({
  roundWrap: { alignItems: "center" },
  pillWrap: { alignItems: "flex-end" },
  round: {
    width: 60,
    height: 60,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: SOS_RED,
    borderWidth: 3,
    borderColor: c.surface,
    shadowColor: SOS_RED,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8
  },
  roundText: { fontFamily: fonts.extrabold, fontSize: 16, letterSpacing: 0.5, color: "#FFFFFF" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: SOS_RED,
    shadowColor: SOS_RED,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6
  },
  pillText: { fontFamily: fonts.extrabold, fontSize: 14, color: "#FFFFFF" },
  fill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.28)" },
  pressed: { opacity: 0.9 },
  hint: { marginTop: 4, fontFamily: fonts.bold, fontSize: 11, color: c.danger },
  screen: { flex: 1, backgroundColor: c.background },
  content: { gap: 16, padding: 20, paddingBottom: 32 },
  topBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  close: { width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  head: { alignItems: "center", gap: 6 },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SOS_RED,
    borderWidth: 10,
    borderColor: "rgba(214,40,40,0.18)"
  },
  badgeText: { fontFamily: fonts.extrabold, fontSize: 18, color: "#FFFFFF" },
  title: { marginTop: 8, fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.5, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 14, color: c.muted, textAlign: "center" },
  call: { height: 64, borderRadius: 20, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: SOS_RED },
  callText: { fontFamily: fonts.extrabold, fontSize: 20, color: "#FFFFFF" },
  status: { flexDirection: "row", gap: 12, alignItems: "flex-start", padding: 14, borderRadius: 18 },
  statusBody: { flex: 1, gap: 2 },
  statusTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  statusText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.text },
  warn: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  outline: {
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: c.border
  },
  outlineText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
