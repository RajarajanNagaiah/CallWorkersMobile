import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Linking, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { customerAnswerPayment, paymentUpiOpened } from "../../api/jobPayments";
import type { PaymentMethod, PaymentView } from "../../api/types";
import { money } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Panel, PanelTitle } from "./customerUi";
import { tr } from "../../i18n";

const methodText = (m: string | null) => (m === "UPI" ? "UPI" : m === "CASH" ? "cash" : "");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

/**
 * Customer: pay the worker directly (cash, or UPI to his own id) and say so. MaasilV never takes this money; the app only
 * records what the customer and the worker each said. The server works out the amount.
 */
export function PaymentCard({ payment: p }: { payment: PaymentView }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [amountText, setAmountText] = useState("");
  const [upiOpened, setUpiOpened] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const worker = p.otherName?.split(/\s+/)[0] ?? "your worker";
  const known = p.amountDue ?? p.workerAmount;
  const isCharge = p.kind === "CANCEL_CHARGE";

  const answer = useMutation<PaymentView, ApiError, { paid: boolean; method?: PaymentMethod }>({
    mutationFn: ({ paid, method }) => customerAnswerPayment(p.paymentId, paid, method, known == null && paid ? Number(amountText) : undefined),
    onMutate: () => setProblem(null),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["booking", p.bookingId] });
      void queryClient.invalidateQueries({ queryKey: ["booking", "payments-open"] });
    }
  });

  const amountOk = known != null || (Number(amountText) > 0 && Number(amountText) <= 200000);
  const confirmPaid = (method: PaymentMethod) => {
    if (!amountOk) return setProblem("Enter the amount you paid.");
    const value = known ?? Number(amountText);
    Alert.alert(`Paid ${money(value)} by ${methodText(method)}?`, `Only confirm after ${worker} has the money.`, [
      { text: "Not yet", style: "cancel" },
      { text: "Yes, paid", onPress: () => answer.mutate({ paid: true, method }) }
    ]);
  };

  const openUpi = async () => {
    if (!p.upiUri) return;
    setProblem(null);
    void paymentUpiOpened(p.paymentId).catch(() => undefined);
    try {
      await Linking.openURL(p.upiUri);
      setUpiOpened(true);
    } catch {
      setProblem(`No UPI app opened. Pay ${worker} at ${p.upiId} in any UPI app, or pay cash.`);
    }
  };

  // ── closed states
  if (p.status === "PAID") {
    return (
      <Banner tone="success" text={`${isCharge ? tr("Travel charge") : tr("Payment")} ${money(p.paidAmount ?? 0)} by ${methodText(p.paidMethod)} recorded${
        p.confirmedBy === "ADMIN" ? tr(" by MaasilV support") : p.confirmedBy?.startsWith("AUTO") ? tr(" (one side confirmed in time)") : ""}.`} />
    );
  }
  if (p.status === "WAIVED") return <Banner tone="info" text={`MaasilV support closed this payment.${p.resolutionNote ? ` “${p.resolutionNote}”` : ""}`} />;
  if (p.status === "DISPUTED") {
    return (
      <Panel>
        <PanelTitle icon="alert" title={tr("Payment being checked")} />
        <Text style={styles.body}>{tr("Your answer and")}{" "}{worker}{tr("&apos;s answer do not match. MaasilV support will check and may call you.")}</Text>
      </Panel>
    );
  }
  if (p.status === "NOT_PAID") {
    return (
      <Panel highlight>
        <PanelTitle icon="alert" title={tr("Recorded as not paid")} />
        <Text style={styles.body}>
          {known != null ? `Please pay ${money(known)} to ${worker}. ` : ""}{tr("New bookings stay locked until support marks it paid.")}{p.resolutionNote ? ` “${p.resolutionNote}”` : ""}
        </Text>
      </Panel>
    );
  }

  // ── DUE
  const saidPaid = p.customerAnswer === "PAID";
  return (
    <Panel highlight={!saidPaid}>
      <PanelTitle icon="rupee" title={isCharge ? tr("Travel charge to pay") : `Pay ${worker}`} />
      <View>
        <Text style={styles.amount}>{known != null ? money(known) : tr("Ask the worker")}</Text>
        <Text style={styles.small}>
          {isCharge
            ? `You cancelled after ${worker} set off, so the travel charge is owed.`
            : `Pay ${worker} directly – cash or UPI. MaasilV does not take this money.`}
        </Text>
      </View>

      {p.workerAnswer === "RECEIVED" && !saidPaid ? (
        <Banner tone="info" text={`${worker} says ${money(p.workerAmount ?? 0)} was received by ${methodText(p.workerMethod)}. Please confirm.`} />
      ) : null}
      {p.workerAnswer === "NOT_RECEIVED" ? <Banner tone="warning" text={`${worker} says the money has not reached him yet.`} /> : null}
      {saidPaid ? (
        <Banner tone="success" text={`You said ${money(p.customerAmount ?? 0)} paid by ${methodText(p.customerMethod)}. Waiting for ${worker} to confirm${
          p.autoConfirmAt ? ` (taken as paid on ${when(p.autoConfirmAt)} if he does not answer)` : ""}.`} />
      ) : null}
      {p.customerAnswer === "NOT_PAID" ? <Banner tone="warning" text={tr("You said not paid yet. New bookings are locked until it is paid.")} /> : null}

      {p.canAnswer && !saidPaid ? (
        <>
          {known == null ? (
            <TextField label={tr("Amount you paid (₹)")} value={amountText} onChangeText={(t) => setAmountText(t.replace(/[^\d.]/g, ""))}
              keyboardType="decimal-pad" maxLength={9} />
          ) : null}
          {p.upiUri && known != null ? (
            <Button title={`Pay ${money(known)} by UPI`} onPress={() => void openUpi()} />
          ) : null}
          {p.upiId ? <Text style={styles.small}>{tr("UPI id:")}{" "}{p.upiId}{p.upiName ? ` (${p.upiName})` : ""} {tr("– the money goes straight to")}{" "}{worker}.</Text> : null}
          {upiOpened ? <Banner tone="info" text={tr("Finished paying in your UPI app? Tap “I paid by UPI” below.")} /> : null}
          <View style={styles.row}>
            <Button title={tr("I paid by cash")} variant="secondary" onPress={() => confirmPaid("CASH")} style={styles.flex}
              loading={answer.isPending && answer.variables?.method === "CASH"} disabled={answer.isPending} />
            <Button title={tr("I paid by UPI")} variant={upiOpened ? "primary" : "secondary"} onPress={() => confirmPaid("UPI")} style={styles.flex}
              loading={answer.isPending && answer.variables?.method === "UPI"} disabled={answer.isPending} />
          </View>
          {p.customerAnswer !== "NOT_PAID" ? (
            <Button title={tr("Not paid yet")} variant="link" onPress={() => answer.mutate({ paid: false })} disabled={answer.isPending} />
          ) : null}
        </>
      ) : null}
      {problem ? <Banner tone="error" text={problem} /> : null}
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
    </Panel>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8 },
  amount: { fontFamily: fonts.extrabold, fontSize: 30, color: c.text },
  body: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted }
}));
