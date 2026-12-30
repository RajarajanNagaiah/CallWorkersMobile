import { PopupButton, useInPopup } from "../../components/ActionPopup";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { QuoteType, SendQuoteRequest, WorkerInvitation } from "../../api/types";
import { JobDetailsViewer } from "../../components/JobDetails";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { money } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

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
  const inPopup = useInPopup();
  const { colors } = useTheme();
  const seconds = useCountdown(fetchedAt + invitation.secondsLeft * 1000);
  const expired = seconds <= 0;

  return (
    <View style={inPopup ? styles.bare : styles.card} accessibilityLabel={`New job offer: ${invitation.categoryName}`}>
      <View style={styles.head}>
        <View style={styles.bell}>
          <Icon name="bell" size={18} color={colors.onAccent} strokeWidth={2.2} />
        </View>
        <Text style={styles.headText} accessibilityRole="header">{tr("New job offer")}</Text>
        <CountdownRing seconds={seconds} expired={expired} />
      </View>
      <View style={styles.service}>
        <IconTile name={serviceIcon(invitation.categoryName)} size={52} iconSize={26} />
        <View style={styles.flex}>
          <Text style={styles.category}>{invitation.categoryName}</Text>
          <Text style={styles.distance}>
            {tr("About")}{" "}<Text style={styles.strong}>{invitation.distanceKm.toFixed(1)} {tr("km")}</Text> {tr("away (straight line)")}</Text>
        </View>
      </View>
      {invitation.notes ? <Text style={styles.notes}>“{invitation.notes}”</Text> : null}
      <JobDetailsViewer details={invitation.jobDetails} compact />
      <View style={styles.hintRow}>
        <Icon name="lock" size={16} color={colors.muted} />
        <Text style={styles.hint}>{tr("Customer details and the exact place are shown after you accept.")}</Text>
      </View>
      {invitation.travelCharge != null ? (
        <View style={styles.hintRow}>
          <Icon name="navigate" size={16} color={colors.muted} />
          <Text style={styles.hint}>
            {tr("Travel")}{" "}{invitation.travelCharge > 0 ? money(invitation.travelCharge) : tr("free")} {tr("for")}{" "}{(invitation.travelDistanceKm ?? invitation.distanceKm).toFixed(1)} {tr("km – added by the app.")}</Text>
        </View>
      ) : null}
      {error ? <Banner tone="error" text={error} /> : null}
      {invitation.priceMode === 1 || invitation.priceMode === 2 ? (
        <PriceForm invitation={invitation} expired={expired} busy={busy} disabled={disabled} onDecline={onDecline} onSend={onQuote} />
      ) : (
      <>
      <View style={styles.actions}>
        <Button
          title={tr("Decline")}
          variant="secondary"
          onPress={onDecline}
          loading={busy === "decline"}
          disabled={disabled || expired}
          style={styles.decline}
        />
        <Button
          title={expired ? tr("Offer closed") : invitation.fixedLabour != null
            ? `Accept · ${money(invitation.fixedLabour + (invitation.travelCharge ?? 0))}`
            : tr("Accept job")}
          onPress={onAccept}
          loading={busy === "accept"}
          disabled={disabled || expired}
          style={styles.accept}
        />
      </View>
      <Text style={styles.foot}>
        {invitation.fixedLabour != null
          ? `Fixed price: labour ${money(invitation.fixedLabour)}${invitation.travelCharge ? ` + travel ${money(invitation.travelCharge)}` : ""}. Locked when you accept. `
          : ""}{tr("The first worker to accept gets the job.")}</Text>
      </>
      )}
    </View>
  );
}

/**
 * Price modes: the worker's price for this job – filled from "My prices" (fixed price, or the lower end of a range),
 * changeable here. "See first" sends only the visit charge (when visit charges are on).
 */
export function PriceForm({ invitation, expired, busy, disabled, onDecline, onSend, compact = false }: {
  invitation: WorkerInvitation;
  expired: boolean;
  busy: Props["busy"];
  disabled: boolean;
  onDecline: () => void;
  onSend: (request: SendQuoteRequest) => void;
  /** Popup: − ₹300 + and price chips, note only on request – no scrolling. */
  compact?: boolean;
}) {
  const styles = useStyles();
  const s = invitation.suggestedPrice;
  // Travel charge on: the travel charge is also the visit charge (server), so there is no visit field.
  const travelOn = invitation.travelCharge != null;
  const travel = invitation.travelCharge ?? 0;
  const visitOn = !travelOn && !!invitation.visitChargeEnabled;
  const seeFirstOn = (invitation.seeFirstEnabled ?? true) && (travelOn || visitOn);
  const [type, setType] = useState<QuoteType>(s?.priceType === "INSPECT" && seeFirstOn ? "INSPECT" : "PRICE");
  const [amount, setAmount] = useState(s?.minAmount != null ? String(s.minAmount) : "");
  const [visit, setVisit] = useState(visitOn && s?.visitCharge != null ? String(s.visitCharge) : "");
  const [note, setNote] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const range = s?.priceType === "RANGE" && s.minAmount != null && s.maxAmount != null
    ? `Your usual price: ₹${s.minAmount}–₹${s.maxAmount}` : null;
  // One-tap prices from "My prices" (fixed, or low / middle / high of the range).
  const taps = [...new Set(
    s?.minAmount != null && s.maxAmount != null && s.maxAmount > s.minAmount
      ? [s.minAmount, Math.round((s.minAmount + s.maxAmount) / 20) * 10, s.maxAmount]
      : s?.minAmount != null ? [s.minAmount] : []
  )];
  const typed = Number(amount.replace(/[,₹\s]/g, ""));
  const customerTotal = type === "PRICE" && amount.trim() !== "" && Number.isFinite(typed) && typed > 0 ? typed + travel : null;

  const send = () => {
    const a = amount.trim() === "" ? null : Number(amount.replace(/[,₹\s]/g, ""));
    const v = !visitOn || visit.trim() === "" ? null : Number(visit.replace(/[,₹\s]/g, ""));
    if (type === "PRICE" && (a === null || Number.isNaN(a) || a < 1 || a > 100_000)) return setProblem("Enter your price (₹1 – ₹1,00,000).");
    if (v !== null && (Number.isNaN(v) || v < 0 || v > 10_000)) return setProblem("Visit charge must be between ₹0 and ₹10,000.");
    if (type === "INSPECT" && !travelOn && v === null) return setProblem("“See first” needs a visit charge.");
    setProblem(null);
    onSend({ quoteType: type, amount: type === "PRICE" ? a : null, visitCharge: v, note: note.trim() || null });
  };

  const off = disabled || expired;

  if (compact) {
    const base = Number.isFinite(typed) && typed > 0 ? typed : null;
    const stepBy = base != null && base < 200 ? 10 : 50;
    const bump = (d: number) => setAmount(String(Math.max(stepBy, Math.min(100_000, (base ?? taps[0] ?? 0) + d))));
    const chips = taps.length > 1 ? taps : base != null ? [...new Set([base - stepBy, base, base + stepBy, base + 2 * stepBy].filter((v) => v > 0))] : [];
    return (
      <View style={styles.compactBox}>
        {seeFirstOn ? (
          <View style={styles.typeRow} accessibilityRole="tablist">
            {(["PRICE", "INSPECT"] as const).map((t) => (
              <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: type === t }} onPress={() => setType(t)}
                style={[styles.typeChip, type === t && styles.typeChipOn]}>
                <Text style={[styles.typeText, type === t && styles.typeTextOn]}>{t === "PRICE" ? tr("Price") : tr("See first")}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {type === "PRICE" && (base != null || taps.length > 0) ? (
          <>
            <View style={styles.stepper}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr("Less")} ${stepBy}`} onPress={() => bump(-stepBy)} style={({ pressed }) => [styles.stepBtn, pressed && styles.dimmed]}>
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <View style={styles.flexCenter}>
                <Text style={styles.bigPrice}>{base != null ? money(base) : "₹—"}</Text>
                {customerTotal != null && travelOn ? (
                  <Text style={styles.foot}>{tr("Customer sees")} {money(customerTotal)} ({travel > 0 ? `${tr("travel")} ${money(travel)}` : tr("travel free")})</Text>
                ) : null}
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr("More")} ${stepBy}`} onPress={() => bump(stepBy)} style={({ pressed }) => [styles.stepBtn, pressed && styles.dimmed]}>
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
            {chips.length > 1 ? (
              <View style={styles.chipRow}>
                {chips.map((t) => (
                  <Pressable key={t} accessibilityRole="button" onPress={() => setAmount(String(t))} style={[styles.typeChip, base === t && styles.typeChipOn]}>
                    <Text style={[styles.typeText, base === t && styles.typeTextOn]}>{money(t)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </>
        ) : type === "PRICE" ? (
          <TextField label={travelOn ? tr("Labour (₹)") : tr("Price (₹)")} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={6} />
        ) : (
          <Text style={styles.foot}>
            {tr("You give the price once at the place; the customer approves it and it is locked. If they say no, they pay")}{" "}{travelOn ? `the travel charge ${money(travel)}` : tr("the visit charge")}.
          </Text>
        )}
        {visitOn ? (
          <TextField label={type === "INSPECT" ? tr("Visit charge (₹)") : tr("Visit (₹, optional)")} value={visit} onChangeText={setVisit} keyboardType="number-pad" maxLength={5} />
        ) : null}
        {noteOpen ? (
          <TextField label={tr("Note (optional)")} placeholder={tr("e.g. Can come in 15 minutes")} value={note} onChangeText={setNote} maxLength={300} tamil />
        ) : (
          <Pressable accessibilityRole="button" onPress={() => setNoteOpen(true)} hitSlop={6} style={styles.addNote}>
            <Text style={styles.addNoteText}>+ {tr("Add a note")}</Text>
          </Pressable>
        )}
        {problem ? <Banner tone="error" text={problem} /> : null}
        <View style={styles.actions}>
          <PopupButton title={busy === "decline" ? "…" : tr("Decline")} tone="danger" onPress={onDecline} disabled={off} flex={1} height={60} />
          <PopupButton tone="go" flex={2} height={60} onPress={send} loading={busy === "quote"} disabled={off}
            title={expired ? tr("Offer closed") : type === "PRICE" && base != null ? `${tr("Send")} ${money(base)} →` : `${tr("Send price")} →`} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.priceBox}>
      <Text style={styles.priceTitle}>{travelOn ? tr("Your labour price") : tr("Your price for this job")}</Text>
      {seeFirstOn ? (
        <View style={styles.typeRow} accessibilityRole="tablist">
          {(["PRICE", "INSPECT"] as const).map((t) => (
            <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: type === t }} onPress={() => setType(t)}
              style={[styles.typeChip, type === t && styles.typeChipOn]}>
              <Text style={[styles.typeText, type === t && styles.typeTextOn]}>{t === "PRICE" ? tr("Price") : tr("See first")}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={styles.priceRow}>
        {type === "PRICE" ? (
          <View style={styles.flex}>
            <TextField label={travelOn ? tr("Labour (₹)") : tr("Price (₹)")} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={6} hint={range ?? undefined} />
          </View>
        ) : null}
        {visitOn ? (
          <View style={styles.flex}>
            <TextField label={type === "INSPECT" ? tr("Visit charge (₹)") : tr("Visit (₹, optional)")} value={visit} onChangeText={setVisit}
              keyboardType="number-pad" maxLength={5} />
          </View>
        ) : null}
      </View>
      {type === "PRICE" && taps.length > 1 ? (
        <View style={styles.typeRow}>
          {taps.map((t) => (
            <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Labour ${t} rupees`} onPress={() => setAmount(String(t))}
              style={[styles.typeChip, Number(amount) === t && styles.typeChipOn]}>
              <Text style={[styles.typeText, Number(amount) === t && styles.typeTextOn]}>{money(t)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {travelOn && customerTotal != null ? (
        <Text style={styles.total}>{tr("Customer sees")}{" "}{money(typed)} {tr("+ travel")}{" "}{money(travel)} = {money(customerTotal)}</Text>
      ) : null}
      {type === "INSPECT" ? (
        <Text style={styles.foot}>
          {tr("You give the price once at the place; the customer approves it and it is locked. If they say no, they pay")}{" "}{travelOn ? `the travel charge ${money(travel)}` : tr("the visit charge")}.
        </Text>
      ) : null}
      <TextField label={tr("Note (optional)")} placeholder={tr("e.g. Can come in 15 minutes")} value={note} onChangeText={setNote} maxLength={300} />
      <Text style={styles.foot}>{invitation.materialsNote || tr("Materials are not included – the customer buys them.")}</Text>
      {problem ? <Banner tone="error" text={problem} /> : null}
      <View style={styles.actions}>
        <Button title={tr("Decline")} variant="secondary" onPress={onDecline} loading={busy === "decline"} disabled={off} style={styles.decline} />
        <Button title={expired ? tr("Offer closed") : tr("Send price")} onPress={send} loading={busy === "quote"} disabled={off} style={styles.accept} />
      </View>
      <Text style={styles.foot}>
        {invitation.priceMode === 2 ? tr("The customer compares prices and chooses one.") : tr("The customer sees your price and decides.")}
        {invitation.customerDecisionSeconds ? ` You wait at most ${invitation.customerDecisionSeconds} s.` : ""}
      </Text>
    </View>
  );
}

/** Seconds left as a shrinking orange ring (20 s per search step). */
export function CountdownRing({ seconds, expired }: { seconds: number; expired: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const r = 26;
  const circumference = 2 * Math.PI * r;
  const part = Math.max(0, Math.min(1, seconds / 20));
  const low = seconds <= 5;
  return (
    <View style={styles.ring} accessible accessibilityRole="timer" accessibilityLabel={expired ? tr("Offer closed") : `${seconds} seconds left to accept`}>
      <Svg width={64} height={64} style={styles.absolute} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Circle cx={32} cy={32} r={r} fill={colors.surfaceAlt} stroke={colors.border} strokeWidth={6} />
        <Circle cx={32} cy={32} r={r} fill="none" stroke={low ? colors.danger : colors.accent} strokeWidth={6} strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - part)} transform="rotate(-90 32 32)" />
      </Svg>
      <Text style={[styles.seconds, low && styles.secondsLow]}>{expired ? "–" : `${seconds}s`}</Text>
    </View>
  );
}

export function useCountdown(deadline: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const useStyles = makeStyles((c) => ({
  compactBox: { gap: 10 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: { width: 58, height: 58, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt },
  stepBtnText: { fontFamily: fonts.extrabold, fontSize: 28, color: c.text },
  flexCenter: { flex: 1, alignItems: "center" },
  bigPrice: { fontFamily: fonts.extrabold, fontSize: 36, lineHeight: 42, color: c.text },
  chipRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  addNote: { alignSelf: "center", minHeight: 30, justifyContent: "center" },
  addNoteText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  dimmed: { opacity: 0.7 },
  flex: { flex: 1, minWidth: 0 },
  absolute: { position: "absolute" },
  card: { gap: 14, padding: 18, borderRadius: 24, backgroundColor: c.surface, borderWidth: 2, borderColor: c.accent },
  bare: { gap: 14 },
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
  total: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  priceRow: { flexDirection: "row", gap: 10 },
  typeRow: { flexDirection: "row", gap: 8 },
  typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  typeChipOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  typeText: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  typeTextOn: { color: c.onInverse }
}));
