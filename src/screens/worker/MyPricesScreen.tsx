import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import type { RatePriceType, SaveWorkerRateRequest, WorkerRateCardItem } from "../../api/types";
import { deleteRateCard, getRateCards, rateText, saveRateCard } from "../../api/workerServices";
import { useJobSettings } from "../../components/JobDetails";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import type { WorkerStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { FilterTabs, ListBox, ListRow, Sheet } from "../admin/adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<WorkerStackParamList, "MyPrices">;
const KEY = ["worker", "rate-cards"] as const;

type Form = { type: RatePriceType; min: string; max: string; visit: string; note: string };
const money = (n: number | null | undefined) => (n == null ? "" : String(n));
const parse = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[,₹\s]/g, "")));

/** Worker: own price per service. It fills in the price when a job comes; it can still be changed per job. */
export function MyPricesScreen({ navigation }: Props) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const settings = useJobSettings();
  const list = useQuery<WorkerRateCardItem[], ApiError>({ queryKey: KEY, queryFn: getRateCards });
  const [editing, setEditing] = useState<WorkerRateCardItem | null>(null);
  const [form, setForm] = useState<Form>({ type: "FIXED", min: "", max: "", visit: "", note: "" });
  const [formError, setFormError] = useState<string | null>(null);

  const open = (item: WorkerRateCardItem) => {
    const r = item.rate;
    setForm({ type: r?.priceType ?? "FIXED", min: money(r?.minAmount), max: money(r?.maxAmount), visit: money(r?.visitCharge), note: r?.note ?? "" });
    setFormError(null);
    save.reset();
    setEditing(item);
  };

  const done = (next: WorkerRateCardItem[] | undefined) => {
    if (next) queryClient.setQueryData(KEY, next);
    void queryClient.invalidateQueries({ queryKey: KEY });
    setEditing(null);
  };

  const save = useMutation<WorkerRateCardItem, ApiError, { categoryId: number; request: SaveWorkerRateRequest }>({
    mutationFn: (v) => saveRateCard(v.categoryId, v.request),
    onSuccess: (item) => done(list.data?.map((x) => (x.categoryId === item.categoryId ? item : x)))
  });
  const remove = useMutation<void, ApiError, number>({
    mutationFn: deleteRateCard,
    onSuccess: (_, id) => done(list.data?.map((x) => (x.categoryId === id ? { ...x, rate: null } : x)))
  });

  const submit = () => {
    if (!editing) return;
    const min = parse(form.min);
    const max = parse(form.max);
    const visit = parse(form.visit);
    const bad = (n: number | null, lo: number, hi: number) => n === null || Number.isNaN(n) || n < lo || n > hi;
    if (visit !== null && bad(visit, 0, 10_000)) return setFormError("Visit charge must be between ₹0 and ₹10,000.");
    if (form.type === "FIXED" && bad(min, 1, 100_000)) return setFormError("Enter your price (₹1 – ₹1,00,000).");
    if (form.type === "RANGE") {
      if (bad(min, 1, 100_000) || bad(max, 1, 100_000)) return setFormError("Enter the lowest and highest price (₹1 – ₹1,00,000).");
      if ((max ?? 0) <= (min ?? 0)) return setFormError("Highest price must be more than the lowest price.");
    }
    if (form.type === "INSPECT" && visit === null) return setFormError("“See first” needs a visit charge.");
    setFormError(null);
    save.mutate({
      categoryId: editing.categoryId,
      request: {
        priceType: form.type,
        minAmount: form.type === "INSPECT" ? null : min,
        maxAmount: form.type === "RANGE" ? max : null,
        visitCharge: visit,
        note: form.note.trim() || null
      }
    });
  };

  if (list.isPending) return <Loading text={tr("Loading your prices…")} />;
  const items = list.data ?? [];
  const mode = settings.data?.priceMode ?? 0;
  const serverError = save.error ? Object.values(save.error.fieldErrors)[0]?.[0] ?? save.error.message : null;

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      <Text style={styles.intro}>{tr("Your price fills in automatically when a job comes. You can still change it for each job.")}</Text>
      {settings.data && mode === 0 ? (
        <Banner tone="info" text={tr("Prices are not used yet: customers will see them once MaasilV turns on job prices. You can set them now.")} />
      ) : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}

      {items.length === 0 && !list.error ? (
        <>
          <Banner tone="info" text={tr("Add the services you do first; then set a price for each.")} />
          <Button title={tr("My services")} variant="secondary" onPress={() => navigation.navigate("MyServices")} />
        </>
      ) : (
        <ListBox>
          {items.map((item, i) => (
            <ListRow
              key={item.categoryId}
              first={i === 0}
              title={item.categoryName}
              sub={item.rate
                ? [item.rate.visitCharge != null ? `Visit charge ₹${item.rate.visitCharge.toLocaleString("en-IN")}` : "No visit charge", item.rate.note].filter(Boolean).join(" · ")
                : tr("Tap to set your price")}
              right={<Text style={[styles.price, !item.rate && styles.priceEmpty]}>{rateText(item.rate)}</Text>}
              onPress={() => open(item)}
            />
          ))}
        </ListBox>
      )}

      <Sheet visible={editing !== null} title={editing?.categoryName ?? ""} onClose={() => setEditing(null)}>
        <FilterTabs<RatePriceType>
          value={form.type}
          onChange={(type) => setForm({ ...form, type })}
          items={[{ key: "FIXED", label: "Fixed" }, { key: "RANGE", label: "Range" }, { key: "INSPECT", label: "See first" }]}
        />
        {form.type === "FIXED" ? (
          <TextField label={tr("Price (₹)")} value={form.min} onChangeText={(min) => setForm({ ...form, min })} keyboardType="number-pad" maxLength={6} />
        ) : null}
        {form.type === "RANGE" ? (
          <View style={styles.pair}>
            <View style={styles.half}>
              <TextField label={tr("From (₹)")} value={form.min} onChangeText={(min) => setForm({ ...form, min })} keyboardType="number-pad" maxLength={6} />
            </View>
            <View style={styles.half}>
              <TextField label={tr("To (₹)")} value={form.max} onChangeText={(max) => setForm({ ...form, max })} keyboardType="number-pad" maxLength={6} />
            </View>
          </View>
        ) : null}
        <TextField
          label={form.type === "INSPECT" ? tr("Visit charge (₹)") : tr("Visit charge (₹, optional)")}
          value={form.visit}
          onChangeText={(visit) => setForm({ ...form, visit })}
          keyboardType="number-pad"
          maxLength={5}
          hint={tr("Paid if the customer does not want the work done after you see it.")}
        />
        <TextField label={tr("Note (optional)")} placeholder={tr("e.g. Parts extra")} value={form.note} onChangeText={(note) => setForm({ ...form, note })} maxLength={200} />
        {form.type === "INSPECT" ? (
          <Text style={styles.hint}>{tr("“See first”: you send only the visit charge and give the price at the place.")}</Text>
        ) : null}
        {formError ?? serverError ? <Banner tone="error" text={(formError ?? serverError)!} /> : null}
        {remove.error ? <Banner tone="error" text={remove.error.message} /> : null}
        <Button title={tr("Save")} loading={save.isPending} onPress={submit} />
        {editing?.rate ? (
          <Button title={tr("Remove price")} variant="link" loading={remove.isPending} onPress={() => remove.mutate(editing.categoryId)} />
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted },
  price: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  priceEmpty: { fontFamily: fonts.medium, fontSize: 13, color: c.muted },
  pair: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted }
}));
