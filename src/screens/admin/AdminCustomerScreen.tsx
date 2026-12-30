import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from "react-native";

import { blockCustomer, getAdminCustomer, unblockCustomer } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminCustomerDetail } from "../../api/types";
import { Icon } from "../../components/brand";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip, confirm, fmtDate } from "./adminUi";
import { bookingChip, fmtTime, ListBox, ListRow, SectionTitle } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminCustomer">;

/** One customer: counts, recent bookings, block / unblock (block is refused while a booking is open). */
export function AdminCustomerScreen({ route, navigation }: Props) {
  const { customerId } = route.params;
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const detail = useQuery<AdminCustomerDetail, ApiError>({
    queryKey: ["admin", "customers", "detail", customerId],
    queryFn: () => getAdminCustomer(customerId)
  });

  const change = useMutation<string | null, ApiError, "block" | "unblock">({
    mutationFn: async (kind) => {
      if (kind === "block") {
        await blockCustomer(customerId, reason);
        return "Customer blocked. They cannot log in or book until unblocked.";
      }
      const ok = await confirm("Unblock this customer?", "They can log in and book again.", "Unblock");
      if (!ok) return null;
      await unblockCustomer(customerId);
      return "Customer unblocked.";
    },
    onMutate: () => setNotice(null),
    onSuccess: (t) => {
      setSheet(false);
      setReason("");
      if (t) setNotice({ tone: "success", text: t });
    },
    onError: (e) => setNotice({ tone: "error", text: e.message }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["admin", "customers"] })
  });

  if (detail.isPending) return <Loading text={tr("Loading customer…")} />;
  if (detail.error || !detail.data) return <Screen><Banner tone="error" text={detail.error?.message ?? tr("Not found.")} /></Screen>;
  const c = detail.data;

  return (
    <Screen refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      <View style={styles.head}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{(c.fullName || "C").slice(0, 1).toUpperCase()}</Text></View>
        <View style={styles.headText}>
          <Text style={styles.name} accessibilityRole="header">{c.fullName || tr("(no name)")}</Text>
          <Text style={styles.meta}>+91 {c.maskedMobile} {tr("· joined")}{" "}{fmtDate(c.joinedAt)}</Text>
          <View style={styles.chipRow}>{c.isBlocked ? <Chip text={tr("Blocked")} tone="error" /> : <Chip text={tr("Active")} tone="success" />}</View>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat value={c.bookings} label={tr("Bookings")} />
        <Stat value={c.completed} label={tr("Completed")} />
        <Stat value={c.cancelled + c.noWorkerAvailable} label={tr("Not done")} />
      </View>

      <SectionTitle title={tr("Recent bookings")} />
      {c.recentBookings.length === 0 ? <Text style={styles.meta}>{tr("No bookings yet.")}</Text> : (
        <ListBox>
          {c.recentBookings.map((b, i) => (
            <ListRow
              key={b.bookingId}
              first={i === 0}
              title={`#${b.bookingId} · ${b.categoryName}`}
              sub={[fmtTime(new Date(b.createdAt)), b.workerName, b.stars ? `★ ${b.stars}` : null].filter(Boolean).join(" · ")}
              right={bookingChip(b.status)}
              onPress={() => navigation.navigate("AdminDispatch", { bookingId: b.bookingId })}
            />
          ))}
        </ListBox>
      )}

      {c.isBlocked ? (
        <Button title={tr("Unblock customer")} variant="secondary" loading={change.isPending} onPress={() => change.mutate("unblock")} />
      ) : (
        <View style={styles.blockBox}>
          {!c.canBlock ? (
            <View style={styles.lockRow}>
              <Icon name="lock" size={16} color={colors.muted} />
              <Text style={styles.meta}>{tr("Blocking is not allowed while a booking is open (#")}{c.activeBookingId}).</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !c.canBlock }}
            disabled={!c.canBlock}
            onPress={() => setSheet(true)}
            style={({ pressed }) => [styles.block, !c.canBlock && styles.dim, pressed && styles.pressed]}
          >
            <Text style={styles.blockText}>{tr("Block customer")}</Text>
          </Pressable>
        </View>
      )}

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <Text style={styles.sheetTitle} accessibilityRole="header">{tr("Block")}{" "}{c.fullName || tr("this customer")}?</Text>
            <Text style={styles.meta}>{tr("They will be logged out of bookings at once and cannot log in. The reason is saved in the activity log.")}</Text>
            <TextInput
              accessibilityLabel={tr("Reason for blocking")}
              style={styles.reason}
              placeholder={tr("Reason (required)")}
              placeholderTextColor={colors.muted}
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={500}
            />
            <Button title={tr("Block customer")} loading={change.isPending} disabled={reason.trim().length < 3} onPress={() => change.mutate("block")} />
            <Button title={tr("Cancel")} variant="link" onPress={() => setSheet(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 60, height: 60, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 24, color: c.chipInk },
  headText: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.4, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, flexShrink: 1 },
  chipRow: { flexDirection: "row", marginTop: 6 },
  stats: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt, alignItems: "center" },
  statValue: { fontFamily: fonts.extrabold, fontSize: 22, color: c.text },
  statLabel: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  blockBox: { gap: 8, marginTop: 8 },
  lockRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  block: { height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.border },
  blockText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.danger },
  dim: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { gap: 12, padding: 20, paddingBottom: 32, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.surface },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  reason: {
    minHeight: 96,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surfaceAlt,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.text,
    textAlignVertical: "top"
  }
}));
