import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { WorkerInvitation } from "../../api/types";
import { JobDetailsViewer } from "../../components/JobDetails";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";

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
  const styles = useStyles();
  const { colors } = useTheme();
  const seconds = useCountdown(fetchedAt + invitation.secondsLeft * 1000);
  const expired = seconds <= 0;

  return (
    <View style={styles.card} accessibilityLabel={`New job offer: ${invitation.categoryName}`}>
      <View style={styles.head}>
        <View style={styles.bell}>
          <Icon name="bell" size={18} color={colors.onAccent} strokeWidth={2.2} />
        </View>
        <Text style={styles.headText} accessibilityRole="header">New job offer</Text>
        <CountdownRing seconds={seconds} expired={expired} />
      </View>
      <View style={styles.service}>
        <IconTile name={serviceIcon(invitation.categoryName)} size={52} iconSize={26} />
        <View style={styles.flex}>
          <Text style={styles.category}>{invitation.categoryName}</Text>
          <Text style={styles.distance}>
            About <Text style={styles.strong}>{invitation.distanceKm.toFixed(1)} km</Text> away (straight line)
          </Text>
        </View>
      </View>
      {invitation.notes ? <Text style={styles.notes}>“{invitation.notes}”</Text> : null}
      <JobDetailsViewer details={invitation.jobDetails} compact />
      <View style={styles.hintRow}>
        <Icon name="lock" size={16} color={colors.muted} />
        <Text style={styles.hint}>Customer details and the exact place are shown after you accept.</Text>
      </View>
      {error ? <Banner tone="error" text={error} /> : null}
      <View style={styles.actions}>
        <Button
          title="Decline"
          variant="secondary"
          onPress={onDecline}
          loading={busy === "decline"}
          disabled={disabled || expired}
          style={styles.decline}
        />
        <Button
          title={expired ? "Offer closed" : "Accept job"}
          onPress={onAccept}
          loading={busy === "accept"}
          disabled={disabled || expired}
          style={styles.accept}
        />
      </View>
      <Text style={styles.foot}>The first worker to accept gets the job.</Text>
    </View>
  );
}

/** Seconds left as a shrinking orange ring (20 s per search step). */
function CountdownRing({ seconds, expired }: { seconds: number; expired: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const r = 26;
  const circumference = 2 * Math.PI * r;
  const part = Math.max(0, Math.min(1, seconds / 20));
  const low = seconds <= 5;
  return (
    <View style={styles.ring} accessible accessibilityRole="timer" accessibilityLabel={expired ? "Offer closed" : `${seconds} seconds left to accept`}>
      <Svg width={64} height={64} style={styles.absolute} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Circle cx={32} cy={32} r={r} fill={colors.surfaceAlt} stroke={colors.border} strokeWidth={6} />
        <Circle cx={32} cy={32} r={r} fill="none" stroke={low ? colors.danger : colors.accent} strokeWidth={6} strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - part)} transform="rotate(-90 32 32)" />
      </Svg>
      <Text style={[styles.seconds, low && styles.secondsLow]}>{expired ? "–" : `${seconds}s`}</Text>
    </View>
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

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  absolute: { position: "absolute" },
  card: { gap: 14, padding: 18, borderRadius: 24, backgroundColor: c.surface, borderWidth: 2, borderColor: c.accent },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  bell: { width: 36, height: 36, borderRadius: 12, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" },
  headText: { flex: 1, fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  ring: { width: 64, height: 64, alignItems: "center", justifyContent: "center" },
  seconds: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  secondsLow: { color: c.danger },
  service: { flexDirection: "row", alignItems: "center", gap: 14 },
  category: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.4, color: c.text },
  distance: { fontFamily: fonts.regular, fontSize: 14, color: c.muted, marginTop: 2 },
  strong: { fontFamily: fonts.bold, color: c.text },
  notes: {
    fontFamily: fonts.medium,
    fontSize: 15,
    lineHeight: 21,
    color: c.text,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
    overflow: "hidden"
  },
  hintRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  hint: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  actions: { flexDirection: "row", gap: 10 },
  decline: { flex: 1 },
  accept: { flex: 2 },
  foot: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
