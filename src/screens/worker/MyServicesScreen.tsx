import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Alert, Text, View } from "react-native";

import { getCategories } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Category, CategoryQuote, WorkerServiceItem, WorkerSubscription } from "../../api/types";
import {
  addService,
  devMockPayCategory,
  getMyServices,
  getSubscription,
  quoteService,
  removeService
} from "../../api/workerServices";
import { CategoryChecklist, leafCategories } from "../../components/CategoryChecklist";
import { Banner, Button, Loading } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { devMockPay } from "../../api/profile";
import { isProductionBuild } from "../../config/env";
import { payForCategory, paySubscription } from "../../payments/checkout";
import type { WorkerStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { tr } from "../../i18n";

const SERVICES_KEY = ["worker", "services"] as const;
const SUBSCRIPTION_KEY = ["worker", "subscription"] as const;

/** Development builds: pay with Razorpay, or mock-pay through the Simulated gateway. */
const choosePay = (title: string, message: string, amount: number) =>
  new Promise<"razorpay" | "mock" | null>((resolve) =>
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
      { text: "Mock pay (dev)", onPress: () => resolve("mock") },
      { text: `Pay ₹${amount}`, onPress: () => resolve("razorpay") }
    ], { cancelable: true, onDismiss: () => resolve(null) })
  );

/** Promise wrapper around a two-button Alert. */
const confirm = (title: string, message: string, ok: string) =>
  new Promise<boolean>((resolve) =>
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
      { text: ok, onPress: () => resolve(true) }
    ], { cancelable: true, onDismiss: () => resolve(false) })
  );

/**
 * Worker: add / remove the services (categories) they offer. The server decides the price of every change:
 * free before the first payment or within what was paid, one free swap a month, otherwise the rest of the month
 * is paid now. Removing stops at once (no refund) and lowers the next monthly fee.
 */
export function MyServicesScreen() {
  const styles = useStyles();
  const navigation = useNavigation<NavigationProp<WorkerStackParamList>>();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(null);

  const categories = useQuery<Category[], ApiError>({ queryKey: ["categories"], queryFn: getCategories });
  const services = useQuery<WorkerServiceItem[], ApiError>({ queryKey: SERVICES_KEY, queryFn: getMyServices });
  const sub = useQuery<WorkerSubscription, ApiError>({ queryKey: SUBSCRIPTION_KEY, queryFn: getSubscription });

  const leaves = useMemo(() => leafCategories(categories.data ?? []), [categories.data]);
  const mine = useMemo(() => new Map((services.data ?? []).map((s) => [s.categoryId, s])), [services.data]);
  const selected = useMemo(() => new Set(mine.keys()), [mine]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["worker"] });
  // A PENDING payment is confirmed by the webhook / reconcile job – look again a few times.
  const scheduleRefresh = () => {
    for (const ms of [4000, 12000, 30000]) setTimeout(() => void refresh(), ms);
  };

  const renew = useMutation<string, Error, "razorpay" | "mock">({
    mutationFn: async (how) => {
      if (how === "mock") {
        await devMockPay();
        return "Mock renewal done (development).";
      }
      const r = await paySubscription();
      if (r.kind === "PENDING") scheduleRefresh();
      return r.message;
    },
    onMutate: () => setNotice(null),
    onSuccess: (text) => setNotice({ tone: "success", text }),
    onError: (e) => setNotice({ tone: "error", text: e.message }),
    onSettled: () => void refresh()
  });

  const change = useMutation<string | null, ApiError, Category>({
    mutationFn: async (c) => {
      const existing = mine.get(c.categoryId);
      if (existing) {
        const ok = await confirm(
          `Remove ${c.categoryName}?`,
          "You stop getting these jobs now. There is no refund for this month; your next monthly fee goes down.",
          "Remove"
        );
        if (!ok) return null;
        await removeService(existing.workerServiceId);
        return `${c.categoryName} removed.`;
      }

      const q: CategoryQuote = await quoteService(c.categoryId);
      switch (q.action) {
        case "FREE":
        case "FREE_SWAP": {
          const ok = await confirm(`Add ${c.categoryName}?`, `${q.message}\nNext monthly fee: ₹${q.nextMonthFeeAfter}.`, "Add");
          if (!ok) return null;
          await addService(c.categoryId);
          return `${c.categoryName} added.`;
        }
        case "PAYMENT": {
          const how = isProductionBuild
            ? ((await confirm(`Pay ₹${q.amount} to add ${c.categoryName}?`, q.message, `Pay ₹${q.amount}`)) ? "razorpay" : null)
            : await choosePay(`Pay ₹${q.amount} to add ${c.categoryName}?`, q.message, q.amount);
          if (!how) return null;
          if (how === "mock") {
            await devMockPayCategory(c.categoryId);
            return `Mock payment done (development). ${c.categoryName} is active.`;
          }
          const r = await payForCategory(c.categoryId);
          if (r.kind === "PENDING") scheduleRefresh();
          return r.kind === "PAID" ? `Payment received. ${c.categoryName} is active.` : r.message;
        }
        default:
          Alert.alert(c.categoryName, q.message);
          return null;
      }
    },
    onMutate: (c) => {
      setBusyId(c.categoryId);
      setNotice(null);
    },
    onSuccess: (text) => {
      if (text) setNotice({ tone: "success", text });
    },
    onError: (e) => setNotice({ tone: "error", text: e.message }),
    onSettled: () => {
      setBusyId(null);
      void refresh();
    }
  });

  if (categories.isPending || services.isPending || sub.isPending) return <Loading text={tr("Loading your services…")} />;
  const s = sub.data;
  const max = s?.maxCategories ?? 5;
  const count = selected.size;
  const full = count >= max;
  const active = s?.subscriptionStatus === "ACTIVE" && !!s.expiryDate;

  return (
    <Screen
      refreshing={services.isRefetching || sub.isRefetching}
      onRefresh={() => void refresh()}
    >
      <Text style={styles.lead}>{tr("Customers who need these services are sent to you. Tick to add, untick to remove.")}</Text>

      {s ? (
        <View style={styles.panel}>
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle} accessibilityRole="header">{tr("Monthly subscription")}</Text>
            <Text style={[styles.status, active ? styles.statusOn : styles.statusOff]}>{active ? tr("Active") : tr("Not paid")}</Text>
          </View>
          <View style={styles.stats}>
            <Stat value={`${count} of ${max}`} label={tr("services")} />
            <Stat value={`₹${active ? s.nextMonthFee : s.currentMonthlyFee}`} label={active ? tr("next month") : tr("to pay")} />
            <Stat value={active && s.expiryDate ? s.expiryDate : "—"} label={tr("paid until")} />
          </View>
          <Text style={styles.small}>
            ₹{s.extraCategoryFee}{tr("/month for each service after the first")}{" "}{s.includedCategories}{tr(", up to")}{" "}{max}.
            {active ? tr(" Adding a service now costs only the days left this month; one free swap per month. Removing gives no refund.") : ""}
          </Text>
          {active && s.canPayNow ? (
            <>
              <Button title={`Renew now – ₹${s.nextMonthFee}`} variant="secondary" loading={renew.isPending && renew.variables === "razorpay"} onPress={() => renew.mutate("razorpay")} />
              {!isProductionBuild ? (
                <Button title={tr("Mock renew – development")} variant="link" loading={renew.isPending && renew.variables === "mock"} onPress={() => renew.mutate("mock")} />
              ) : null}
            </>
          ) : null}
        </View>
      ) : null}

      <Text style={styles.section} accessibilityRole="header">{tr("Services you do")}</Text>
      {count === 0 ? <Banner tone="warning" text={tr("Add at least one service, otherwise you will not receive any jobs.")} /> : null}
      {full ? <Banner tone="info" text={`Maximum ${max} services. Remove one to add another.`} /> : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}
      {(categories.error ?? services.error ?? sub.error) ? (
        <Banner tone="error" text={(categories.error ?? services.error ?? sub.error)!.message} />
      ) : null}

      {count > 0 ? (
        <Button title={tr("My prices for these services")} variant="secondary" onPress={() => navigation.navigate("MyPrices")} />
      ) : null}

      <CategoryChecklist
        categories={leaves}
        selected={selected}
        onToggle={(c) => change.mutate(c)}
        disabledIds={full ? new Set(leaves.map((c) => c.categoryId)) : undefined}
        busyId={busyId}
      />
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  lead: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted, marginBottom: 14 },
  panel: { gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginBottom: 16 },
  panelHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  panelTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  status: { fontFamily: fonts.extrabold, fontSize: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  statusOn: { backgroundColor: c.successBg, color: c.success },
  statusOff: { backgroundColor: c.warningBg, color: c.warning },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: c.surfaceAlt },
  statValue: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: c.muted },
  section: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text, marginBottom: 4 }
}));
