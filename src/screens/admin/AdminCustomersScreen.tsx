import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { listCustomers } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminCustomerListItem, Paged } from "../../api/types";
import { Icon } from "../../components/brand";
import { HomeLayout } from "../../components/HomeLayout";
import { Banner, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip, fmtDate } from "./adminUi";
import { AdminTabBar, FilterTabs } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminCustomers">;
type Filter = "ALL" | "ACTIVE_BOOKING" | "BLOCKED";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE_BOOKING", label: "Active booking" },
  { key: "BLOCKED", label: "Blocked" }
];

/** Customers: search by name or mobile digits; mobile numbers are masked by the server. */
export function AdminCustomersScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("ALL");

  const list = useQuery<Paged<AdminCustomerListItem>, ApiError>({
    queryKey: ["admin", "customers", filter, search],
    queryFn: () => listCustomers({ filter, search })
  });

  return (
    <HomeLayout
      title={tr("Customers")}
      subtitle={list.data ? `${list.data.totalCount} ${filter === "ALL" ? tr("total") : tr("found")}` : null}
      avatarIcon={<Icon name="users" size={22} color={colors.onInverse} />}
      refreshing={list.isRefetching}
      onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["admin", "customers"] })}
      tabs={<AdminTabBar active="AdminCustomers" />}
    >
      <View style={styles.search}>
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          accessibilityLabel={tr("Search customers by name or mobile number")}
          style={styles.input}
          placeholder={tr("Name or mobile number")}
          placeholderTextColor={colors.muted}
          value={text}
          onChangeText={setText}
          returnKeyType="search"
          onSubmitEditing={() => setSearch(text.trim())}
        />
        {text ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Clear search")} hitSlop={10} onPress={() => { setText(""); setSearch(""); }}>
            <Icon name="close" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      <FilterTabs items={FILTERS} value={filter} onChange={setFilter} />

      {list.isPending ? <Loading text={tr("Loading customers…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.data?.items.length === 0 ? <Banner tone="info" text={tr("No customers here.")} /> : null}

      {list.data?.items.map((c) => (
        <Pressable
          key={c.customerId}
          accessibilityRole="button"
          onPress={() => navigation.navigate("AdminCustomer", { customerId: c.customerId })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{(c.fullName || "C").slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={styles.main}>
            <Text style={styles.name} numberOfLines={1}>{c.fullName || tr("(no name)")}</Text>
            <Text style={styles.meta} numberOfLines={1}>
              +91 {c.maskedMobile} · {c.bookings} {tr("booking")}{c.bookings === 1 ? "" : "s"} {tr("· since")}{" "}{fmtDate(c.joinedAt)}
            </Text>
          </View>
          {c.isBlocked ? <Chip text={tr("Blocked")} tone="error" /> : c.activeBookingStatus ? <Chip text={tr("Booking open")} tone="info" /> : null}
          <Icon name="chevronRight" size={18} color={colors.muted} />
        </Pressable>
      ))}
      {list.data && list.data.totalCount > list.data.items.length ? (
        <Text style={styles.note}>{tr("Showing the newest")}{" "}{list.data.items.length} {tr("of")}{" "}{list.data.totalCount}{tr(". Search to find others.")}</Text>
      ) : null}
    </HomeLayout>
  );
}

const useStyles = makeStyles((c) => ({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  input: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: c.text, paddingVertical: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    paddingLeft: 14,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  pressed: { opacity: 0.8 },
  avatar: { width: 42, height: 42, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.chipInk },
  main: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: 2 },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
