import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { listSafetyIncidents } from "../../api/safety";
import type { AdminSafetyItem, Paged } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { FilterTabs, fmtTime } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminSafety">;
type Filter = "UNRESOLVED" | "RESOLVED" | "ALL";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "UNRESOLVED", label: "Open" },
  { key: "RESOLVED", label: "Resolved" },
  { key: "ALL", label: "All" }
];

/** SOS incidents: open ones first. Updates live when someone presses SOS. */
export function AdminSafetyScreen({ navigation }: Props) {
  const styles = useStyles();
  const [filter, setFilter] = useState<Filter>("UNRESOLVED");
  const list = useQuery<Paged<AdminSafetyItem>, ApiError>({
    queryKey: ["admin", "safety", filter],
    queryFn: () => listSafetyIncidents(filter),
    refetchInterval: 30_000
  });
  useServerEvent("SafetyAlert", () => void list.refetch());

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      <FilterTabs items={FILTERS} value={filter} onChange={setFilter} />
      {list.isPending ? <Loading text={tr("Loading SOS alerts…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.data?.items.length === 0 ? <Banner tone="success" text={filter === "UNRESOLVED" ? tr("No open SOS alerts.") : tr("Nothing here.")} /> : null}
      {list.data?.items.map((i) => (
        <Pressable
          key={i.incidentId}
          accessibilityRole="button"
          onPress={() => navigation.navigate("AdminSos", { incidentId: i.incidentId })}
          style={({ pressed }) => [styles.row, i.status === "OPEN" && styles.open, pressed && styles.pressed]}
        >
          <View style={styles.top}>
            <Text style={styles.title} numberOfLines={1}>{tr("SOS #")}{i.incidentId} {tr("· booking #")}{i.bookingId}</Text>
            {statusChip(i.status)}
          </View>
          <Text style={styles.meta}>
            {i.raisedByRole === "WORKER" ? tr("Worker") : tr("Customer")}{i.raisedByName ? ` ${i.raisedByName}` : ""} · {i.categoryName}
            {i.pressCount > 1 ? ` · pressed ${i.pressCount}×` : ""}
          </Text>
          <Text style={styles.meta}>{fmtTime(new Date(i.createdAt))}</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

export const statusChip = (s: string) =>
  s === "OPEN" ? <Chip text={tr("Open")} tone="error" /> : s === "ACKNOWLEDGED" ? <Chip text={tr("Handling")} tone="warning" /> : <Chip text={tr("Resolved")} tone="success" />;

const useStyles = makeStyles((c) => ({
  row: { gap: 4, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  open: { borderLeftWidth: 5, borderLeftColor: "#D62828" },
  pressed: { opacity: 0.8 },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { flex: 1, fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted }
}));
