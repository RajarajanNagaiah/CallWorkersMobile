import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text } from "react-native";

import { listDispatchBookings, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminBookingLogItem, Paged } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { bookingChip, FilterTabs, fmtTime, ListBox, ListRow } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminBookings">;
type Filter = "ALL" | "SEARCHING" | "ASSIGNED" | "COMPLETED" | "NO_WORKER_AVAILABLE" | "CANCELLED";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "SEARCHING", label: "Searching" },
  { key: "ASSIGNED", label: "In progress" },
  { key: "COMPLETED", label: "Completed" },
  { key: "NO_WORKER_AVAILABLE", label: "No worker" },
  { key: "CANCELLED", label: "Cancelled" }
];

/** Every booking, newest first (dispatch log API). Tap one for the rings and why each worker was or was not invited. */
export function AdminBookingsScreen({ navigation }: Props) {
  const styles = useStyles();
  const [filter, setFilter] = useState<Filter>("ALL");
  const list = useInfiniteQuery<Paged<AdminBookingLogItem>, ApiError>({
    queryKey: ["admin", "bookings", filter],
    queryFn: ({ pageParam }) => listDispatchBookings({ status: filter === "ALL" ? undefined : filter, page: pageParam as number }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined)
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()}>
      <FilterTabs items={FILTERS} value={filter} onChange={setFilter} />
      {list.isPending ? <Loading text={tr("Loading bookings…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.data && items.length === 0 ? <Banner tone="info" text={tr("No bookings here.")} /> : null}
      {items.length ? (
        <ListBox>
          {items.map((b, i) => (
            <ListRow
              key={b.bookingId}
              first={i === 0}
              title={`#${b.bookingId} · ${b.categoryName}`}
              sub={[fmtTime(parseServerTime(b.createdAt)), b.customerName, b.assignedWorkerName ? `→ ${b.assignedWorkerName}` : `${b.invitationsSent} invited`]
                .filter(Boolean).join(" · ")}
              right={bookingChip(b.bookingStatus)}
              onPress={() => navigation.navigate("AdminDispatch", { bookingId: b.bookingId })}
            />
          ))}
        </ListBox>
      ) : null}
      {list.hasNextPage ? (
        <Button title={tr("Show older")} variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : items.length ? <Text style={styles.end}>{tr("That’s all.")}</Text> : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  end: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
