import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { workerAnswerPayment } from "../../api/jobPayments";
import type { PaymentMethod, PaymentView } from "../../api/types";
import { money } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

const methodText = (m: string | null) => (m === "UPI" ? "UPI" : m === "CASH" ? "cash" : "");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");

export const PAYMENT_STATUS_TEXT: Record<string, string> = {
  DUE: "Waiting",
  PAID: "Paid",
  DISPUTED: "Being checked",
  NOT_PAID: "Not paid",
  WAIVED: "Closed"
};

/** Worker: "Did you receive ₹x?" – the customer paid him directly. compact = one line for the history list. */
export function WorkerPaymentCard({ payment: p, compact = false }: { payment: PaymentView; compact?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [amountText, setAmountText] = useState("");
  const customer = p.otherName?.split(/\s+/)[0] ?? "the customer";
  const known = p.amountDue ?? p.customerAmount;

  const answer = useMutation<PaymentView, ApiError, { received: boolean; method?: PaymentMethod }>({
    mutationFn: ({ received, method }) => workerAnswerPayment(p.paymentId, received, method, known == null && received ? Number(amountText) : undefined),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["worker", "payments"] })
  });

  const amountOk = known != null || (Number(amountText) > 0 && Number(amountText) <= 200000);
  const received = (method: PaymentMethod) => {
    const value = known ?? Number(amountText);
    Alert.alert(`Received ${money(value)} by ${methodText(method)}?`, "Confirm only when the money is with you (cash in hand or UPI in your bank app).", [
      { text: "Not yet", style: "cancel" },
      { text: "Yes, received", onPress: () => answer.mutate({ received: true, method }) }
    ]);
  };
  const notReceived = () =>
    Alert.alert("Not received?", `${customer} will be asked to pay. If you both disagree, MaasilV support checks it.`, [
      { text: "Back", style: "cancel" },
      { text: "Not received", style: "destructive", onPress: () => answer.mutate({ received: false }) }
    ]);

  const title = `${p.kind === "CANCEL_CHARGE" ? "Travel charge" : p.categoryName ?? "Job"} · #${p.bookingId}`;
  const tone = p.status === "PAID" ? colors.success : p.status === "DUE" ? colors.warning : p.status === "WAIVED" ? colors.muted : colors.danger;
  const shown = p.paidAmount ?? known ?? p.workerAmount;

  if (compact || p.status !== "DUE") {
    return (
      <View style={styles.line} accessible accessibilityLabel={`${title}, ${PAYMENT_STATUS_TEXT[p.status] ?? p.status}`}>
        <View style={styles.flex}>
          <Text style={styles.lineTitle}>{title}</Text>
          <Text style={styles.small}>
            {p.otherName ?? ""}{p.paidMethod ? ` · ${methodText(p.paidMethod)}` : ""}{p.paidAt ? ` · ${when(p.paidAt)}` : ` · ${when(p.createdAt)}`}
          </Text>
        </View>
        <View style={styles.right}>
          {shown != null ? <Text style={styles.lineAmount}>{money(shown)}</Text> : null}
          <Text style={[styles.status, { color: tone }]}>{PAYMENT_STATUS_TEXT[p.status] ?? p.status}</Text>
        </View>
      </View>
    );
  }

  const iSaidYes = p.workerAnswer === "RECEIVED";
  return (
    <View style={[styles.card, !iSaidYes && { borderColor: colors.accent, borderWidth: 2 }]}>
      <Text style={styles.title}>{iSaidYes ? tr("Waiting for the customer") : tr("Did you receive the payment?")}</Text>
      <Text style={styles.small}>{title} · {p.otherName ?? tr("Customer")}</Text>
      <Text style={styles.amount}>{known != null ? money(known) : tr("Amount not fixed")}</Text>
      {p.customerAnswer === "PAID" ? (
        <Banner tone="info" text={`${customer} says ${money(p.customerAmount ?? 0)} was paid by ${methodText(p.customerMethod)}.`} />
      ) : null}
      {p.customerAnswer === "NOT_PAID" ? <Banner tone="warning" text={`${customer} says it is not paid yet.`} /> : null}
      {iSaidYes ? (
        <Text style={styles.small}>
          {tr("You said")}{" "}{money(p.workerAmount ?? 0)} {tr("received by")}{" "}{methodText(p.workerMethod)}.
          {p.autoConfirmAt ? ` If ${customer} does not answer, it is recorded as paid on ${when(p.autoConfirmAt)}.` : ""}
        </Text>
      ) : (
        <>
          {known == null ? (
            <TextField label={tr("Amount received (₹)")} value={amountText} onChangeText={(t) => setAmountText(t.replace(/[^\d.]/g, ""))}
              keyboardType="decimal-pad" maxLength={9} />
          ) : null}
          <View style={styles.row}>
            <Button title={tr("Got cash")} onPress={() => received("CASH")} style={styles.flex} disabled={!amountOk || answer.isPending}
              loading={answer.isPending && answer.variables?.method === "CASH"} />
            <Button title={tr("Got UPI")} onPress={() => received("UPI")} style={styles.flex} disabled={!amountOk || answer.isPending}
              loading={answer.isPending && answer.variables?.method === "UPI"} />
          </View>
          {p.workerAnswer !== "NOT_RECEIVED" ? (
            <Button title={tr("Not received")} variant="link" onPress={notReceived} disabled={answer.isPending} />
          ) : (
            <Text style={styles.small}>{tr("You said not received. Tap “Got cash” / “Got UPI” when it arrives.")}</Text>
          )}
        </>
      )}
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8 },
  card: { gap: 8, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  amount: { fontFamily: fonts.extrabold, fontSize: 28, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border },
  lineTitle: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  right: { alignItems: "flex-end" },
  lineAmount: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  status: { fontFamily: fonts.semibold, fontSize: 12 }
}));
