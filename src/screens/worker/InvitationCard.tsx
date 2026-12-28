import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { QuoteType, SendQuoteRequest, WorkerInvitation } from "../../api/types";
import { JobDetailsViewer } from "../../components/JobDetails";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";

interface Props {
  invitation: WorkerInvitation;
  /** When the list was fetched (ms): secondsLeft counts from here, not from the phone clock. */
  fetchedAt: number;
  busy: "accept" | "decline" | "quote" | null;
  disabled: boolean;
  error: string | null;
  onAccept: () => void;
  onDecline: () => void;
  /** Price modes A / B: send a price instead of accepting. */
  onQuote: (request: SendQuoteRequest) => void;
}

/** One job offer. Shows only what the worker may see before accepting: service, note, distance. */
export function InvitationCard({ invitation, fetchedAt, busy, disabled, error, onAccept, onDecline, onQuote }: Props) {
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
      {invitation.priceMode ? (
        <PriceForm invitation={invitation} expired={expired} busy={busy} disabled={disabled} onDecline={onDecline} onSend={onQuote} />
      ) : (
      <>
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
      </>
      )}
    </View>
  );
}

/**
 * Price modes: the worker's price for this job – filled from "My prices" (fixed price, or the lower end of a range),
 * changeable here. "See first" sends only the visit charge (when visit charges are on).
 */
function PriceForm({ invitation, expired, busy, disabled, onDecline, onSend }: {
  invitation: WorkerInvitation;
  expired: boolean;
  busy: Props["busy"];
  disabled: boolean;
  onDecline: () => void;
  onSend: (request: SendQuoteRequest) => void;
}) {
  const styles = useStyles();
  const s = invitation.suggestedPrice;
  const visitOn = !!invitation.visitChargeEnabled;
  const [type, setType] = useState<QuoteType>(s?.priceType === "INSPECT" && visitOn ? "INSPECT" : "PRICE");
  const [amount, setAmount] = useState(s?.minAmount != null ? String(s.minAmount) : "");
  const [visit, setVisit] = useState(visitOn && s?.visitCharge != null ? String(s.visitCharge) : "");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const range = s?.priceType === "RANGE" && s.minAmount != null && s.maxAmount != null
    ? `Your usual price: ₹${s.minAmount}–₹${s.maxAmount}` : null;

  const send = () => {
    const a = amount.trim() === "" ? null : Number(amount.replace(/[,₹\s]/g, ""));
    const v = !visitOn || visit.trim() === "" ? null : Number(visit.replace(/[,₹\s]/g, ""));
    if (type === "PRICE" && (a === null || Number.isNaN(a) || a < 1 || a > 100_000)) return setProblem("Enter your price (₹1 – ₹1,00,000).");
    if (v !== null && (Number.isNaN(v) || v < 0 || v > 10_000)) return setProblem("Visit charge must be between ₹0 and ₹10,000.");
    if (type === "INSPECT" && v === null) return setProblem("“See first” needs a visit charge.");
    setProblem(null);
    onSend({ quoteType: type, amount: type === "PRICE" ? a : null, visitCharge: v, note: note.trim() || null });
  };

  const off = disabled || expired;
  return (
    <View style={styles.priceBox}>
      <Text style={styles.priceTitle}>Your price for this job</Text>
      {visitOn ? (
        <View style={styles.typeRow} accessibilityRole="tablist">
          {(["PRICE", "INSPECT"] as const).map((t) => (
            <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: type === t }} onPress={() => setType(t)}
              style={[styles.typeChip, type === t && styles.typeChipOn]}>
              <Text style={[styles.typeText, type === t && styles.typeTextOn]}>{t === "PRICE" ? "Price" : "See first"}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.priceRow}>
        {type === "PRICE" ? (
          <View style={styles.flex}>
            <TextField label="Price (₹)" value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={6} hint={range ?? undefined} />
          </View>
        ) : null}
        {visitOn ? (
          <View style={styles.flex}>
            <TextField label={type === "INSPECT" ? "Visit charge (₹)" : "Visit (₹, optional)"} value={visit} onChangeText={setVisit}
              keyboardType="number-pad" maxLength={5} />
          </View>
        ) : null}
      </View>
      <TextField label="Note (optional)" placeholder="e.g. Parts extra" value={note} onChangeText={setNote} maxLength={300} />
      {problem ? <Banner tone="error" text={problem} /> : null}
      <View style={styles.actions}>
        <Button title="Decline" variant="secondary" onPress={onDecline} loading={busy === "decline"} disabled={off} style={styles.decline} />
        <Button title={expired ? "Offer closed" : "Send price"} onPress={send} loading={busy === "quote"} disabled={off} style={styles.accept} />
      </View>
      <Text style={styles.foot}>
        {invitation.priceMode === 2 ? "The customer compares prices and chooses one." : "The customer sees your price and decides."}
        {invitation.customerDecisionSeconds ? ` You wait at most ${invitation.customerDecisionSeconds} s.` : ""}
      </Text>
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
  foot: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" },
  priceBox: { gap: 10 },
  priceTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  priceRow: { flexDirection: "row", gap: 10 },
  typeRow: { flexDirection: "row", gap: 8 },
  typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  typeChipOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  typeText: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  typeTextOn: { color: c.onInverse }
}));
