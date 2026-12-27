import { useInfiniteQuery } from "@tanstack/react-query";
import { Text } from "react-native";

import { listActivity, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminActivityItem, Paged } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { fmtTime, ListBox, ListRow } from "./adminKit";

/** Activity log, newest first: who did what, and whether it worked. */
export function AdminActivityScreen() {
  const styles = useStyles();
  const list = useInfiniteQuery<Paged<AdminActivityItem>, ApiError>({
    queryKey: ["admin", "activity"],
    queryFn: ({ pageParam }) => listActivity(pageParam as number),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined)
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  if (list.isPending) return <Loading text="Loading activity…" />;
  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()}>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {items.length === 0 && !list.error ? <Banner tone="info" text="No activity yet." /> : null}
      {items.length ? (
        <ListBox>
          {items.map((a, i) => (
            <ListRow
              key={a.activityId}
              first={i === 0}
              title={a.action}
              sub={[
                fmtTime(parseServerTime(a.occurredAt)),
                `${a.actorRole.toLowerCase()}${a.actorName ? ` ${a.actorName}` : ""}`,
                a.bookingId ? `#${a.bookingId}` : null,
                a.resultCode
              ].filter(Boolean).join(" · ")}
              right={a.succeeded ? null : <Chip text={a.statusCode ? String(a.statusCode) : "Failed"} tone="error" />}
            />
          ))}
        </ListBox>
      ) : null}
      {list.hasNextPage ? (
        <Button title="Show older" variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : items.length ? <Text style={styles.end}>That’s all.</Text> : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  end: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
