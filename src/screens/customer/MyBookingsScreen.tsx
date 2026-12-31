import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { listBookings } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, BookingListResponse } from "../../api/types";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { StarRow } from "../../components/rating";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import type { CustomerStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<CustomerStackParamList, "MyBookings">;

const PAGE_SIZE = 20;

/** Module 7: all my bookings, newest first. Tap one for details; completed jobs can be rated there. */
export function MyBookingsScreen({ navigation }: Props) {
  const styles = useStyles();
  const list = useInfiniteQuery<BookingListResponse, ApiError>({
    queryKey: ["bookings", "list"],
    queryFn: ({ pageParam }) => listBookings(pageParam as number, PAGE_SIZE),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.items.length === PAGE_SIZE ? last.page + 1 : undefined)
  });

  if (list.isPending) return <Loading text={tr("Loading your bookings…")} />;
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void list.refetch()}>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {items.length === 0 && !list.error ? (
        <View style={styles.empty}>
          <IconTile name="clock" size={64} iconSize={30} />
          <Text style={styles.emptyTitle}>{tr("No bookings yet")}</Text>
          <Text style={styles.emptyText}>{tr("Your bookings will show here after you find a worker.")}</Text>
        </View>
      ) : null}

      {items.map((b) => (
        <BookingRow key={b.bookingId} booking={b} onPress={() => navigation.navigate("BookingProgress", { bookingId: b.bookingId })}
          onAgain={() => navigation.navigate("SameWorker", { bookingId: b.bookingId })} />
      ))}

      {list.hasNextPage ? (
        <Button title={tr("Show older bookings")} variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : null}
    </Screen>
  );
}

function BookingRow({ booking: b, onPress, onAgain }: { booking: Booking; onPress: () => void; onAgain?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const status = statusChip(b.status);
  const canRate = b.allowedActions.includes("RATE");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${b.categoryName}, ${status.label}, ${fmtDateTime(b.createdAt)}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <IconTile name={serviceIcon(b.categoryName)} size={46} />
      <View style={styles.main}>
        <View style={styles.topLine}>
          <Text style={styles.name} numberOfLines={1}>{b.categoryName}</Text>
          <Text style={[styles.chip, { backgroundColor: colors[status.bg], color: colors[status.fg] }]}>{status.label}</Text>
        </View>
        <Text style={styles.meta} numberOfLines={1}>
          {fmtDateTime(b.createdAt)}{b.worker ? ` · ${b.worker.fullName}` : ""}
        </Text>
        {b.rating ? (
          <View style={styles.starLine}>
            <StarRow value={b.rating.stars} size={15} />
            {b.status === "COMPLETED" && b.worker && b.rating.stars >= 4 && onAgain ? (
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Same worker again")} onPress={onAgain} hitSlop={8}>
                <Text style={styles.again}>🔁 {tr("Same worker again")}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : canRate ? (
          <Text style={styles.rateNow}>{tr("★ Rate this job")}</Text>
        ) : null}
      </View>
      <Icon name="chevronRight" size={20} color={colors.muted} strokeWidth={2.2} />
    </Pressable>
  );
}

type Tone = { label: string; bg: "successBg" | "warningBg" | "errorBg" | "chipBg" | "surfaceAlt"; fg: "success" | "warning" | "danger" | "chipInk" | "muted" };
function statusChip(status: string): Tone {
  switch (status) {
    case "COMPLETED": return { label: "Completed", bg: "successBg", fg: "success" };
    case "SEARCHING": return { label: "Searching", bg: "chipBg", fg: "chipInk" };
    case "ASSIGNED": return { label: "In progress", bg: "chipBg", fg: "chipInk" };
    case "NO_WORKER_AVAILABLE": return { label: "No worker", bg: "warningBg", fg: "warning" };
    case "CANCELLED": return { label: "Cancelled", bg: "surfaceAlt", fg: "muted" };
    default: return { label: status, bg: "surfaceAlt", fg: "muted" };
  }
}

export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
};

const useStyles = makeStyles((c) => ({
  starLine: { flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  again: { fontFamily: fonts.extrabold, fontSize: 12, color: c.link },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 10
  },
  pressed: { backgroundColor: c.surfaceAlt },
  main: { flex: 1, minWidth: 0, gap: 4 },
  topLine: { flexDirection: "row", alignItems: "center", gap: 8 },
  name: { flex: 1, fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  chip: { fontFamily: fonts.extrabold, fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, overflow: "hidden" },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  rateNow: { fontFamily: fonts.extrabold, fontSize: 13, color: c.link },
  empty: { alignItems: "center", gap: 10, paddingVertical: 48 },
  emptyTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  emptyText: { fontFamily: fonts.regular, fontSize: 14, color: c.muted, textAlign: "center" }
}));
