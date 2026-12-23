import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Banner, Button, Subtitle, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { isProductionBuild } from "../../config/env";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { colors, radius, spacing } from "../../theme";

type Props = NativeStackScreenProps<AuthStackParamList, "RoleSelect">;

export function RoleSelectScreen({ navigation }: Props) {
  const signOutReason = useAuthStore((s) => s.signOutReason);
  const clearSignOutReason = useAuthStore((s) => s.clearSignOutReason);

  // Show the reason once, then forget it.
  useEffect(() => () => clearSignOutReason(), [clearSignOutReason]);

  return (
    <Screen>
      <Title>Welcome to MaasilV</Title>
      <Subtitle>Find. Connect. Get work done. How do you want to use the app?</Subtitle>
      {signOutReason ? <Banner text={signOutReason} tone="warning" /> : null}

      <RoleCard
        title="I need a worker"
        text="Pick a service; we find the nearest available worker for you."
        onPress={() => navigation.navigate("Mobile", { role: "CUSTOMER" })}
      />
      <RoleCard
        title="I am a worker"
        text="Receive nearby jobs instantly. Monthly subscription."
        onPress={() => navigation.navigate("Mobile", { role: "WORKER" })}
      />

      <View style={styles.spacer} />
      <Button title="Admin login" variant="link" onPress={() => navigation.navigate("Mobile", { role: "ADMIN" })} />
      {!isProductionBuild ? (
        <Button title="Server settings (development)" variant="link" onPress={() => navigation.navigate("ServerSettings")} />
      ) : null}
    </Screen>
  );
}

function RoleCard({ title, text, onPress }: { title: string; text: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md
  },
  pressed: { borderColor: colors.primary, backgroundColor: colors.infoBg },
  cardTitle: { fontSize: 19, fontWeight: "700", color: colors.primaryDark, marginBottom: spacing.xs },
  cardText: { fontSize: 15, color: colors.muted, lineHeight: 21 },
  spacer: { flex: 1 }
});
