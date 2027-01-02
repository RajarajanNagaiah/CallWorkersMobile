import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { getWorkerPlans, mockPayNow, mockPayPlanAhead, type PlanCard, type WorkerPlans } from "../../api/plans";
import { isProductionBuild } from "../../config/env";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { WorkerStackParamList } from "../../navigation/types";
import { paySubscription, payPlanAhead, type PayOutcome } from "../../payments/checkout";
import { fonts, makeStyles } from "../../theme";

const NOW = "#FF8A3D";
const PLAN = "#2F80ED";

type Props = NativeStackScreenProps<WorkerStackParamList, "WorkerPlans">;

const dateText = (s: string | null) =>
  s ? new Date(`${s}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";

/**
 * Worker: "My plans" – ⚡ Now (₹500, instant jobs) and 📅 Plan ahead (advance jobs), two separate monthly plans.
 * Payment goes through the server's order + verify flow; the phone's success callback is never trusted on its own.
 */
export function WorkerPlansScreen({ navigation }: Props) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [result, setResult] = useState<PayOutcome | null>(null);
  const plans = useQuery<WorkerPlans, ApiError>({ queryKey: ["worker", "plans"], queryFn: getWorkerPlans });

  const done = (r: PayOutcome) => {
    setResult(r);
    void queryClient.invalidateQueries({ queryKey: ["worker"] });
  };
  const payNow = useMutation<PayOutcome, Error>({ mutationFn: paySubscription, onSuccess: done });
  const payPlan = useMutation<PayOutcome, Error>({ mutationFn: payPlanAhead, onSuccess: done });
  // 🧪 Development payment: no money, no Razorpay. Hidden in production builds; the server refuses it outside Development.
  const testPaid = (r: { message?: string }) => done({ kind: "PAID", message: r.message || "Test payment done." });
  const testNow = useMutation<{ message?: string }, Error>({ mutationFn: mockPayNow, onSuccess: testPaid });
  const testPlan = useMutation<{ message?: string }, Error>({ mutationFn: mockPayPlanAhead, onSuccess: testPaid });
  const busy = payNow.isPending || payPlan.isPending || testNow.isPending || testPlan.isPending;

  if (plans.isPending) return <Loading text={tr("Loading…")} />;
  const p = plans.data;
  const error = plans.error?.message ?? payNow.error?.message ?? payPlan.error?.message ?? testNow.error?.message ?? testPlan.error?.message;

  return (
    <Screen refreshing={plans.isRefetching} onRefresh={() => void plans.refetch()}>
      <Text style={styles.note}>{tr("Two separate plans. Pay both to get instant jobs and advance jobs.")}</Text>
      {result ? <Banner tone={result.kind === "PAID" ? "success" : result.kind === "PENDING" ? "info" : "warning"} text={tr(result.message)} /> : null}
      {error ? <Banner tone="error" text={error} /> : null}

      {p ? (
        <>
          <PlanBox colour={NOW} icon="⚡" title={tr("Now – instant jobs")} text={tr("Jobs near you, right now.")} card={p.now}
            button={busy ? tr("Please wait…") : p.now.status === "ACTIVE" ? tr("Renew ₹{n}", { n: p.now.monthlyFee }) : tr("Pay ₹{n}", { n: p.now.monthlyFee })}
            onPay={() => payNow.mutate()} disabled={busy} loading={payNow.isPending}
            onTest={isProductionBuild ? undefined : () => testNow.mutate()} testing={testNow.isPending} />

          {p.planAheadAvailable ? (
            <PlanBox colour={PLAN} icon="📅" title={tr("Plan ahead – advance jobs")}
              text={tr("Customers book days or months ahead. You send your price; if chosen, the job is yours.")} card={p.planAhead}
              button={busy ? tr("Please wait…") : p.planAhead.status === "ACTIVE" ? tr("Renew ₹{n}", { n: p.planAhead.monthlyFee }) : tr("Join ₹{n}", { n: p.planAhead.monthlyFee })}
              onPay={() => payPlan.mutate()} disabled={busy || !p.planAhead.canPay} loading={payPlan.isPending}
              onTest={isProductionBuild ? undefined : () => testPlan.mutate()} testing={testPlan.isPending} />
          ) : (
            <Banner text={tr("Plan ahead is not open yet.")} />
          )}
          {p.planAheadAvailable && !p.planAheadRequired ? <Text style={styles.note}>{tr("Right now advance jobs also come without the 📅 plan.")}</Text> : null}
          {p.planAhead.status === "ACTIVE" ? (
            <Button title={`📅 ${tr("Scheduled jobs")}`} variant="secondary" onPress={() => navigation.navigate("WorkerSchedules")} />
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function PlanBox({ colour, icon, title, text, card, button, onPay, disabled, loading, onTest, testing }: {
  colour: string; icon: string; title: string; text: string; card: PlanCard; button: string; onPay: () => void; disabled: boolean; loading: boolean;
  onTest?: () => void; testing?: boolean;
}) {
  const styles = useStyles();
  const active = card.status === "ACTIVE";
  const state = active
    ? tr("Active till {date} · {n} days left", { date: dateText(card.expiryDate), n: card.daysLeft ?? 0 })
    : card.status === "NONE" ? tr("Not joined") : card.status === "PENDING" ? tr("Waiting for approval") : tr("Ended {date}", { date: dateText(card.expiryDate) });
  return (
    <View style={[styles.box, { borderColor: colour }]}>
      <View style={styles.head}>
        <Text style={styles.title}>{icon} {title}</Text>
        <Text style={[styles.price, { color: colour }]}>₹{card.monthlyFee}<Text style={styles.per}> /{tr("month")}</Text></Text>
      </View>
      <Text style={styles.text}>{text}</Text>
      <Text style={[styles.state, active ? { color: colour } : null]}>{active ? "✓ " : ""}{state}</Text>
      <Button title={button} onPress={onPay} disabled={disabled} loading={loading} />
      {onTest ? (
        <Button title={`🧪 ${tr("Test payment (development)")}`} variant="secondary" onPress={onTest} disabled={disabled} loading={!!testing} />
      ) : null}
      {card.payNote ? <Text style={styles.payNote}>{tr(card.payNote)}</Text> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  note: { fontFamily: fonts.medium, fontSize: 13, color: c.muted, marginBottom: 10 },
  box: { borderWidth: 2, borderRadius: 18, padding: 16, gap: 8, marginBottom: 14, backgroundColor: c.surface },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  title: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text, flexShrink: 1 },
  price: { fontFamily: fonts.extrabold, fontSize: 20 },
  per: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  text: { fontFamily: fonts.medium, fontSize: 13.5, color: c.text },
  state: { fontFamily: fonts.bold, fontSize: 13, color: c.muted },
  payNote: { fontFamily: fonts.medium, fontSize: 12.5, color: c.muted, textAlign: "center" }
}));
