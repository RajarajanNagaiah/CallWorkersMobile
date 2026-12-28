import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { acceptQuote, counterQuote, getQuotes, priceLabel, rejectQuote } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import { sendCustomerQuoteMessage } from "../../api/priceLock";
import type { Booking, CustomerQuote, CustomerQuotes, QuoteActionResponse, QuoteMessage } from "../../api/types";
import { priceParts } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { pollEvery } from "../../realtime/useRealtime";
import { fonts, makeStyles } from "../../theme";
import { Avatar, Panel } from "./customerUi";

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

  return (
    <View style={styles.wrap}>
      <Text style={styles.title} accessibilityRole="header">
        {quotes.length ? (modeA ? "Worker's price" : `Prices from nearby workers (${quotes.length})`) : "Waiting for prices"}
      </Text>
      {error ? <Banner tone="error" text={error} /> : null}
      {list.error ? <Banner tone="warning" text={list.error.message} /> : null}
      {quotes.length && data?.materialsNote ? <Text style={styles.small}>{data.materialsNote}</Text> : null}
      {quotes.length === 0 ? (
        <Text style={styles.wait}>
          {data && data.waitingWorkers > 0
            ? `${data.waitingWorkers} nearby ${data.waitingWorkers === 1 ? "worker is" : "workers are"} looking at your job and will send a price.`
            : "Nearby workers will send their price here. Nothing is booked until you choose."}
        </Text>
      ) : (
        quotes.map((q) => (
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
          />
        ))
      )}
      {!modeA && quotes.length > 0 && data && data.waitingWorkers > 0 ? (
        <Text style={styles.wait}>{data.waitingWorkers} more {data.waitingWorkers === 1 ? "worker" : "workers"} may still send a price.</Text>
      ) : null}
    </View>
  );
}

function QuoteCard({ quote: q, fetchedAt, modeA, bookingId, quickMessages, onMessageSent, busy, disabled, onAccept, onReject, onCounter }: {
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
}) {
  const styles = useStyles();
  const seconds = useSecondsLeft(fetchedAt + q.secondsLeft * 1000);
  const [asking, setAsking] = useState(false);
  const [ask, setAsk] = useState("");
  const [askError, setAskError] = useState<string | null>(null);
  const waitingAnswer = q.status === "COUNTERED" && q.counterStatus === "PENDING";
  const meta = [
    q.averageRating != null && q.totalRatings > 0 ? `★ ${q.averageRating.toFixed(1)}` : "New worker",
    q.experienceYears ? `${q.experienceYears} yrs` : null,
    `${q.distanceKm.toFixed(1)} km`
  ].filter(Boolean).join(" · ");
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const closed = seconds <= 0;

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
    <Panel highlight={modeA}>
      <View style={styles.workerRow}>
        <Avatar name={q.workerName} size={48} />
        <View style={styles.flex}>
          <Text style={styles.name}>{q.workerName}</Text>
          <Text style={styles.meta}>{meta}</Text>
        </View>
        <Text style={[styles.timer, seconds <= 10 && styles.timerLow]} accessibilityLabel={`${seconds} seconds left to reply`}>
          {closed ? "–" : time}
        </Text>
      </View>

      <View>
        <Text style={styles.asking}>{q.quoteType === "INSPECT" ? "Will see the work first" : "Worker is asking"}</Text>
        <Text style={styles.price}>{q.quoteType === "INSPECT" ? "See first" : priceLabel(q)}</Text>
        {priceParts(q) ? <Text style={styles.parts}>{priceParts(q)}</Text> : null}
        <Text style={styles.meta}>
          {[q.labourAmount == null && q.visitCharge != null ? `Visit charge ${money(q.visitCharge)}` : null, q.note].filter(Boolean).join(" · ") || " "}
        </Text>
        {q.quoteType === "INSPECT" ? (
          <Text style={styles.small}>The worker tells the price once at the place; you approve it there and it is locked. If you say no, you pay only the {q.travelCharge != null ? "travel" : "visit"} charge.</Text>
        ) : null}
      </View>

      <QuoteMessages messages={q.messages ?? []} quick={quickMessages} closed={closed}
        send={(code) => sendCustomerQuoteMessage(bookingId, q.quoteId, code)} onSent={onMessageSent} />

      {waitingAnswer ? <Banner tone="info" text={`You asked ${money(q.counterAmount!)}. Waiting for the worker's answer…`} /> : null}
      {q.counterStatus === "REJECTED" ? <Banner tone="info" text="The worker kept the price. You can still accept it." /> : null}

      {asking ? (
        <View style={styles.askBox}>
          <TextField label="Your price (₹)" value={ask} onChangeText={setAsk} keyboardType="number-pad" maxLength={6}
            hint={q.minCounterAmount != null
              ? `Total with travel. You can ask down to ${money(q.minCounterAmount)} (one time only)${q.travelCharge ? `; travel ${money(q.travelCharge)} stays` : ""}.`
              : undefined} />
          {askError ? <Banner tone="error" text={askError} /> : null}
          <View style={styles.row}>
            <Button title="Cancel" variant="secondary" onPress={() => setAsking(false)} style={styles.flex} />
            <Button title="Send" onPress={sendAsk} disabled={disabled} style={styles.flex} />
          </View>
        </View>
      ) : (
        <View style={styles.actions}>
          <Button title={q.amount != null ? `Accept ${money(q.amount)} · lock price` : "Accept"} onPress={onAccept} loading={busy}
            disabled={disabled || closed} />
          {q.canCounter ? (
            <Button title="Ask lower price" variant="secondary" onPress={() => { setAsk(""); setAskError(null); setAsking(true); }}
              disabled={disabled || closed} />
          ) : null}
          <Button title={modeA ? "Find another worker" : "Not this one"} variant="link" onPress={onReject} disabled={disabled || closed} />
        </View>
      )}
      {modeA ? <Text style={styles.small}>“Find another worker” continues the search without {q.workerName.split(/\s+/)[0]}.</Text> : null}
    </Panel>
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
  workerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  timer: { fontFamily: fonts.bold, fontSize: 13, color: c.text, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: c.surfaceAlt, overflow: "hidden" },
  timerLow: { color: c.danger },
  asking: { fontFamily: fonts.medium, fontSize: 13, color: c.muted },
  price: { fontFamily: fonts.extrabold, fontSize: 34, lineHeight: 40, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  askBox: { gap: 10 },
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
