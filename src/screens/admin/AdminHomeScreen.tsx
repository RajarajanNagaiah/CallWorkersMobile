import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { approveWorker, listWorkers } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminWorkerListItem, Paged } from "../../api/types";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Screen } from "../../components/Screen";
import { Banner, Button, Card, Loading, Subtitle, TextField, Title } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { unregisterForPush } from "../../notifications/push";
import { useAuthStore } from "../../store/authStore";
import { colors, radius, spacing } from "../../theme";
import { confirm, WorkerRow } from "./adminUi";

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
      <Button title="Approve" loading={approve.isPending && approve.variables?.workerId === w.workerId} onPress={() => approve.mutate(w)} />
    ) : null;

  const open = (w: AdminWorkerListItem) => navigation.navigate("AdminWorker", { workerId: w.workerId });

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ["admin"] })}>
      <Title>Admin</Title>
      <Subtitle>Signed in as +91 {session?.mobileNumber}</Subtitle>
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      <Card>
        <Text style={styles.cardTitle}>Approve by mobile number</Text>
        <TextField
          label="Worker's mobile number"
          keyboardType="number-pad"
          maxLength={10}
          value={mobile}
          onChangeText={(t) => setMobile(t.replace(/\D/g, ""))}
          onSubmitEditing={() => digits.length >= 4 && setSearched(digits)}
          hint="Full 10 digits, or the last few digits"
        />
        <Button title="Find worker" disabled={digits.length < 4} loading={quick.isFetching} onPress={() => setSearched(digits)} />
        {quick.error ? <Banner tone="error" text={quick.error.message} /> : null}
        {searched && quick.data ? (
          quick.data.items.length === 0 ? (
            <Banner tone="warning" text={`No worker found for "${searched}".`} />
          ) : (
            <View style={styles.results}>
              {quick.data.items.map((w) => (
                <WorkerRow key={w.workerId} w={w} onPress={() => open(w)} right={approveButton(w)} />
              ))}
            </View>
          )
        ) : null}
      </Card>

      <Text style={styles.section}>Workers</Text>
      <View style={styles.tabs}>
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
      </View>
      {list.isPending ? <Loading text="Loading workers…" /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {list.data?.items.length === 0 ? <Banner tone="info" text={filter === "PENDING" ? "No worker is waiting for approval. 🎉" : "No workers here."} /> : null}
      {list.data?.items.map((w) => (
        <WorkerRow key={w.workerId} w={w} onPress={() => open(w)} right={filter === "PENDING" ? approveButton(w) : null} />
      ))}
      {list.data && list.data.totalCount > list.data.items.length ? (
        <Subtitle>Showing the newest {list.data.items.length} of {list.data.totalCount}. Use the mobile search for others.</Subtitle>
      ) : null}

      <PushStatusBanner />
      <Button title="Server settings (development)" variant="link" onPress={() => navigation.navigate("ServerSettings")} />
      <Button title="Log out" variant="link" onPress={logout} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 17, fontWeight: "700", color: colors.text, marginBottom: spacing.sm },
  results: { marginTop: spacing.sm },
  section: { fontSize: 18, fontWeight: "700", color: colors.text, marginTop: spacing.lg, marginBottom: spacing.sm },
  tabs: { flexDirection: "row", flexWrap: "wrap", marginBottom: spacing.sm },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6,
    backgroundColor: colors.surface
  },
  tabOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  tabText: { fontSize: 14, color: colors.text, fontWeight: "600" },
  tabTextOn: { color: "#FFFFFF" }
});
