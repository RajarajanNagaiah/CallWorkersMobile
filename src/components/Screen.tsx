import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { makeStyles, spacing, useTheme } from "../theme";

/** Safe-area + keyboard-aware scroll container used by every screen. */
export function Screen({
  children,
  refreshing,
  onRefresh,
  footer
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Stays fixed under the scrolling part (e.g. the main button). */
  footer?: ReactNode;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <SafeAreaView style={styles.safe} edges={["bottom", "left", "right"]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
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
          {children}
        </ScrollView>
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((c) => ({
  safe: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1 },
  content: { padding: spacing.lg, flexGrow: 1 },
  footer: { paddingHorizontal: spacing.lg, paddingTop: 10, paddingBottom: 12, gap: 8, backgroundColor: c.background, borderTopWidth: 1, borderTopColor: c.border }
}));
