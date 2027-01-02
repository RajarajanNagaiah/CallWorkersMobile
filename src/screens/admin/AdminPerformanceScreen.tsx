import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Text, View } from "react-native";

import { getPerformance, resetPerformance } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminPerformance } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { FilterTabs, fmtTime, ListBox, ListRow, StatTile } from "./adminKit";
import { tr } from "../../i18n";

type Sort = "p95" | "count" | "slow" | "errors";
const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`);

/** Admin: how fast each API is on the server (measured in memory since it started or since Reset). */
export function AdminPerformanceScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [sort, setSort] = useState<Sort>("p95");
  const perf = useQuery<AdminPerformance, ApiError>({ queryKey: ["admin", "performance", sort], queryFn: () => getPerformance(sort), refetchInterval: 30_000 });
  const reset = useMutation<void, ApiError, void>({
    mutationFn: resetPerformance,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["admin", "performance"] })
  });

  if (perf.isPending) return <Loading text={tr("Loading API speed…")} />;
  const d = perf.data;
  const slowTotal = d?.items.reduce((a, i) => a + i.slowCount, 0) ?? 0;
  const errorTotal = d?.items.reduce((a, i) => a + i.errorCount, 0) ?? 0;

  return (
    <Screen refreshing={perf.isRefetching} onRefresh={() => void perf.refetch()}>
      {perf.error ? <Banner tone="error" text={perf.error.message} /> : null}
      {d ? (
        <>
          <Text style={styles.intro}>
            {tr("Measured on server")}{" "}{d.server} {tr("since")}{" "}{fmtTime(new Date(d.since))}{tr(". p95 = 95 of 100 requests were at least this fast.")}</Text>
          <View style={styles.tiles}>
            <StatTile value={String(d.totalRequests)} label={tr("Requests")} />
            <StatTile value={String(slowTotal)} label={`Slower than ${ms(d.slowMs)}`} tone={slowTotal ? "warning" : "success"} />
            <StatTile value={String(errorTotal)} label={tr("Server errors")} tone={errorTotal ? "danger" : "success"} />
          </View>
          <FilterTabs<Sort>
            value={sort}
            onChange={setSort}
            items={[{ key: "p95", label: "Slowest" }, { key: "count", label: "Most used" }, { key: "slow", label: "Slow calls" }, { key: "errors", label: "Errors" }]}
          />
          {d.items.length === 0 ? <Banner tone="info" text={tr("No API calls measured yet.")} /> : (
            <ListBox>
              {d.items.map((i, n) => (
                <ListRow
                  key={i.route}
                  first={n === 0}
                  title={i.route}
                  sub={`avg ${ms(i.averageMs)} · max ${ms(i.maxMs)} · ${i.count}×${i.slowCount ? ` · ${i.slowCount} slow` : ""}${i.errorCount ? ` · ${i.errorCount} errors` : ""}`}
                  right={<Chip text={`p95 ${ms(i.p95Ms)}`} tone={i.p95Ms >= 1000 ? "error" : i.p95Ms >= 500 ? "warning" : "success"} />}
                />
              ))}
            </ListBox>
          )}
          <Button
            title={tr("Reset (measure again from now)")}
            variant="secondary"
            loading={reset.isPending}
            onPress={() => Alert.alert(tr("Reset API speed?"), tr("Counts start again from now. Use it after a fix goes live."), [
              { text: tr("Cancel"), style: "cancel" },
              { text: tr("Reset"), style: "destructive", onPress: () => reset.mutate() }
            ])}
          />
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  tiles: { flexDirection: "row", gap: 10 }
}));
