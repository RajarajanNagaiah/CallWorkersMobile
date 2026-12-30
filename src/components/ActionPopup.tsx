import { useIsFocused } from "@react-navigation/native";
import { createContext, useContext, type ReactNode } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { tr } from "../i18n";
import { fonts, makeStyles, useTheme } from "../theme";

/**
 * MaasilV popups: anything that needs an answer (new job, a price, a price change, a bill, payment + rating) comes
 * to the front as a floating card over the screen the person is on. One at a time; "Later" turns it into a strip.
 *
 * The colour and badge say what it is: green = job / done, orange = price, red = needs an answer soon,
 * blue = message.
 */
export type PopupKind = "job" | "price" | "urgent" | "message" | "done" | "location" | "menu";

export const POPUP_KINDS: Record<PopupKind, { color: string; icon: string }> = {
  job: { color: "#2E9E5B", icon: "🔔" },
  price: { color: "#FF8A3D", icon: "₹" },
  urgent: { color: "#C62828", icon: "⚠" },
  message: { color: "#2F80ED", icon: "💬" },
  done: { color: "#2E9E5B", icon: "✓" },
  location: { color: "#2F80ED", icon: "📍" },
  menu: { color: "#102A43", icon: "⋯" }
};

const InPopup = createContext(false);
/** true inside a popup: cards drop their own border and background (the popup is the card). */
export const useInPopup = () => useContext(InPopup);

interface Props {
  kind: PopupKind;
  /** e.g. "1 / 3" – more popups waiting. */
  queue?: string | null;
  /** "Later": close it; the screen shows a strip to open it again. */
  onLater?: () => void;
  laterLabel?: string;
  /** × in the corner (for popups that need no answer). */
  onClose?: () => void;
  /** Back button on Android. Defaults to onLater, then onClose. */
  onBack?: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}

export function ActionPopup({ kind, queue, onLater, laterLabel, onClose, onBack, accessibilityLabel, children }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const k = POPUP_KINDS[kind];
  const back = onBack ?? onLater ?? onClose;
  // Hide while another screen is on top (e.g. "Choose on the map" opened from inside a popup); it comes back after.
  const focused = useIsFocused();
  return (
    <Modal visible={focused} transparent animationType="fade" statusBarTranslucent onRequestClose={() => back?.()}>
      <View style={[styles.scrim, { paddingBottom: insets.bottom + 10, paddingTop: insets.top + 40 }]}>
        <View style={[styles.card, { borderTopColor: k.color }]} accessibilityViewIsModal accessibilityLabel={accessibilityLabel}>
          <View style={[styles.badge, { backgroundColor: k.color }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.badgeText}>{k.icon}</Text>
          </View>
          {onClose ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={onClose} hitSlop={8} style={styles.close}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          ) : null}
          {queue ? <Text style={styles.queue}>{queue}</Text> : null}
          <InPopup.Provider value={true}>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bounces={false}>
              {children}
            </ScrollView>
          </InPopup.Provider>
          {onLater ? (
            <Pressable accessibilityRole="button" onPress={onLater} hitSlop={6} style={styles.later}>
              <Text style={styles.laterText}>⌄ {laterLabel ?? tr("Later")}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/** A popup put off with "Later": a strip at the top of the screen. Tap to open the popup again. */
export function PendingStrip({ kind, title, sub, onOpen, openLabel }: { kind: PopupKind; title: string; sub?: string | null; onOpen: () => void; openLabel?: string }) {
  const styles = useStyles();
  const k = POPUP_KINDS[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${openLabel ?? tr("Open")}`} onPress={onOpen}
      style={({ pressed }) => [styles.strip, { borderLeftColor: k.color }, pressed && styles.pressed]}>
      <View style={[styles.stripIcon, { backgroundColor: k.color }]}><Text style={styles.stripIconText}>{k.icon}</Text></View>
      <View style={styles.flex}>
        <Text style={styles.stripTitle} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={styles.stripSub} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <View style={styles.stripBtn}><Text style={styles.stripBtnText}>{openLabel ?? tr("Open")}</Text></View>
    </Pressable>
  );
}

/** Big popup buttons: go (green), main (orange), plain, danger. */
export function PopupButton({ title, tone = "plain", onPress, loading, disabled, flex, height = 58 }: {
  title: string; tone?: "go" | "main" | "plain" | "danger"; onPress: () => void; loading?: boolean; disabled?: boolean; flex?: number; height?: number;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const bg = tone === "go" ? "#2E9E5B" : tone === "main" ? colors.accent : colors.surfaceAlt;
  const ink = tone === "go" ? "#FFFFFF" : tone === "main" ? colors.onAccent : tone === "danger" ? colors.danger : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled, busy: !!loading }} disabled={disabled || loading} onPress={onPress}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, height, flex }, tone === "go" && styles.goShadow, (disabled && !loading) && styles.off, pressed && styles.pressed]}>
      {loading ? <ActivityIndicator color={ink} /> : <Text style={[styles.btnText, { color: ink, fontSize: height >= 58 ? 17 : 14.5 }]} numberOfLines={1}>{title}</Text>}
    </Pressable>
  );
}

const useStyles = makeStyles((c, dark) => ({
  scrim: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 10, backgroundColor: dark ? "rgba(0,0,0,0.6)" : "rgba(16,42,67,0.42)" },
  card: {
    maxHeight: "100%", paddingTop: 34, paddingHorizontal: 16, paddingBottom: 12, borderRadius: 30, borderTopWidth: 5,
    backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 20, shadowOffset: { width: 0, height: -6 }, elevation: 16
  },
  badge: {
    position: "absolute", top: -30, alignSelf: "center", width: 58, height: 58, borderRadius: 29, alignItems: "center", justifyContent: "center",
    borderWidth: 4, borderColor: c.surface, zIndex: 2, elevation: 18
  },
  badgeText: { fontSize: 24, color: "#FFFFFF", fontFamily: fonts.extrabold },
  close: { position: "absolute", top: 10, left: 12, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, zIndex: 3 },
  closeText: { fontSize: 22, lineHeight: 24, fontFamily: fonts.extrabold, color: c.text },
  queue: {
    position: "absolute", top: 12, right: 14, zIndex: 3, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, overflow: "hidden",
    fontFamily: fonts.extrabold, fontSize: 11.5, color: c.link, backgroundColor: c.surfaceAlt
  },
  scroll: { flexGrow: 0 },
  content: { gap: 12, paddingTop: 4, paddingBottom: 4 },
  later: { alignSelf: "center", minHeight: 40, paddingHorizontal: 14, justifyContent: "center" },
  laterText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.muted },
  flex: { flex: 1, minWidth: 0 },
  strip: {
    flexDirection: "row", alignItems: "center", gap: 10, padding: 10, paddingLeft: 12, borderRadius: 18, borderLeftWidth: 5, marginBottom: 12,
    backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4
  },
  stripIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  stripIconText: { fontSize: 17, color: "#FFFFFF", fontFamily: fonts.extrabold },
  stripTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  stripSub: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted },
  stripBtn: { minHeight: 38, paddingHorizontal: 12, borderRadius: 12, justifyContent: "center", backgroundColor: c.inverse },
  stripBtnText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.onInverse },
  btn: { borderRadius: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  btnText: { fontFamily: fonts.extrabold },
  goShadow: { shadowColor: "#2E9E5B", shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
  off: { opacity: 0.45 },
  pressed: { opacity: 0.8 }
}));
