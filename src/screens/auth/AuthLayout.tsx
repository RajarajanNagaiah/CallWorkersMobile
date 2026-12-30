import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandLogo, CornerRings, Icon, ThemeToggle } from "../../components/brand";
import { makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

/**
 * Login steps (approved "Nearby Pulse" mockups): own top bar – logo or back button on the left,
 * Light / Dark toggle on the right – then the content, with the main button pinned to the bottom.
 */
export function AuthLayout({
  children,
  footer,
  onBack,
  rings = false
}: {
  children: ReactNode;
  /** Pinned under the content (main button, terms line). */
  footer?: ReactNode;
  /** Shows a back button instead of the logo. */
  onBack?: () => void;
  /** Faint tier rings in the corner (Mobile / OTP steps). */
  rings?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom", "left", "right"]}>
      {rings ? <CornerRings /> : null}
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.topBar}>
            {onBack ? (
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={onBack} style={styles.back} hitSlop={6}>
                <Icon name="arrowLeft" size={20} color={colors.text} strokeWidth={2.2} />
              </Pressable>
            ) : (
              <BrandLogo />
            )}
            <ThemeToggle />
          </View>
          <View style={styles.body}>{children}</View>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.background, overflow: "hidden" },
  flex: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  topBar: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 },
  back: {
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  body: { gap: 18 },
  footer: { marginTop: "auto", paddingTop: 24, gap: 14 }
}));
