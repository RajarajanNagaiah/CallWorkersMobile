import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { WorkerInvitation } from "../../api/types";
import { Banner, Button, Card } from "../../components/ui";
import { colors, radius, spacing } from "../../theme";

interface Props {
  invitation: WorkerInvitation;
  /** When the list was fetched (ms): secondsLeft counts from here, not from the phone clock. */
  fetchedAt: number;
  busy: "accept" | "decline" | null;
  disabled: boolean;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
}

/** One job offer. Shows only what the worker may see before accepting: service, note, distance. */
export function InvitationCard({ invitation, fetchedAt, busy, disabled, error, onAccept, onDecline }: Props) {
  const seconds = useCountdown(fetchedAt + invitation.secondsLeft * 1000);
  const expired = seconds <= 0;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.category}>{invitation.categoryName}</Text>
        <Text style={[styles.seconds, seconds <= 5 && styles.secondsLow]}>{expired ? "closed" : `${seconds}s`}</Text>
      </View>
      <Text style={styles.distance}>About {invitation.distanceKm.toFixed(1)} km away (straight line)</Text>
      {invitation.notes ? <Text style={styles.notes}>“{invitation.notes}”</Text> : null}
      <Text style={styles.hint}>Customer details and the exact place are shown after you accept.</Text>
      {error ? <Banner tone="error" text={error} /> : null}
      <View style={styles.actions}>
        <Button
          title="Decline"
          variant="secondary"
          onPress={onDecline}
          loading={busy === "decline"}
          disabled={disabled || expired}
          style={styles.action}
        />
        <Button
          title="Accept"
          onPress={onAccept}
          loading={busy === "accept"}
          disabled={disabled || expired}
          style={styles.action}
        />
      </View>
    </Card>
  );
}

function useCountdown(deadline: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const styles = StyleSheet.create({
  card: { borderColor: colors.accent, borderWidth: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  category: { fontSize: 20, fontWeight: "700", color: colors.text, flex: 1 },
  seconds: { fontSize: 22, fontWeight: "700", color: colors.primary, marginLeft: spacing.sm },
  secondsLow: { color: colors.danger },
  distance: { fontSize: 15, color: colors.text, marginTop: spacing.xs },
  notes: {
    fontSize: 15,
    color: colors.text,
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radius.sm
  },
  hint: { fontSize: 12, color: colors.muted, marginTop: spacing.sm, marginBottom: spacing.sm },
  actions: { flexDirection: "row", gap: spacing.sm },
  action: { flex: 1 }
});
