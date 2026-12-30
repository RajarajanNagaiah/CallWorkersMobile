import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { getFeeDetail, getSubscriptionSummary, setCategoryPricing, setMonthlyFee } from "../../api/admin";
import type { ApiError } from "../../api/client";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import type { FeePolicyDetail, SubscriptionSummary } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { fmtTime, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";
import { tr } from "../../i18n";

type Editing = "fee" | "pricing" | null;

/** Subscription fees (Phase 13 + category pricing): monthly fee and services per worker, with history. */
export function AdminFeesScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing>(null);
  const [fee, setFee] = useState("");
  const [extra, setExtra] = useState("");
  const [included, setIncluded] = useState("");
  const [max, setMax] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  const detail = useQuery<FeePolicyDetail, ApiError>({ queryKey: ["admin", "money", "fee-detail"], queryFn: getFeeDetail });
  const summary = useQuery<SubscriptionSummary, ApiError>({ queryKey: ["admin", "money", "summary"], queryFn: getSubscriptionSummary });

  const save = useMutation<unknown, ApiError, Editing>({
    mutationFn: (kind) => {
      const p = detail.data;
      if (kind === "fee") {
        describeNextChange({ setting: "Monthly fee", screen: "Fee", from: p ? `₹${Math.round(p.monthlyFee)}` : null, to: `₹${Number(fee)}`, reason,
          impact: "Active workers keep their paid month; new and unpaid workers pay the new fee now." });
        return setMonthlyFee(Number(fee), reason);
      }
      describeNextChange({ setting: "Category fee", screen: "Fee", reason,
        from: p ? `₹${p.extraCategoryFee} per extra · ${p.includedCategories} included · max ${p.maxCategories}` : null,
        to: `₹${Number(extra)} per extra · ${Number(included)} included · max ${Number(max)}`,
        impact: "Every worker's next payment is worked out again." });
      return setCategoryPricing({ extraCategoryFee: Number(extra), includedCategories: Number(included), maxCategories: Number(max), remarks: reason });
    },
    onSuccess: (_r, kind) => {
      setNotice(kind === "fee" ? `Monthly fee changed to ₹${Number(fee)}.` : "Service pricing changed.");
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "money"] });
    }
  });

  if (detail.isPending) return <Loading text={tr("Loading fees…")} />;
  const d = detail.data;
  const open = (kind: Editing) => {
    if (!d) return;
    save.reset();
    setReason("");
    setFee(String(Math.round(d.monthlyFee)));
    setExtra(String(Math.round(d.extraCategoryFee)));
    setIncluded(String(d.includedCategories));
    setMax(String(d.maxCategories));
    setEditing(kind);
  };
  const newFee = Number(fee);
  const feeOk = d ? newFee >= d.minMonthlyFee && newFee <= d.maxMonthlyFee && newFee !== d.monthlyFee : false;
  const pricingOk = Number(included) >= 1 && Number(max) >= Number(included) && Number(max) <= 20 && Number(extra) >= 0 && Number(extra) <= 10000;
  const active = summary.data?.activeWorkers;

  return (
    <Screen refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
      {detail.error ? <Banner tone="error" text={detail.error.message} /> : null}
      {notice ? <Banner tone="success" text={notice} /> : null}
      {d ? (
        <>
          <View style={styles.card}>
            <Text style={styles.small}>{tr("Monthly fee")}</Text>
            <Text style={styles.big}>₹{Math.round(d.monthlyFee).toLocaleString("en-IN")}</Text>
            <Text style={styles.small}>
              {tr("Allowed ₹")}{d.minMonthlyFee}–₹{Math.round(d.maxMonthlyFee).toLocaleString("en-IN")}
              {d.since ? ` · since ${new Date(d.since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}{tr(". Active workers pay a new fee from their next renewal.")}</Text>
            <Button title={tr("Change monthly fee")} variant="secondary" onPress={() => open("fee")} />
          </View>

          <View style={styles.card}>
            <Text style={styles.small}>{tr("Services per worker")}</Text>
            <View style={styles.tiles}>
              <Tile value={String(d.includedCategories)} label={tr("included")} />
              <Tile value={`₹${Math.round(d.extraCategoryFee)}`} label={tr("each extra")} />
              <Tile value={String(d.maxCategories)} label={tr("maximum")} />
            </View>
            <Button title={tr("Change service pricing")} variant="secondary" onPress={() => open("pricing")} />
          </View>

          {d.changes.length ? (
            <>
              <SectionTitle title={tr("Fee history")} />
              <ListBox>
                {d.changes.slice(0, 15).map((ch, i) => (
                  <ListRow
                    key={`${ch.createdAt}-${i}`}
                    first={i === 0}
                    title={ch.oldFee != null && ch.newFee != null ? `₹${Math.round(ch.oldFee)} → ₹${Math.round(ch.newFee)}` : tr("Pricing change")}
                    sub={`${fmtTime(new Date(ch.createdAt))}${ch.changedBy ? ` · ${ch.changedBy}` : ""}${ch.remarks ? ` · ${ch.remarks}` : ""}`}
                  />
                ))}
              </ListBox>
            </>
          ) : null}
        </>
      ) : null}

      <Sheet visible={editing === "fee"} onClose={() => setEditing(null)} title={tr("Change monthly fee")}
        sub={d ? `Allowed ₹${d.minMonthlyFee}–₹${d.maxMonthlyFee}. Now ₹${Math.round(d.monthlyFee)}.` : undefined}>
        {save.error && !isCancelledChange(save.error) ? <Banner tone="error" text={save.error.message} /> : null}
        <TextField label={tr("New fee (₹)")} value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6} />
        <TextField label={tr("Reason (required)")} value={reason} onChangeText={setReason} multiline maxLength={300} />
        {d && feeOk ? (
          <Banner tone="warning" text={`${active != null ? `${active} active workers` : tr("Active workers")} keep ₹${Math.round(d.monthlyFee)} until their renewal, then pay ₹${newFee}. New and unpaid workers pay ₹${newFee} now.`} />
        ) : null}
        <Button title={tr("Save new fee")} loading={save.isPending} disabled={!feeOk || reason.trim().length < 3 || save.isPending} onPress={() => save.mutate("fee")} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setEditing(null)} />
      </Sheet>

      <Sheet visible={editing === "pricing"} onClose={() => setEditing(null)} title={tr("Change service pricing")}
        sub={tr("How many services the monthly fee includes, the price of each extra one, and the most a worker can choose.")}>
        {save.error && !isCancelledChange(save.error) ? <Banner tone="error" text={save.error.message} /> : null}
        <TextField label={tr("Included in the monthly fee")} value={included} onChangeText={(v) => setIncluded(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2} />
        <TextField label={tr("Price of each extra service (₹)")} value={extra} onChangeText={(v) => setExtra(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={5} />
        <TextField label={tr("Maximum services per worker")} value={max} onChangeText={(v) => setMax(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2}
          hint={tr("1–20, and not less than the included number.")} />
        <TextField label={tr("Reason")} value={reason} onChangeText={setReason} multiline maxLength={300} />
        <Button title={tr("Save pricing")} loading={save.isPending} disabled={!pricingOk || save.isPending} onPress={() => save.mutate("pricing")} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setEditing(null)} />
      </Sheet>
    </Screen>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.small}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { gap: 8, padding: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  big: { fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: -0.8, color: c.text },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: c.surfaceAlt, alignItems: "center" },
  tileValue: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text }
}));
