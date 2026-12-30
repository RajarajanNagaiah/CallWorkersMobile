import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import type { WorkerJob } from "../../api/types";
import { cancelPriceChange, requestPriceChange } from "../../api/worker";
import { priceParts } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { tr } from "../../i18n";

const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const REASONS = ["More work than shown", "Extra parts needed", "Bigger size / more items"];

/**
 * Price-mode job at the place: the agreed price and visit charge; "Change price" (or, for a "see first" job,
 * "Tell your price") sends a new price with a reason for the customer to approve. While it waits, Start / Complete
 * are refused by the server.
 */
export function JobPricePanel({ job, onDone }: { job: WorkerJob; onDone: (j: WorkerJob) => void }) {
  const styles = useStyles();
  const p = job.price;
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  const send = useMutation<WorkerJob, ApiError, { amount: number; reason: string }>({
    mutationFn: (v) => requestPriceChange(job.requestId, v.amount, v.reason),
    onSuccess: (j) => {
      setOpen(false);
      onDone(j);
    }
  });
  const withdraw = useMutation<WorkerJob, ApiError, void>({ mutationFn: () => cancelPriceChange(job.requestId), onSuccess: onDone });

  if (!p) return null;
  const seeFirst = !!p.needsPrice;
  const pending = p.pendingChange;
  const travel = p.travelCharge ?? null;
  const parts = priceParts(p);

  const submit = () => {
    const n = Number(amount.replace(/[,₹\s]/g, ""));
    if (!Number.isFinite(n) || n < 1 || n > 100_000) return setProblem("Enter the new price (₹1 – ₹1,00,000).");
    if (p.labourAmount == null && p.agreedAmount != null && n === p.agreedAmount) return setProblem("That is already the agreed price.");
    if (reason.trim().length < 3) return setProblem("Tell the customer why (a few words).");
    setProblem(null);
    send.mutate({ amount: n, reason: reason.trim() });
  };

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Text style={styles.label}>
            {p.visitOnly ? (travel != null ? tr("Travel charge only") : tr("Visit charge only")) : seeFirst ? tr("Price") : p.priceLocked ? tr("Locked price") : tr("Agreed price")}
          </Text>
          <Text style={styles.amount}>
            {p.visitOnly && (p.finalAmount ?? p.visitCharge) != null ? money((p.finalAmount ?? p.visitCharge)!)
              : p.agreedAmount != null ? money(p.agreedAmount) : tr("Give it at the place")}
          </Text>
          {parts && !p.visitOnly ? <Text style={styles.side}>{parts}</Text> : null}
        </View>
        {p.visitCharge != null && !p.visitOnly && travel == null ? <Text style={styles.side}>{tr("Visit")}{" "}{money(p.visitCharge)}</Text> : null}
        {seeFirst && travel != null ? <Text style={styles.side}>{tr("Travel")}{" "}{money(travel)}</Text> : null}
      </View>
      {p.priceLocked && !p.visitOnly ? (
        <Text style={styles.hint}>
          {tr("Locked – no change until the job is completed.")}{(p.materialsApproved ?? 0) > 0 ? ` Approved materials ${money(p.materialsApproved!)}; customer pays ${money(p.totalToPay ?? 0)}.` : ""}
        </Text>
      ) : null}

      {pending ? (
        <>
          <Banner tone="info" text={`Waiting for the customer to approve ${money(pending.newAmount)} – “${pending.reason}”.`} />
          <Button title={tr("Withdraw new price")} variant="link" loading={withdraw.isPending} onPress={() => withdraw.mutate()} />
        </>
      ) : seeFirst && !open ? (
        <>
          <Text style={styles.hint}>{tr("Look at the work, then tell the customer your price. You can start after they approve it.")}</Text>
          <Button title={tr("Tell your price")} onPress={() => { setAmount(""); setReason("Price after seeing the work"); setOpen(true); }} />
        </>
      ) : p.canChangePrice && !open ? (
        <Button title={tr("Change price")} variant="secondary" onPress={() => { setAmount(""); setReason(""); setProblem(null); setOpen(true); }} />
      ) : null}

      {open ? (
        <View style={styles.form}>
          <TextField label={seeFirst && travel != null ? tr("Your labour price (₹)") : tr("New price (₹)")} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={6} />
          <TextField label={tr("Reason (customer sees this)")} value={reason} onChangeText={setReason} maxLength={500} />
          {!seeFirst ? (
            <View style={styles.chips}>
              {REASONS.map((r) => (
                <Button key={r} title={r} variant="link" onPress={() => setReason(r)} />
              ))}
            </View>
          ) : null}
          {seeFirst && travel != null ? (
            <Text style={styles.hint}>{tr("Travel")}{" "}{money(travel)} {tr("is added by the app. Once the customer approves, the price is locked.")}</Text>
          ) : null}
          {p.visitCharge != null ? (
            <Text style={styles.hint}>{tr("If the customer refuses, the job ends and they pay only the")}{" "}{travel != null ? tr("travel") : tr("visit")} {tr("charge")}{" "}{money(p.visitCharge)}.</Text>
          ) : null}
          {problem ? <Banner tone="error" text={problem} /> : null}
          {send.error ? <Banner tone="error" text={send.error.message} /> : null}
          <View style={styles.row}>
            <Button title={tr("Cancel")} variant="secondary" onPress={() => setOpen(false)} style={styles.flex} />
            <Button title={tr("Send to customer")} loading={send.isPending} onPress={submit} style={styles.flex} />
          </View>
        </View>
      ) : null}
      {withdraw.error ? <Banner tone="error" text={withdraw.error.message} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  box: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.surfaceAlt },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  label: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  amount: { fontFamily: fonts.extrabold, fontSize: 22, color: c.text },
  side: { fontFamily: fonts.bold, fontSize: 13, color: c.muted },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  form: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 4 }
}));
