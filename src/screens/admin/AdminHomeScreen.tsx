import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { approveWorker, listWorkers } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminWorkerListItem, Paged } from "../../api/types";
import { Icon } from "../../components/brand";
import { HomeLayout, LogoutButton } from "../../components/HomeLayout";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Banner, Button, Loading } from "../../components/ui";
import { isProductionBuild } from "../../config/env";
import type { AdminStackParamList } from "../../navigation/types";
import { unregisterForPush } from "../../notifications/push";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { ApproveButton, confirm, WorkerRow } from "./adminUi";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminHome">;

const FILTERS = [
  { key: "PENDING", label: "Waiting", q: { verificationStatus: "PENDING" } },
  { key: "VERIFIED", label: "Approved", q: { verificationStatus: "VERIFIED" } },
  { key: "REJECTED", label: "Rejected", q: { verificationStatus: "REJECTED" } },
  { key: "SUSPENDED", label: "Suspended", q: { isSuspended: true } },
  { key: "ALL", label: "All", q: {} }
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

/**
 * Admin home: approve a worker straight from their mobile number, or work through the "waiting" list.
 * Every decision is saved on the server (WorkerVerificationHistory) with this admin's id.
 */
export function AdminHomeScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const session = useAuthStore((s) => s.session);
  const signOut = useAuthStore((s) => s.signOut);
  const [mobile, setMobile] = useState("");
  const [searched, setSearched] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("PENDING");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const digits = mobile.replace(/\D/g, "");
  const quick = useQuery<Paged<AdminWorkerListItem>, ApiError>({
    queryKey: ["admin", "workers", "search", searched],
    queryFn: () => listWorkers({ search: searched ?? "" }),
    enabled: !!searched
  });
  const f = FILTERS.find((x) => x.key === filter)!;
  const list = useQuery<Paged<AdminWorkerListItem>, ApiError>({
    queryKey: ["admin", "workers", "list", filter],
    queryFn: () => listWorkers(f.q)
  });

  const approve = useMutation<string | null, ApiError, AdminWorkerListItem>({
    mutationFn: async (w) => {
      const ok = await confirm(`Approve ${w.fullName || w.mobileNumber}?`, `+91 ${w.mobileNumber}\nThe worker can start receiving jobs once the subscription is paid.`, "Approve");
      if (!ok) return null;
      await approveWorker(w.workerId);
      return `${w.fullName || w.mobileNumber} approved.`;
    },
    onMutate: () => setNotice(null),
    onSuccess: (t) => t && setNotice({ tone: "success", text: t }),
    onError: (e) => setNotice({ tone: "error", text: e.message }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin"] })
  });

  // Sign out at once; the push unregister finishes in the background (it already has the token).
  const logout = () => {
    void unregisterForPush();
    queryClient.clear();
    signOut();
  };

  const approveButton = (w: AdminWorkerListItem) =>
    !w.isApproved && !w.isSuspended ? (
      <ApproveButton loading={approve.isPending && approve.variables?.workerId === w.workerId} onPress={() => approve.mutate(w)} />
    ) : null;

  const open = (w: AdminWorkerListItem) => navigation.navigate("AdminWorker", { workerId: w.workerId });

  return (
    <HomeLayout
      title="MaasilV Admin"
      subtitle={session?.mobileNumber ? `+91 ${session.mobileNumber}` : null}
      avatarIcon={<Icon name="shield" size={22} color={colors.onInverse} />}
      refreshing={list.isRefetching}
      onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["admin"] })}
      footer={
        <>
          {!isProductionBuild ? (
            <Button title="Server settings (development)" variant="link" onPress={() => navigation.navigate("ServerSettings")} />
          ) : null}
          <LogoutButton onPress={logout} />
        </>
      }
    >
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      <View style={styles.quick}>
        <Text style={styles.quickTitle} nativeID="quickLabel">Quick approve by mobile number</Text>
        <View style={styles.quickRow}>
          <View style={styles.inputBox}>
            <Text style={styles.prefix}>+91</Text>
            <TextInput
              accessibilityLabel="Worker's mobile number"
              accessibilityLabelledBy="quickLabel"
              style={styles.input}
              keyboardType="number-pad"
              maxLength={10}
              placeholder="Full number or last digits"
              placeholderTextColor={colors.muted}
              value={mobile}
              onChangeText={(t) => setMobile(t.replace(/\D/g, ""))}
              onSubmitEditing={() => digits.length >= 4 && setSearched(digits)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: digits.length < 4, busy: quick.isFetching }}
            disabled={digits.length < 4 || quick.isFetching}
            onPress={() => setSearched(digits)}
            style={({ pressed }) => [styles.find, digits.length < 4 && styles.dim, pressed && styles.pressed]}
          >
            <Text style={styles.findText}>{quick.isFetching ? "…" : "Find"}</Text>
          </Pressable>
        </View>
        {quick.error ? <Banner tone="error" text={quick.error.message} /> : null}
        {searched && quick.data ? (
          quick.data.items.length === 0 ? (
            <Banner tone="warning" text={`No worker found for "${searched}".`} />
          ) : (
            <View>
              {quick.data.items.map((w) => (
                <WorkerRow key={w.workerId} w={w} onPress={() => open(w)} right={approveButton(w)} />
              ))}
            </View>
          )
        ) : null}
      </View>

      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
          {FILTERS.map((x) => (
            <Pressable
              key={x.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === x.key }}
              onPress={() => setFilter(x.key)}
              style={[styles.tab, filter === x.key && styles.tabOn]}
            >
              <Text style={[styles.tabText, filter === x.key && styles.tabTextOn]}>
                {x.label}
                {filter === x.key && list.data ? ` (${list.data.totalCount})` : ""}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <View>
        {list.isPending ? <Loading text="Loading workers…" /> : null}
        {list.error ? <Banner tone="error" text={list.error.message} /> : null}
        {list.data?.items.length === 0 ? <Banner tone="info" text={filter === "PENDING" ? "No worker is waiting for approval. 🎉" : "No workers here."} /> : null}
        {list.data?.items.map((w) => (
          <WorkerRow key={w.workerId} w={w} onPress={() => open(w)} right={filter === "PENDING" ? approveButton(w) : null} />
        ))}
        {list.data && list.data.totalCount > list.data.items.length ? (
          <Text style={styles.more}>Showing the newest {list.data.items.length} of {list.data.totalCount}. Use the mobile search for others.</Text>
        ) : null}
      </View>

      <PushStatusBanner />
    </HomeLayout>
  );
}

const useStyles = makeStyles((c) => ({
  pressed: { opacity: 0.85 },
  dim: { opacity: 0.5 },
  quick: { gap: 10, padding: 14, borderRadius: 22, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  quickTitle: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  quickRow: { flexDirection: "row", gap: 8 },
  inputBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 50,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: c.surface,
    borderWidth: 1.5,
    borderColor: c.border
  },
  prefix: { fontFamily: fonts.bold, fontSize: 15, color: c.muted },
  input: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, color: c.text, paddingVertical: 0 },
  find: { height: 50, paddingHorizontal: 18, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.inverse },
  findText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.onInverse },
  tabs: { gap: 8, paddingRight: 8 },
  tab: {
    height: 38,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface
  },
  tabOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  tabText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.muted },
  tabTextOn: { color: c.onInverse },
  more: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
