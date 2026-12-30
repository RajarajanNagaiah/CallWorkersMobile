import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { acceptQuote, counterQuote, getQuotes, priceLabel, rejectQuote } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import { sendCustomerQuoteMessage } from "../../api/priceLock";
import type { Booking, CustomerQuote, CustomerQuotes, QuoteActionResponse, QuoteMessage } from "../../api/types";
import { priceParts } from "../../components/PriceLock";
import { ActionPopup, PendingStrip, PopupButton } from "../../components/ActionPopup";
import { Banner, TextField } from "../../components/ui";
import { pollEvery } from "../../realtime/useRealtime";
import { fonts, makeStyles } from "../../theme";
import { Avatar } from "./customerUi";
import { tr } from "../../i18n";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Price modes while searching: the prices nearby workers sent. Mode B shows a few (cheapest first) to choose from;
 * mode A shows one at a time – accept it, ask a lower price once, or find another worker. Taking a price assigns
 * the worker; only then is the exact place shared (with consent, as before).
 */
export function QuotesPanel({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const key = ["booking", booking.bookingId, "quotes"] as const;
  const list = useQuery<CustomerQuotes, ApiError>({ queryKey: key, queryFn: () => getQuotes(booking.bookingId), refetchInterval: pollEvery(3_000, 10_000) });
  const [error, setError] = useState<string | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["booking", booking.bookingId] });
    void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
  };
  const onError = (e: ApiError) => {
    setError(e.message);
    refresh();
  };
  const accept = useMutation<QuoteActionResponse, ApiError, number>({
    mutationFn: (id) => acceptQuote(booking.bookingId, id), onMutate: () => setError(null), onSuccess: refresh, onError
  });
  const reject = useMutation<QuoteActionResponse, ApiError, number>({
    mutationFn: (id) => rejectQuote(booking.bookingId, id), onMutate: () => setError(null), onSuccess: refresh, onError
  });
  const counter = useMutation<QuoteActionResponse, ApiError, { id: number; amount: number }>({
    mutationFn: ({ id, amount }) => counterQuote(booking.bookingId, id, amount), onMutate: () => setError(null), onSuccess: refresh, onError
  });

  const data = list.data;
  const modeA = data?.priceMode === 1;
  const quotes = data?.quotes ?? [];
  const busyId = accept.isPending ? accept.variables : reject.isPending ? reject.variables : counter.isPending ? counter.variables?.id : null;
  const [index, setIndex] = useState(0);
  /** "Later": how many prices there were then. A new price opens the popup again. */
  const [laterAt, setLaterAt] = useState<number | null>(null);
  const n = quotes.length;
  const i = Math.min(index, Math.max(0, n - 1));
  const later = laterAt !== null && n <= laterAt;
  const q = quotes[i];

  return (
    <View style={styles.wrap}>
      {n === 0 ? (
        <>
          {list.error ? <Banner tone="warning" text={list.error.message} /> : null}
          <Text style={[styles.wait, styles.center]}>{tr("Prices pop up here. Nothing is booked until you choose.")}</Text>
        </>
      ) : later ? (
        <PendingStrip kind="price" title={n === 1 ? tr("1 price waiting") : `${n} ${tr("prices waiting")}`}
          sub={tr("Tap to see the prices and choose")} onOpen={() => setLaterAt(null)} />
      ) : null}

      {q && !later ? (
        <ActionPopup kind="price" queue={n > 1 ? `${i + 1} / ${n}` : null} onLater={() => setLaterAt(n)}
          accessibilityLabel={modeA ? tr("Worker's price") : tr("Price received")}>
          {error ? <Banner tone="error" text={error} /> : null}
          {list.error ? <Banner tone="warning" text={list.error.message} /> : null}
          <QuoteCard
            key={q.quoteId}
            quote={q}
            fetchedAt={list.dataUpdatedAt}
            modeA={modeA}
            bookingId={booking.bookingId}
            quickMessages={data?.quickMessages}
            onMessageSent={() => void queryClient.invalidateQueries({ queryKey: key })}
            busy={busyId === q.quoteId}
            disabled={accept.isPending || reject.isPending || counter.isPending}
            onAccept={() => accept.mutate(q.quoteId)}
            onReject={() => reject.mutate(q.quoteId)}
            onCounter={(amount) => counter.mutate({ id: q.quoteId, amount })}
            onNext={n > 1 ? () => setIndex((i + 1) % n) : undefined}
          />
          {data?.materialsNote ? <Text style={styles.small}>{data.materialsNote}</Text> : null}
          {!modeA && data && data.waitingWorkers > 0 ? (
            <Text style={styles.small}>{data.waitingWorkers} {tr("more")}{" "}{data.waitingWorkers === 1 ? tr("worker") : tr("workers")} {tr("may still send a price.")}</Text>
          ) : null}
        </ActionPopup>
      ) : null}
    </View>
  );
}

function QuoteCard({ quote: q, fetchedAt, modeA, bookingId, quickMessages, onMessageSent, busy, disabled, onAccept, onReject, onCounter, onNext }: {
  quote: CustomerQuote;
  fetchedAt: number;
  modeA: boolean;
  bookingId: number;
  quickMessages?: Record<string, string>;
  onMessageSent: () => void;
  busy: boolean;
  disabled: boolean;
  onAccept: () => void;
  onReject: () => void;
  onCounter: (amount: number) => void;
  onNext?: () => void;
}) {
  const styles = useStyles();
  const seconds = useSecondsLeft(fetchedAt + q.secondsLeft * 1000);
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState("");
  const [askError, setAskError] = useState<string | null>(null);
  const messages = q.messages ?? [];
  const fromWorker = messages.filter((m) => m.from !== "CUSTOMER").length;
  const [chat, setChat] = useState(fromWorker > 0);
  const waitingAnswer = q.status === "COUNTERED" && q.counterStatus === "PENDING";
  const meta = [
    q.averageRating != null && q.totalRatings > 0 ? `★ ${q.averageRating.toFixed(1)}` : tr("New worker"),
    q.experienceYears ? `${q.experienceYears} ${tr("yrs")}` : null,
    `${q.distanceKm.toFixed(1)} km`
  ].filter(Boolean).join(" · ");
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const closed = seconds <= 0;

  // "My price": ready amounts from the lowest allowed up to just under the worker's price (tap, no keyboard).
  const options = counterOptions(q.minCounterAmount, q.amount);
  const [picked, setPicked] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const sendPicked = () => {
    if (picked == null) return;
    setAsking(false);
    onCounter(picked);
  };

  const sendAsk = () => {
    const n = Number(ask.replace(/[,₹\s]/g, ""));
    const min = q.minCounterAmount ?? 1;
    if (!Number.isFinite(n) || n < min || q.amount == null || n >= q.amount) {
      setAskError(`Ask between ${money(min)} and ${money((q.amount ?? 1) - 1)}.`);
      return;
    }
    setAskError(null);
    setAsking(false);
    onCounter(n);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>{modeA ? tr("WORKER'S PRICE") : tr("PRICE RECEIVED")}</Text>
      <View style={styles.workerRow}>
        <Avatar name={q.workerName} size={48} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>{q.workerName}</Text>
          <Text style={styles.meta}>{meta}</Text>
        </View>
        <View style={styles.priceBox}>
          <Text style={styles.price}>{q.quoteType === "INSPECT" ? tr("See first") : priceLabel(q)}</Text>
          {priceParts(q) ? <Text style={styles.parts}>{priceParts(q)}</Text> : null}
        </View>
      </View>

      {q.note || (q.labourAmount == null && q.visitCharge != null) ? (
        <View style={styles.noteBubble}>
          <Text style={styles.noteText}>
            {[q.note ? `“${q.note}”` : null, q.labourAmount == null && q.visitCharge != null ? `Visit charge ${money(q.visitCharge)}` : null].filter(Boolean).join(" · ")}
          </Text>
        </View>
      ) : null}
      {q.quoteType === "INSPECT" ? (
        <Text style={styles.small}>{tr("The worker tells the price once at the place; you approve it there and it is locked. If you say no, you pay only the")}{" "}{q.travelCharge != null ? tr("travel") : tr("visit")} {tr("charge.")}</Text>
      ) : null}

      {chat ? (
        <QuoteMessages messages={messages} quick={quickMessages} closed={closed}
          send={(code) => sendCustomerQuoteMessage(bookingId, q.quoteId, code)} onSent={onMessageSent} />
      ) : null}

      {waitingAnswer ? <Banner tone="info" text={`You asked ${money(q.counterAmount!)}. Waiting for the worker's answer…`} /> : null}
      {q.counterStatus === "REJECTED" ? <Banner tone="info" text={tr("The worker kept the price. You can still accept it.")} /> : null}

      {asking ? (
        <View style={styles.askBox}>
          <View style={styles.askHead}>
            <Text style={styles.askTitle}>₹ {tr("My price")}</Text>
            <Text style={styles.small}>{tr("one time only")}{q.minCounterAmount != null ? ` · ${tr("lowest")} ${money(q.minCounterAmount)}` : ""}</Text>
          </View>
          {typing || options.length === 0 ? (
            <TextField label={tr("Your price (₹)")} value={ask} onChangeText={setAsk} keyboardType="number-pad" maxLength={6}
              hint={q.travelCharge ? `Total with travel; travel ${money(q.travelCharge)} stays.` : undefined} />
          ) : (
            <View style={styles.offerRow} accessibilityRole="radiogroup">
              {options.map((v) => (
                <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: picked === v }} onPress={() => setPicked(v)}
                  style={({ pressed }) => [styles.offer, picked === v && styles.offerOn, pressed && styles.dim]}>
                  <Text style={[styles.offerText, picked === v && styles.offerTextOn]}>{money(v)}</Text>
                </Pressable>
              ))}
            </View>
          )}
          {!typing && options.length > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => setTyping(true)} hitSlop={6} style={styles.otherLink}>
              <Text style={styles.footLink}>{tr("Other amount")}</Text>
            </Pressable>
          ) : null}
          {askError ? <Banner tone="error" text={askError} /> : null}
          <View style={styles.row}>
            <PopupButton title={tr("Never mind")} onPress={() => { setAsking(false); setTyping(false); }} flex={1} height={50} />
            <PopupButton title={typing || options.length === 0 ? tr("Send") : picked != null ? `${tr("Send")} ${money(picked)} →` : tr("Pick a price")} tone="main"
              onPress={typing || options.length === 0 ? sendAsk : sendPicked} disabled={disabled || (!typing && options.length > 0 && picked == null)} flex={1.6} height={50} />
          </View>
        </View>
      ) : (
        <>
          <View style={styles.row}>
            <PopupButton title={`💬 ${tr("Chat")}${messages.length ? ` (${messages.length})` : ""}`} onPress={() => setChat((v) => !v)} flex={1} height={50} />
            {q.canCounter ? (
              <PopupButton title={`₹ ${tr("My price")}`} onPress={() => { setAsk(""); setAskError(null); setAsking(true); }}
                disabled={disabled || closed} flex={1} height={50} />
            ) : null}
          </View>
          <PopupButton tone="go" title={q.amount != null ? `✓ ${tr("Accept")} ${money(q.amount)}` : `✓ ${tr("Accept")}`} onPress={onAccept}
            loading={busy} disabled={disabled || closed} height={62} />
        </>
      )}

      <View style={styles.footer}>
        <Pressable accessibilityRole="button" onPress={onReject} disabled={disabled || closed} hitSlop={8}>
          <Text style={[styles.footLink, styles.danger]}>{modeA ? tr("Find another worker") : tr("Not this one")}</Text>
        </Pressable>
        <Text style={[styles.timer, seconds <= 10 && styles.timerLow]} accessibilityLabel={`${seconds} seconds left to reply`}>{closed ? "–" : time}</Text>
        {onNext ? (
          <Pressable accessibilityRole="button" onPress={onNext} hitSlop={8}>
            <Text style={styles.footLink}>{tr("Next price")} →</Text>
          </Pressable>
        ) : <View />}
      </View>
    </View>
  );
}

/**
 * Ready-made messages on a price (no free text: no phone numbers or addresses before a worker is chosen).
 * Shared by the customer and the worker screens.
 */
export function QuoteMessages({ messages, quick, closed, send, onSent, me = "CUSTOMER" }: {
  messages: QuoteMessage[];
  quick?: Record<string, string>;
  closed: boolean;
  send: (code: string) => Promise<void>;
  onSent: () => void;
  me?: "CUSTOMER" | "WORKER";
}) {
  const styles = useStyles();
  const sending = useMutation<void, ApiError, string>({ mutationFn: send, onSuccess: onSent });
  const sentCodes = new Set(messages.filter((m) => m.from === me).map((m) => m.code));
  const choices = Object.entries(quick ?? {}).filter(([code]) => !sentCodes.has(code));
  if (!messages.length && (closed || !choices.length)) return null;
  return (
    <View style={styles.msgs}>
      {messages.map((m) => (
        <View key={m.messageId} style={[styles.bubble, m.from === me ? styles.mine : styles.theirs]}>
          <Text style={styles.bubbleText}>{m.text}</Text>
        </View>
      ))}
      {!closed && choices.length ? (
        <View style={styles.chips}>
          {choices.map(([code, text]) => (
            <Pressable key={code} accessibilityRole="button" accessibilityLabel={`Send: ${text}`} disabled={sending.isPending}
              onPress={() => sending.mutate(code)} style={({ pressed }) => [styles.chip, (pressed || sending.isPending) && styles.dim]}>
              <Text style={styles.chipText}>{text}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {sending.error ? <Banner tone="error" text={sending.error.message} /> : null}
    </View>
  );
}

/** Four tap-to-send amounts between the lowest allowed and just under the worker's price, rounded to ₹10. */
function counterOptions(min: number | null, amount: number | null): number[] {
  if (amount == null || amount <= 1) return [];
  const low = Math.max(1, min ?? Math.round(amount * 0.8));
  const high = amount - 1;
  if (low > high) return [];
  const out = new Set<number>();
  for (let i = 0; i < 4; i++) {
    const raw = low + ((high - low) * i) / 3;
    const v = i === 0 ? low : Math.min(high, Math.max(low, Math.round(raw / 10) * 10));
    if (v < amount) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

function useSecondsLeft(deadline: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 10 },
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  wait: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted },
  center: { textAlign: "center", paddingHorizontal: 16 },
  workerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  card: { gap: 12 },
  kicker: { fontFamily: fonts.extrabold, fontSize: 12.5, letterSpacing: 0.3, color: c.chipInk },
  priceBox: { alignItems: "flex-end" },
  noteBubble: { padding: 12, borderRadius: 14, borderBottomLeftRadius: 4, backgroundColor: c.surfaceAlt },
  noteText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 36 },
  footLink: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  danger: { color: c.danger },
  name: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  timer: { fontFamily: fonts.bold, fontSize: 13, color: c.text, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.surfaceAlt, overflow: "hidden" },
  timerLow: { color: c.danger },
  asking: { fontFamily: fonts.medium, fontSize: 13, color: c.muted },
  price: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  askBox: { gap: 10, padding: 12, borderRadius: 18, backgroundColor: c.surfaceAlt },
  askHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 8 },
  askTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  offerRow: { flexDirection: "row", gap: 6 },
  offer: { flex: 1, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  offerOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  offerText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  offerTextOn: { color: c.onInverse },
  otherLink: { alignSelf: "flex-start", minHeight: 30, justifyContent: "center" },
  parts: { fontFamily: fonts.semibold, fontSize: 13, color: c.text },
  msgs: { gap: 6 },
  bubble: { maxWidth: "85%", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  mine: { alignSelf: "flex-end", backgroundColor: c.chipBg },
  theirs: { alignSelf: "flex-start", backgroundColor: c.surfaceAlt },
  bubbleText: { fontFamily: fonts.medium, fontSize: 13, color: c.text },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipText: { fontFamily: fonts.semibold, fontSize: 12, color: c.text },
  dim: { opacity: 0.6 },
  actions: { gap: 8 }
}));
