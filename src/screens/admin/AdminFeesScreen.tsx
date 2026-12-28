import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { getFeeDetail, getSubscriptionSummary, setCategoryPricing, setMonthlyFee } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { FeePolicyDetail, SubscriptionSummary } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { fmtTime, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";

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
    mutationFn: (kind) =>
      kind === "fee"
        ? setMonthlyFee(Number(fee), reason)
        : setCategoryPricing({ extraCategoryFee: Number(extra), includedCategories: Number(included), maxCategories: Number(max), remarks: reason }),
    onSuccess: (_r, kind) => {
      setNotice(kind === "fee" ? `Monthly fee changed to ₹${Number(fee)}.` : "Service pricing changed.");
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ["admin", "money"] });
    }
  });

  if (detail.isPending) return <Loading text="Loading fees…" />;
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
            <Text style={styles.small}>Monthly fee</Text>
            <Text style={styles.big}>₹{Math.round(d.monthlyFee).toLocaleString("en-IN")}</Text>
            <Text style={styles.small}>
              Allowed ₹{d.minMonthlyFee}–₹{Math.round(d.maxMonthlyFee).toLocaleString("en-IN")}
              {d.since ? ` · since ${new Date(d.since).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : ""}.
              Active workers pay a new fee from their next renewal.
            </Text>
            <Button title="Change monthly fee" variant="secondary" onPress={() => open("fee")} />
          </View>

          <View style={styles.card}>
            <Text style={styles.small}>Services per worker</Text>
            <View style={styles.tiles}>
              <Tile value={String(d.includedCategories)} label="included" />
              <Tile value={`₹${Math.round(d.extraCategoryFee)}`} label="each extra" />
              <Tile value={String(d.maxCategories)} label="maximum" />
            </View>
            <Button title="Change service pricing" variant="secondary" onPress={() => open("pricing")} />
          </View>

          {d.changes.length ? (
            <>
              <SectionTitle title="Fee history" />
              <ListBox>
                {d.changes.slice(0, 15).map((ch, i) => (
                  <ListRow
                    key={`${ch.createdAt}-${i}`}
                    first={i === 0}
                    title={ch.oldFee != null && ch.newFee != null ? `₹${Math.round(ch.oldFee)} → ₹${Math.round(ch.newFee)}` : "Pricing change"}
                    sub={`${fmtTime(new Date(ch.createdAt))}${ch.changedBy ? ` · ${ch.changedBy}` : ""}${ch.remarks ? ` · ${ch.remarks}` : ""}`}
                  />
                ))}
              </ListBox>
            </>
          ) : null}
        </>
      ) : null}

      <Sheet visible={editing === "fee"} onClose={() => setEditing(null)} title="Change monthly fee"
        sub={d ? `Allowed ₹${d.minMonthlyFee}–₹${d.maxMonthlyFee}. Now ₹${Math.round(d.monthlyFee)}.` : undefined}>
        {save.error ? <Banner tone="error" text={save.error.message} /> : null}
        <TextField label="New fee (₹)" value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={6} />
        <TextField label="Reason (required)" value={reason} onChangeText={setReason} multiline maxLength={300} />
        {d && feeOk ? (
          <Banner tone="warning" text={`${active != null ? `${active} active workers` : "Active workers"} keep ₹${Math.round(d.monthlyFee)} until their renewal, then pay ₹${newFee}. New and unpaid workers pay ₹${newFee} now.`} />
        ) : null}
        <Button title="Save new fee" loading={save.isPending} disabled={!feeOk || reason.trim().length < 3 || save.isPending} onPress={() => save.mutate("fee")} />
        <Button title="Cancel" variant="link" onPress={() => setEditing(null)} />
      </Sheet>

      <Sheet visible={editing === "pricing"} onClose={() => setEditing(null)} title="Change service pricing"
        sub="How many services the monthly fee includes, the price of each extra one, and the most a worker can choose.">
        {save.error ? <Banner tone="error" text={save.error.message} /> : null}
        <TextField label="Included in the monthly fee" value={included} onChangeText={(v) => setIncluded(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2} />
        <TextField label="Price of each extra service (₹)" value={extra} onChangeText={(v) => setExtra(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={5} />
        <TextField label="Maximum services per worker" value={max} onChangeText={(v) => setMax(v.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={2}
          hint="1–20, and not less than the included number." />
        <TextField label="Reason" value={reason} onChangeText={setReason} multiline maxLength={300} />
        <Button title="Save pricing" loading={save.isPending} disabled={!pricingOk || save.isPending} onPress={() => save.mutate("pricing")} />
        <Button title="Cancel" variant="link" onPress={() => setEditing(null)} />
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
