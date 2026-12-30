import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { getFeePolicy, getRevenue, getSubscriptionSummary, listExpiring, listPayments } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminPaymentItem, ExpiringWorker, FeePolicy, Paged, RevenueMonth, SubscriptionSummary } from "../../api/types";
import { Icon } from "../../components/brand";
import { HomeLayout } from "../../components/HomeLayout";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { AdminTabBar, fmtTime, ListBox, ListRow, SectionTitle, StatTile, rupees } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminMoney">;

/** Subscription money: this month's revenue, the last 6 months, payments and who expires soon (existing Phase 13 APIs). */
export function AdminMoneyScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const summary = useQuery<SubscriptionSummary, ApiError>({ queryKey: ["admin", "money", "summary"], queryFn: getSubscriptionSummary });
  const revenue = useQuery<RevenueMonth[], ApiError>({ queryKey: ["admin", "money", "revenue"], queryFn: getRevenue });
  const payments = useQuery<Paged<AdminPaymentItem>, ApiError>({ queryKey: ["admin", "money", "payments"], queryFn: listPayments });
  const expiring = useQuery<ExpiringWorker[], ApiError>({ queryKey: ["admin", "money", "expiring"], queryFn: () => listExpiring(3) });
  const fee = useQuery<FeePolicy, ApiError>({ queryKey: ["admin", "money", "fee"], queryFn: getFeePolicy });

  if (summary.isPending) return <Loading text={tr("Loading money…")} />;
  const s = summary.data;
  const months = [...(revenue.data ?? [])].sort((a, b) => a.month.localeCompare(b.month)).slice(-6);
  const max = Math.max(1, ...months.map((m) => m.net));
  const prev = months.length >= 2 ? months[months.length - 2].net : null;
  const change = s && prev ? Math.round(((s.netRevenue - prev) / prev) * 100) : null;
  const monthName = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
  const pending = (payments.data?.items ?? []).filter((p) => p.order.status === "CREATED").length;

  return (
    <HomeLayout
      title={tr("Money")}
      subtitle={s ? new Date(`${s.month}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" }) : null}
      avatarIcon={<Icon name="rupee" size={22} color={colors.onInverse} />}
      refreshing={summary.isRefetching}
      onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["admin", "money"] })}
      tabs={<AdminTabBar active="AdminMoney" />}
    >
      {summary.error ? <Banner tone="error" text={summary.error.message} /> : null}

      {s ? (
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <View>
              <Text style={styles.label}>{tr("Revenue this month")}</Text>
              <Text style={styles.big}>₹{Math.round(s.netRevenue).toLocaleString("en-IN")}</Text>
            </View>
            {change !== null ? <Chip text={`${change >= 0 ? "+" : ""}${change}% vs last month`} tone={change >= 0 ? "success" : "warning"} /> : null}
          </View>
          {months.length ? (
            <View
              style={styles.chart}
              accessible
              accessibilityLabel={`Monthly revenue: ${months.map((m) => `${monthName(m.month)} ${rupees(m.net)}`).join(", ")}`}
            >
              {months.map((m, i) => {
                const last = i === months.length - 1;
                return (
                  <View key={m.month} style={styles.barCol}>
                    <Text style={[styles.barValue, { color: last ? colors.link : colors.muted }]}>{last ? rupees(m.net) : ""}</Text>
                    <View style={[styles.bar, { height: Math.max(4, Math.round((m.net / max) * 96)), backgroundColor: last ? colors.accent : colors.border }]} />
                    <Text style={styles.barMonth}>{monthName(m.month)}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {s ? (
        <View style={styles.grid}>
          <StatTile value={String(s.activeWorkers)} label={tr("Active")} sub={tr("subscriptions")} tone="success" />
          <StatTile value={String(expiring.data?.length ?? "–")} label={tr("Expiring")} sub={tr("in 3 days")} tone="warning" />
          <StatTile value={String(pending)} label={tr("Pending")} sub={tr("payments")} tone="link" />
        </View>
      ) : null}

      <SectionTitle title={tr("Recent payments")} />
      {payments.error ? <Banner tone="warning" text={payments.error.message} /> : null}
      {payments.data?.items.length === 0 ? <Text style={styles.label}>{tr("No payments yet.")}</Text> : null}
      {payments.data?.items.length ? (
        <ListBox>
          {payments.data.items.map((p, i) => (
            <ListRow
              key={p.order.paymentOrderId}
              first={i === 0}
              title={p.workerName || tr("Worker")}
              sub={`${p.order.isRenewal ? tr("Renewal") : tr("New")} · ${fmtTime(new Date(p.order.createdAt))}${p.order.lastErrorReason ? ` · ${p.order.lastErrorReason}` : ""}`}
              right={
                <View style={styles.payRight}>
                  <Text style={styles.amount}>₹{Math.round(p.order.amount)}</Text>
                  {payChip(p.order.status)}
                </View>
              }
              onPress={() => navigation.navigate("AdminWorker", { workerId: p.workerId })}
            />
          ))}
        </ListBox>
      ) : null}

      {expiring.data?.length ? (
        <>
          <SectionTitle title={tr("Expiring soon")} />
          <ListBox>
            {expiring.data.map((w, i) => (
              <ListRow
                key={w.workerId}
                first={i === 0}
                title={w.workerName || tr("Worker")}
                sub={w.daysLeft === 0 ? tr("Expires today") : `${w.daysLeft} day${w.daysLeft === 1 ? "" : "s"} left · renews at ₹${Math.round(w.nextMonthFee)}`}
                onPress={() => navigation.navigate("AdminWorker", { workerId: w.workerId })}
              />
            ))}
          </ListBox>
        </>
      ) : null}

      {fee.data ? (
        <Pressable accessibilityRole="button" accessibilityHint="Opens fee settings" onPress={() => navigation.navigate("AdminFees")}
          style={({ pressed }) => [styles.fee, pressed && { opacity: 0.8 }]}>
          <Text style={styles.feeTitle}>{tr("Monthly fee ₹")}{Math.round(fee.data.monthlyFee)}</Text>
          <Text style={styles.label}>
            {fee.data.includedCategories} {tr("service included · +₹")}{Math.round(fee.data.extraCategoryFee)} {tr("each extra (max")}{" "}{fee.data.maxCategories})
          </Text>
          <Text style={styles.feeLink}>{tr("Change")}</Text>
        </Pressable>
      ) : null}
    </HomeLayout>
  );
}

const payChip = (status: string) =>
  status === "PAID" ? <Chip text={tr("Paid")} tone="success" /> : status === "FAILED" ? <Chip text={tr("Failed")} tone="error" />
    : status === "EXPIRED" ? <Chip text={tr("Expired")} tone="muted" /> : <Chip text={tr("Pending")} tone="warning" />;

const useStyles = makeStyles((c) => ({
  card: { gap: 12, padding: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardTop: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 8 },
  label: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  big: { fontFamily: fonts.extrabold, fontSize: 30, letterSpacing: -0.8, color: c.text },
  chart: { flexDirection: "row", alignItems: "flex-end", gap: 6, height: 136 },
  barCol: { flex: 1, alignItems: "center", gap: 6 },
  barValue: { fontFamily: fonts.extrabold, fontSize: 10 },
  bar: { width: 26, borderTopLeftRadius: 8, borderTopRightRadius: 8, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  barMonth: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  grid: { flexDirection: "row", gap: 8 },
  payRight: { alignItems: "flex-end", gap: 4 },
  amount: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  fee: { gap: 2, padding: 14, borderRadius: 18, backgroundColor: c.surfaceAlt },
  feeLink: { fontFamily: fonts.extrabold, fontSize: 13, color: c.link, marginTop: 4 },
  feeTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text }
}));
