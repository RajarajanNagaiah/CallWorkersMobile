import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { priceLabel } from "../../api/bookings";
import { sendWorkerQuoteMessage } from "../../api/priceLock";
import type { WorkerQuote } from "../../api/types";
import { money, priceParts } from "../../components/PriceLock";
import { QuoteMessages } from "../customer/QuotesPanel";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";

interface Props {
  quote: WorkerQuote;
  /** When the list was fetched (ms): secondsLeft counts from here. */
  fetchedAt: number;
  busy: "accept" | "reject" | null;
  error: string | null;
  onAcceptCounter: () => void;
  onRejectCounter: () => void;
}

/**
 * Price modes: a price the worker sent and the customer has not decided yet. When the customer asks a lower price
 * (one round), the worker takes it (the job is theirs at that price) or keeps their own price.
 */
export function WorkerQuoteCard({ quote, fetchedAt, busy, error, onAcceptCounter, onRejectCounter }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const seconds = useSecondsLeft(fetchedAt + quote.secondsLeft * 1000);
  const countered = quote.status === "COUNTERED" && quote.counterStatus === "PENDING" && quote.counterAmount != null;
  const kept = quote.counterStatus === "REJECTED";
  const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const queryClient = useQueryClient();
  // The customer asks a lower total; the travel charge stays, so the worker's labour would be counter − travel.
  const counterLabour = countered && quote.travelCharge != null ? quote.counterAmount! - quote.travelCharge : null;

  return (
    <View style={[styles.card, countered && styles.cardAsk]} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <IconTile name={serviceIcon(quote.categoryName)} size={44} iconSize={22} />
        <View style={styles.flex}>
          <Text style={styles.title}>{quote.categoryName}</Text>
          <Text style={styles.sub}>
            Your price {priceLabel(quote)}
            {quote.labourAmount == null && quote.amount != null && quote.visitCharge != null ? ` · visit ₹${quote.visitCharge.toLocaleString("en-IN")}` : ""}
          </Text>
          {priceParts(quote) ? <Text style={styles.sub}>{priceParts(quote)}</Text> : null}
        </View>
        <View style={styles.timer} accessible accessibilityLabel={`${seconds} seconds left`}>
          <Icon name="clock" size={14} color={colors.muted} />
          <Text style={styles.timerText}>{seconds > 0 ? time : "–"}</Text>
        </View>
      </View>

      {countered ? (
        <>
          <View style={styles.ask}>
            <Text style={styles.askLabel}>Customer asks</Text>
            <Text style={styles.askAmount}>₹{quote.counterAmount!.toLocaleString("en-IN")}</Text>
            <Text style={styles.askSub}>
              {counterLabour != null ? `Your labour ${money(counterLabour)} + travel ${money(quote.travelCharge!)}. ` : ""}Taking it gives you the job at this price, locked.
            </Text>
          </View>
          {error ? <Banner tone="error" text={error} /> : null}
          <View style={styles.actions}>
            <Button title="Keep my price" variant="secondary" onPress={onRejectCounter} loading={busy === "reject"}
              disabled={busy !== null || seconds <= 0} style={styles.keep} />
            <Button title={`Accept ₹${quote.counterAmount!.toLocaleString("en-IN")}`} onPress={onAcceptCounter} loading={busy === "accept"}
              disabled={busy !== null || seconds <= 0} style={styles.take} />
          </View>
        </>
      ) : (
        <Text style={styles.wait}>
          {kept ? "You kept your price. " : ""}Waiting for the customer to decide…
        </Text>
      )}
      <QuoteMessages me="WORKER" messages={quote.messages ?? []} quick={quote.quickMessages} closed={seconds <= 0}
        send={(code) => sendWorkerQuoteMessage(quote.quoteId, code)}
        onSent={() => void queryClient.invalidateQueries({ queryKey: ["worker", "quotes"] })} />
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
  flex: { flex: 1, minWidth: 0 },
  card: { gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardAsk: { borderWidth: 2, borderColor: c.accent },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  sub: { fontFamily: fonts.medium, fontSize: 13, color: c.muted },
  timer: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surfaceAlt },
  timerText: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  wait: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  ask: { gap: 2, padding: 14, borderRadius: 16, backgroundColor: c.surfaceAlt },
  askLabel: { fontFamily: fonts.medium, fontSize: 13, color: c.muted },
  askAmount: { fontFamily: fonts.extrabold, fontSize: 30, color: c.text },
  askSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  actions: { flexDirection: "row", gap: 10 },
  keep: { flex: 1 },
  take: { flex: 1.4 }
}));
