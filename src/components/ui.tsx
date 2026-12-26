import { useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle
} from "react-native";

import { fonts, makeStyles, radius, spacing, useTheme } from "../theme";

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = "primary",
  style
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger" | "link";
  style?: ViewStyle;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const inactive = disabled || loading;
  const inkColor =
    variant === "primary" ? colors.onAccent : variant === "danger" ? colors.background : variant === "link" ? colors.link : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [
        styles.button,
        variant === "secondary" && styles.secondary,
        variant === "danger" && styles.danger,
        variant === "link" && styles.link,
        inactive && styles.inactive,
        pressed && !inactive && styles.pressed,
        style
      ]}
    >
      {loading ? (
        <ActivityIndicator color={inkColor} />
      ) : (
        <Text style={[styles.buttonText, { color: inkColor }, variant === "link" && styles.linkText]}>{title}</Text>
      )}
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, style, onFocus, onBlur, ...rest }: FieldProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[styles.input, focused && styles.inputFocused, !!error && styles.inputError, style]}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        {...rest}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const styles = useStyles();
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Banner({ text, tone = "info" }: { text: string; tone?: "info" | "error" | "success" | "warning" }) {
  const styles = useStyles();
  const toneStyle = { info: styles.bannerInfo, error: styles.bannerError, success: styles.bannerSuccess, warning: styles.bannerWarning }[tone];
  return (
    <View style={[styles.banner, toneStyle]} accessibilityRole={tone === "error" ? "alert" : undefined}>
      <Text style={styles.bannerText}>{text}</Text>
    </View>
  );
}

export function Title({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Loading({ text }: { text?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      {text ? <Text style={[styles.subtitle, { marginTop: spacing.md }]}>{text}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  button: {
    backgroundColor: c.accent,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 54
  },
  secondary: { backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.border },
  danger: { backgroundColor: c.danger },
  link: { backgroundColor: "transparent", minHeight: 44, paddingVertical: spacing.sm },
  inactive: { opacity: 0.5 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  buttonText: { fontFamily: fonts.extrabold, fontSize: 16 },
  linkText: { fontFamily: fonts.bold, fontSize: 15 },
  field: { marginBottom: spacing.md },
  label: { fontFamily: fonts.bold, fontSize: 13, color: c.text, marginBottom: 6 },
  input: {
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontFamily: fonts.medium,
    fontSize: 16,
    color: c.text
  },
  inputFocused: { borderColor: c.accent },
  inputError: { borderColor: c.danger },
  error: { fontFamily: fonts.semibold, color: c.danger, marginTop: 6, fontSize: 13 },
  hint: { fontFamily: fonts.regular, color: c.muted, marginTop: 6, fontSize: 13 },
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: c.border
  },
  banner: { borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  bannerInfo: { backgroundColor: c.infoBg },
  bannerError: { backgroundColor: c.errorBg },
  bannerSuccess: { backgroundColor: c.successBg },
  bannerWarning: { backgroundColor: c.warningBg },
  bannerText: { fontFamily: fonts.medium, color: c.text, fontSize: 14, lineHeight: 20 },
  title: { fontFamily: fonts.extrabold, fontSize: 26, letterSpacing: -0.6, color: c.text, marginBottom: spacing.sm },
  subtitle: { fontFamily: fonts.regular, fontSize: 15, color: c.muted, lineHeight: 22, marginBottom: spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg, backgroundColor: c.background }
}));
