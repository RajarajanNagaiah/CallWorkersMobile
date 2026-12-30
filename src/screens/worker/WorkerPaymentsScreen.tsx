import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { getWorkerEarnings, getWorkerPayments, getWorkerUpi, setWorkerUpi } from "../../api/jobPayments";
import type { PaymentView, WorkerEarningsSummary, WorkerUpi } from "../../api/types";
import { money } from "../../components/PriceLock";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { WorkerPaymentCard } from "./WorkerPaymentCard";
import { tr } from "../../i18n";

const UPI_RE = /^[A-Za-z0-9.\-_]{2,80}@[A-Za-z][A-Za-z0-9]{1,30}$/;
const PERIODS = [7, 30, 90];

/**
 * Worker: money from customers (paid directly to you, never through MaasilV), payments to confirm, and your UPI id.
 * Your UPI id is shown only to the customer of your job, so he can pay you straight from his UPI app.
 */
export function WorkerPaymentsScreen() {
  const styles = useStyles();
  const [days, setDays] = useState(30);
  const open = useQuery<PaymentView[], ApiError>({ queryKey: ["worker", "payments", "open"], queryFn: () => getWorkerPayments(true) });
  const latest = useQuery<PaymentView[], ApiError>({ queryKey: ["worker", "payments", "latest"], queryFn: () => getWorkerPayments(false, 50) });
  const summary = useQuery<WorkerEarningsSummary, ApiError>({ queryKey: ["worker", "payments", "summary", days], queryFn: () => getWorkerEarnings(days) });

  if (open.isPending && latest.isPending) return <Loading text={tr("Loading payments…")} />;
  const toAnswer = (open.data ?? []).filter((p) => p.status === "DUE");
  const s = summary.data;

  return (
    <Screen refreshing={open.isRefetching} onRefresh={() => { void open.refetch(); void latest.refetch(); void summary.refetch(); }}>
      <Text style={styles.note}>{tr("Customers pay you directly – cash or UPI. MaasilV does not take any part of it; your only fee is the monthly subscription.")}</Text>

      <UpiCard />

      {toAnswer.length ? <Text style={styles.section} accessibilityRole="header">{tr("To confirm (")}{toAnswer.length})</Text> : null}
      {toAnswer.map((p) => <WorkerPaymentCard key={p.paymentId} payment={p} />)}
      {open.error ? <Banner tone="warning" text={open.error.message} /> : null}

      <View style={styles.periodRow}>
        <Text style={styles.section} accessibilityRole="header">{tr("Received")}</Text>
        <View style={styles.periods}>
          {PERIODS.map((d) => (
            <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: days === d }} onPress={() => setDays(d)}
              style={[styles.period, days === d && styles.periodOn]}>
              <Text style={[styles.periodText, days === d && styles.periodTextOn]}>{d} {tr("days")}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {s ? (
        <View style={styles.stats}>
          <Stat label={tr("Total")} value={money(s.paidTotal)} sub={`${s.paidCount} jobs`} />
          <Stat label={tr("Cash")} value={money(s.paidCash)} />
          <Stat label="UPI" value={money(s.paidUpi)} />
        </View>
      ) : null}
      {s && (s.waitingCount || s.disputedCount || s.notPaidCount) ? (
        <Text style={styles.note}>
          {[s.waitingCount ? `${s.waitingCount} waiting (${money(s.waitingAmount)})` : null,
            s.disputedCount ? `${s.disputedCount} being checked by support` : null,
            s.notPaidCount ? `${s.notPaidCount} not paid` : null].filter(Boolean).join(" · ")}
        </Text>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">{tr("History")}</Text>
      <View style={styles.list}>
        {(latest.data ?? []).map((p) => <WorkerPaymentCard key={p.paymentId} payment={p} compact />)}
        {latest.data && !latest.data.length ? <Text style={styles.note}>{tr("No payments yet. They appear here after each job.")}</Text> : null}
      </View>
      {latest.error ? <Banner tone="warning" text={latest.error.message} /> : null}
    </Screen>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}{sub ? ` · ${sub}` : ""}</Text>
    </View>
  );
}

function UpiCard() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const upi = useQuery<WorkerUpi, ApiError>({ queryKey: ["worker", "upi"], queryFn: getWorkerUpi });
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState("");
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation<WorkerUpi, ApiError, { id: string; name: string }>({
    mutationFn: (v) => setWorkerUpi(v.id, v.name),
    onSuccess: (data) => {
      queryClient.setQueryData(["worker", "upi"], data);
      setEditing(false);
    }
  });
  const current = upi.data;

  const submit = () => {
    const v = id.trim();
    if (v && !UPI_RE.test(v)) return setProblem("Enter a UPI id like name@okaxis (check it in your UPI app).");
    setProblem(null);
    save.mutate({ id: v, name: name.trim() });
  };

  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{tr("My UPI id")}</Text>
      {editing ? (
        <>
          <TextField label={tr("UPI id")} placeholder={tr("name@okaxis")} value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} maxLength={100} />
          <TextField label={tr("Name shown in the customer's UPI app")} value={name} onChangeText={setName} maxLength={100} />
          <Text style={styles.note}>{tr("Copy it from GPay / PhonePe / Paytm (Profile → UPI id). A wrong id sends the money to someone else. Leave empty for cash only.")}</Text>
          {problem ? <Banner tone="error" text={problem} /> : null}
          {save.error ? <Banner tone="error" text={save.error.message} /> : null}
          <View style={styles.row}>
            <Button title={tr("Cancel")} variant="secondary" onPress={() => setEditing(false)} style={styles.flex} />
            <Button title={tr("Save")} onPress={submit} loading={save.isPending} style={styles.flex} />
          </View>
        </>
      ) : (
        <>
          <Text style={styles.upi}>{current?.upiId ?? tr("Not set – customers can pay you cash only")}</Text>
          {current?.upiName ? <Text style={styles.note}>{current.upiName}</Text> : null}
          <Button title={current?.upiId ? tr("Change UPI id") : tr("Add UPI id")} variant="secondary"
            onPress={() => { setId(current?.upiId ?? ""); setName(current?.upiName ?? ""); setProblem(null); save.reset(); setEditing(true); }} />
        </>
      )}
      {upi.error ? <Banner tone="warning" text={upi.error.message} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8 },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  section: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  card: { gap: 8, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  upi: { fontFamily: fonts.bold, fontSize: 16, color: c.text },
  periodRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  periods: { flexDirection: "row", gap: 6 },
  period: { minHeight: 32, justifyContent: "center", paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: c.border },
  periodOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  periodText: { fontFamily: fonts.semibold, fontSize: 12, color: c.text },
  periodTextOn: { color: c.onInverse },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt },
  statValue: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  statLabel: { fontFamily: fonts.medium, fontSize: 11, color: c.muted },
  list: { paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }
}));
