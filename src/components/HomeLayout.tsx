import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { fonts, makeStyles, useTheme } from "../theme";
import { Icon, ThemeToggle } from "./brand";
import { tr } from "../i18n";

/**
 * Home screens of the three apps (customer / worker / admin – "Nearby Pulse" design): no navigation header,
 * an own top bar with the person's initial, a greeting and the Light / Dark toggle, then the content.
 */
export function HomeLayout({
  title,
  subtitle,
  initial,
  avatarIcon,
  children,
  footer,
  refreshing,
  onRefresh,
  tabs,
  headerRight
}: {
  title: string;
  subtitle?: string | null;
  /** Letter in the round avatar (first letter of the name). */
  initial?: string;
  /** Replaces the letter (e.g. the admin shield). */
  avatarIcon?: ReactNode;
  children: ReactNode;
  /** Pinned under the content (log out link). */
  footer?: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Bottom tab bar (admin), pinned under the scrolling content. */
  tabs?: ReactNode;
  /** Small button(s) next to the day / night toggle (🔔 inbox, 2027-01-01). */
  headerRight?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]}
              progressBackgroundColor={colors.surface} />
          ) : undefined
        }
      >
        <View style={styles.topBar}>
          <View style={styles.who}>
            <View style={[styles.avatar, avatarIcon ? styles.avatarIcon : null]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {avatarIcon ?? <Text style={styles.avatarText}>{(initial || "M").slice(0, 1).toUpperCase()}</Text>}
            </View>
            <View style={styles.whoText}>
              <Text style={styles.title} numberOfLines={1} accessibilityRole="header">{title}</Text>
              {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
            </View>
          </View>
          {headerRight}
          <ThemeToggle />
        </View>
        <View style={styles.body}>{children}</View>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </ScrollView>
      {tabs}
    </SafeAreaView>
  );
}

/** Full-width, clearly visible "Log out" button for the bottom of a home screen. */
export function LogoutButton({ onPress, busy }: { onPress: () => void; busy?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("Log out")}
      accessibilityState={{ busy: !!busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [styles.logout, pressed && styles.logoutPressed]}
    >
      {busy ? <ActivityIndicator color={colors.danger} /> : <Icon name="logout" size={20} color={colors.danger} strokeWidth={2.2} />}
      <Text style={styles.logoutText}>{tr("Log out")}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 24 },
  topBar: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18 },
  who: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 999, backgroundColor: c.chipBg, alignItems: "center", justifyContent: "center" },
  avatarIcon: { borderRadius: 14, backgroundColor: c.inverse },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 17, color: c.chipInk },
  whoText: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.extrabold, fontSize: 19, letterSpacing: -0.3, color: c.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  body: { gap: 16 },
  footer: { marginTop: "auto", paddingTop: 24, alignItems: "stretch", gap: 4 },
  logout: {
    height: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border
  },
  logoutPressed: { backgroundColor: c.errorBg },
  logoutText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.danger }
}));
