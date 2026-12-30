import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { adminGetPayment, adminListPayments, adminPaymentCounts, adminResolvePayment } from "../../api/jobPayments";
import type { AdminPaymentView, PaymentCounts, PaymentMethod, PaymentPage } from "../../api/types";
import { money } from "../../components/PriceLock";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { FilterTabs, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

type Tab = "OPEN" | "DISPUTED" | "NOT_PAID" | "PAID" | "ALL";
const KEY = ["admin", "job-payments"] as const;

const STATUS: Record<string, { text: string; tone: "warning" | "success" | "error" | "muted" | "info" }> = {
  DUE: { text: "Waiting", tone: "info" },
  PAID: { text: "Paid", tone: "success" },
  DISPUTED: { text: "Disputed", tone: "error" },
  NOT_PAID: { text: "Not paid", tone: "warning" },
  WAIVED: { text: "Waived", tone: "muted" }
};
const EVENT_TEXT: Record<string, string> = {
  CREATED: "Payment created", WORKER_RECEIVED: "Worker: received", WORKER_NOT_RECEIVED: "Worker: not received",
  CUSTOMER_PAID: "Customer: paid", CUSTOMER_NOT_PAID: "Customer: not paid", PAID: "Recorded as paid", AUTO_CONFIRMED: "Taken after the wait",
  DISPUTED: "Disputed", RESOLVED_PAID: "Admin: paid", RESOLVED_NOT_PAID: "Admin: not paid", WAIVED: "Admin: waived",
  UPI_OPENED: "Customer opened UPI app", REMINDER_SENT: "Reminder sent"
};
const m = (v: string | null) => (v === "UPI" ? "UPI" : v === "CASH" ? "cash" : "");
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

/**
 * Admin: job payments. The money goes directly from the customer to the worker; this screen shows what each side said
 * and lets the admin decide disputes (Paid / Not paid / Waive) with a note.
 */
export function AdminPaymentsScreen() {
  const styles = useStyles();
  const [tab, setTab] = useState<Tab>("OPEN");
  const [openId, setOpenId] = useState<number | null>(null);
  const counts = useQuery<PaymentCounts, ApiError>({ queryKey: [...KEY, "counts"], queryFn: adminPaymentCounts });
  const list = useQuery<PaymentPage, ApiError>({ queryKey: [...KEY, tab], queryFn: () => adminListPayments(tab) });
  const c = counts.data;

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => { void list.refetch(); void counts.refetch(); }}>
      <Text style={styles.hint}>{tr("Customers pay workers directly (cash / UPI). MaasilV only records both answers – decide when they do not match.")}</Text>
      {c ? (
        <View style={styles.stats}>
          <Stat value={c.disputed} label={tr("Disputed")} alert />
          <Stat value={c.notPaid} label={tr("Not paid")} />
          <Stat value={c.due} label={tr("Waiting")} />
          <Stat value={c.paidToday} label={tr("Paid today")} />
        </View>
      ) : null}
      <FilterTabs<Tab> items={[{ key: "OPEN", label: "Open" }, { key: "DISPUTED", label: "Disputed" }, { key: "NOT_PAID", label: "Not paid" },
        { key: "PAID", label: "Paid" }, { key: "ALL", label: "All" }]} value={tab} onChange={setTab} />
      {list.isPending ? <Loading text={tr("Loading…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.data ? (
        list.data.items.length ? (
          <ListBox>
            {list.data.items.map((x, i) => {
              const p = x.payment;
              const st = STATUS[p.status] ?? { text: p.status, tone: "muted" as const };
              const amount = p.paidAmount ?? p.amountDue ?? p.workerAmount ?? p.customerAmount;
              return (
                <ListRow key={p.paymentId} first={i === 0}
                  title={`#${p.bookingId} · ${p.kind === "CANCEL_CHARGE" ? tr("Travel charge") : p.categoryName ?? tr("Job")}${amount != null ? ` · ${money(amount)}` : ""}`}
                  sub={`${x.customerName ?? tr("Customer")} → ${x.workerName ?? tr("Worker")} · W: ${answerText(p.workerAnswer, p.workerAmount, p.workerMethod)} · C: ${answerText(p.customerAnswer, p.customerAmount, p.customerMethod)}`}
                  right={<Chip text={st.text} tone={st.tone} />}
                  onPress={() => setOpenId(p.paymentId)} />
              );
            })}
          </ListBox>
        ) : <Text style={styles.hint}>{tr("Nothing here.")}</Text>
      ) : null}
      {list.data && list.data.total > list.data.items.length ? <Text style={styles.hint}>{tr("Showing")}{" "}{list.data.items.length} {tr("of")}{" "}{list.data.total}.</Text> : null}

      <PaymentSheet paymentId={openId} onClose={() => setOpenId(null)} />
    </Screen>
  );
}

const answerText = (a: string | null, amount: number | null, method: string | null) =>
  !a ? "—" : a === "RECEIVED" || a === "PAID" ? `${money(amount ?? 0)} ${m(method)}` : "no";

function Stat({ value, label, alert }: { value: number; label: string; alert?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, alert && value > 0 && { color: colors.danger }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function PaymentSheet({ paymentId, onClose }: { paymentId: number | null; onClose: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const detail = useQuery<AdminPaymentView, ApiError>({ queryKey: [...KEY, "detail", paymentId], queryFn: () => adminGetPayment(paymentId!), enabled: paymentId != null });
  const [outcome, setOutcome] = useState<"PAID" | "NOT_PAID" | "WAIVED">("PAID");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const resolve = useMutation<AdminPaymentView, ApiError, void>({
    mutationFn: () => adminResolvePayment(paymentId!, outcome, note.trim(), outcome === "PAID" ? method : undefined,
      outcome === "PAID" && amount.trim() ? Number(amount) : undefined),
    onSuccess: (data) => {
      queryClient.setQueryData([...KEY, "detail", paymentId], data);
      void queryClient.invalidateQueries({ queryKey: KEY });
      setNote("");
      setAmount("");
    }
  });
  const x = detail.data;
  const p = x?.payment;
  const open = p && (p.status === "DUE" || p.status === "DISPUTED" || p.status === "NOT_PAID");

  return (
    <Sheet visible={paymentId != null} onClose={onClose} title={p ? `Booking #${p.bookingId} · ${p.kind === "CANCEL_CHARGE" ? tr("travel charge") : tr("job payment")}` : tr("Payment")}
      sub={p ? `${STATUS[p.status]?.text ?? p.status}${p.amountDue != null ? ` · due ${money(p.amountDue)}` : tr(" · amount not fixed (price off)")}` : undefined}>
      {detail.isPending ? <Loading text={tr("Loading…")} /> : null}
      {detail.error ? <Banner tone="error" text={detail.error.message} /> : null}
      {x && p ? (
        <>
          <ListBox>
            <ListRow first title={`Worker: ${x.workerName ?? "—"}`} sub={`${answerText(p.workerAnswer, p.workerAmount, p.workerMethod)} · ${when(p.workerAnsweredAt)}`}
              onPress={x.workerMobile ? () => void Linking.openURL(`tel:${x.workerMobile}`) : undefined} />
            <ListRow title={`Customer: ${x.customerName ?? "—"}`} sub={`${answerText(p.customerAnswer, p.customerAmount, p.customerMethod)} · ${when(p.customerAnsweredAt)}`}
              onPress={x.customerMobile ? () => void Linking.openURL(`tel:${x.customerMobile}`) : undefined} />
          </ListBox>
          <Text style={styles.hint}>{tr("Tap a name to call.")}{p.resolutionNote ? ` Decision note: “${p.resolutionNote}”` : ""}</Text>

          {open ? (
            <>
              <SectionTitle title={tr("Decide")} />
              <View style={styles.chips}>
                {(["PAID", "NOT_PAID", "WAIVED"] as const).map((o) => (
                  <Pressable key={o} accessibilityRole="radio" accessibilityState={{ selected: outcome === o }} onPress={() => setOutcome(o)}
                    style={[styles.chip, outcome === o && { backgroundColor: colors.inverse, borderColor: colors.inverse }]}>
                    <Text style={[styles.chipText, outcome === o && { color: colors.onInverse }]}>{o === "PAID" ? tr("Paid") : o === "NOT_PAID" ? tr("Not paid") : tr("Waive")}</Text>
                  </Pressable>
                ))}
              </View>
              {outcome === "PAID" ? (
                <>
                  <View style={styles.chips}>
                    {(["CASH", "UPI"] as const).map((v) => (
                      <Pressable key={v} accessibilityRole="radio" accessibilityState={{ selected: method === v }} onPress={() => setMethod(v)}
                        style={[styles.chip, method === v && { backgroundColor: colors.inverse, borderColor: colors.inverse }]}>
                        <Text style={[styles.chipText, method === v && { color: colors.onInverse }]}>{v === "CASH" ? tr("Cash") : "UPI"}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextField label={tr("Amount (empty = the worker's / due amount)")} value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.]/g, ""))}
                    keyboardType="decimal-pad" maxLength={9} />
                </>
              ) : (
                <Text style={styles.hint}>{outcome === "NOT_PAID" ? tr("The customer cannot book again until it is marked paid.") : tr("Closes it with nothing owed.")}</Text>
              )}
              <TextField label={tr("Note (required, kept in the record)")} placeholder={tr("e.g. Checked UPI screenshot")} value={note} onChangeText={setNote} maxLength={300} />
              {resolve.error ? <Banner tone="error" text={resolve.error.message} /> : null}
              <Button title={tr("Save decision")} onPress={() => resolve.mutate()} loading={resolve.isPending} disabled={note.trim().length < 3} />
            </>
          ) : null}

          <SectionTitle title={tr("What happened")} />
          <ListBox>
            {x.events.map((e, i) => (
              <ListRow key={`${e.at}-${i}`} first={i === 0} title={`${EVENT_TEXT[e.eventType] ?? e.eventType}${e.amount != null ? ` · ${money(e.amount)}` : ""}${e.method ? ` ${m(e.method)}` : ""}`}
                sub={`${when(e.at)} · ${e.byName ?? e.byRole.toLowerCase()}${e.note ? ` · ${e.note}` : ""}`} />
            ))}
          </ListBox>
        </>
      ) : null}
      <Button title={tr("Close")} variant="link" onPress={onClose} />
    </Sheet>
  );
}

const useStyles = makeStyles((c) => ({
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, paddingVertical: 10, borderRadius: 14, alignItems: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  statValue: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  statLabel: { fontFamily: fonts.medium, fontSize: 11, color: c.muted },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipText: { fontFamily: fonts.semibold, fontSize: 13, color: c.text }
}));
