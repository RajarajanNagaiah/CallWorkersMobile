import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { listRatings } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminRatings } from "../../api/types";
import { StarRow } from "../../components/rating";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { FilterTabs, fmtTime } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminRatings">;
type Filter = "ALL" | "LOW" | "MID" | "HIGH";
const FILTERS: { key: Filter; label: string; q: { minStars?: number; maxStars?: number } }[] = [
  { key: "ALL", label: "All", q: {} },
  { key: "LOW", label: "★ 1–2", q: { maxStars: 2 } },
  { key: "MID", label: "★ 3", q: { minStars: 3, maxStars: 3 } },
  { key: "HIGH", label: "★ 4–5", q: { minStars: 4 } }
];

/** All ratings with the overall average; low ratings get a red edge. Tap opens the booking's dispatch log. */
export function AdminRatingsScreen({ navigation }: Props) {
  const styles = useStyles();
  const [filter, setFilter] = useState<Filter>("ALL");
  const f = FILTERS.find((x) => x.key === filter)!;
  const list = useQuery<AdminRatings, ApiError>({ queryKey: ["admin", "ratings", filter], queryFn: () => listRatings(f.q) });

  if (list.isPending && !list.data) return <Loading text={tr("Loading ratings…")} />;
  const s = list.data?.summary;
  const dist = s ? [s.fiveStar, s.fourStar, s.threeStar, s.twoStar, s.oneStar] : [];

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {s ? (
        <View style={styles.card}>
          <View style={styles.avgBox}>
            <Text style={styles.avg}>{s.average != null ? s.average.toFixed(1) : "—"}</Text>
            <StarRow value={Math.round(s.average ?? 0)} size={14} />
            <Text style={styles.muted}>{s.total} {tr("rating")}{s.total === 1 ? "" : "s"}</Text>
          </View>
          <View style={styles.bars}>
            {dist.map((n, i) => (
              <View key={i} style={styles.barRow} accessible accessibilityLabel={`${5 - i} stars: ${n}`}>
                <Text style={styles.barLabel}>{5 - i}★</Text>
                <View style={styles.track}><View style={[styles.fill, { width: `${s.total ? (n / s.total) * 100 : 0}%` }]} /></View>
                <Text style={styles.barCount}>{n}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <FilterTabs items={FILTERS} value={filter} onChange={setFilter} />

      {list.data?.items.length === 0 ? <Banner tone="info" text={tr("No ratings here.")} /> : null}
      {list.data?.items.map((r) => (
        <Pressable
          key={r.ratingId}
          accessibilityRole="button"
          disabled={!r.bookingId}
          onPress={() => r.bookingId && navigation.navigate("AdminDispatch", { bookingId: r.bookingId })}
          style={({ pressed }) => [styles.item, r.stars <= 2 && styles.low, pressed && styles.pressed]}
        >
          <View style={styles.itemTop}>
            <StarRow value={r.stars} size={15} />
            <Text style={styles.muted}>{fmtTime(new Date(r.createdAt))}</Text>
          </View>
          {r.comment ? <Text style={styles.comment}>{r.comment}</Text> : null}
          <Text style={styles.muted}>
            {r.workerName || tr("Worker")} ({r.categoryName}{tr(") · rated by")}{" "}{r.customerName || tr("customer")}{r.bookingId ? ` · #${r.bookingId}` : ""}
          </Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  card: { flexDirection: "row", gap: 16, alignItems: "center", padding: 14, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  avgBox: { alignItems: "center", gap: 2 },
  avg: { fontFamily: fonts.extrabold, fontSize: 36, letterSpacing: -1, color: c.text },
  muted: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  bars: { flex: 1, gap: 4 },
  barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  barLabel: { width: 22, fontFamily: fonts.extrabold, fontSize: 12, color: c.text },
  track: { flex: 1, height: 8, borderRadius: 999, backgroundColor: c.surfaceAlt, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: c.accent },
  barCount: { width: 28, textAlign: "right", fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  item: { gap: 6, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  low: { borderLeftWidth: 4, borderLeftColor: c.danger },
  pressed: { opacity: 0.8 },
  itemTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  comment: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text }
}));
