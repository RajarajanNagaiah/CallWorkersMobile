import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Text, View } from "react-native";

import { answerPriceChange } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { Banner, Button } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Panel } from "./customerUi";
import { tr } from "../../i18n";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Customer, worker at the place: a new price to approve or refuse. Refusing with a visit charge ends the job. */
export function PriceChangeCard({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const change = booking.price?.pendingChange;
  const visit = booking.price?.visitCharge ?? null;
  // New style: the worker's price is the labour; travel is added by the server and the total is locked.
  const travel = booking.price?.travelCharge ?? null;
  const total = change ? change.newAmount + (travel ?? 0) : 0;
  const answer = useMutation<void, ApiError, boolean>({
    mutationFn: (approve) => answerPriceChange(booking.bookingId, change!.changeId, approve),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["booking", booking.bookingId] });
      void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
    }
  });
  if (!change) return null;

  const refuse = () => Alert.alert(
    "Refuse the new price?",
    visit != null
      ? `The work will not be done. You pay only the visit charge ${money(visit)} to the worker, and the job ends.`
      : "The worker keeps the earlier price or may cancel the job.",
    [{ text: "Back", style: "cancel" }, { text: "Refuse", style: "destructive", onPress: () => answer.mutate(false) }]
  );

  return (
    <Panel highlight>
      <Text style={styles.title} accessibilityRole="header">
        {change.oldAmount == null ? tr("Worker's price after seeing the work") : tr("Worker asks a new price")}
      </Text>
      <View style={styles.row}>
        {change.oldAmount != null ? <Text style={styles.old}>{money(change.oldAmount)}</Text> : null}
        <Text style={styles.amount}>{money(change.newAmount)}</Text>
      </View>
      {travel != null ? (
        <Text style={styles.small}>{tr("Labour")}{" "}{money(change.newAmount)} {tr("+ travel")}{" "}{money(travel)} = {money(total)}{tr(". After you approve, the price is locked.")}</Text>
      ) : null}
      <Text style={styles.reason}>“{change.reason}”</Text>
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
      <Button title={`Approve ${money(travel != null ? total : change.newAmount)}`} loading={answer.isPending && answer.variables === true} onPress={() => answer.mutate(true)} />
      <Button title={visit != null ? `Refuse – pay ${travel != null ? tr("travel") : tr("visit")} charge ${money(visit)} only` : tr("Refuse")} variant="secondary"
        loading={answer.isPending && answer.variables === false} disabled={answer.isPending} onPress={refuse} />
      <Text style={styles.small}>{tr("You pay the worker directly, as before.")}</Text>
    </Panel>
  );
}

const useStyles = makeStyles((c) => ({
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  row: { flexDirection: "row", alignItems: "baseline", gap: 10 },
  old: { fontFamily: fonts.bold, fontSize: 18, color: c.muted, textDecorationLine: "line-through" },
  amount: { fontFamily: fonts.extrabold, fontSize: 32, color: c.text },
  reason: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted }
}));
