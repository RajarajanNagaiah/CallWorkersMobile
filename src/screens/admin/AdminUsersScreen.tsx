import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { createAdminUser, getMainAdmin, listAdminUsers, makeMainAdmin, setAdminActive } from "../../api/admin";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { InfoTip } from "../../admin/InfoTip";
import type { ApiError } from "../../api/client";
import type { AdminOwner, AdminUser } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { ListBox, ListRow, Sheet } from "./adminKit";
import { tr } from "../../i18n";

/** Admin users: add (they log in with an OTP to their own mobile), activate, deactivate. */
export function AdminUsersScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const me = useAuthStore((s) => s.session?.userId);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const list = useQuery<AdminUser[], ApiError>({ queryKey: ["admin", "admins"], queryFn: listAdminUsers });
  const main = useQuery<AdminOwner | null, ApiError>({ queryKey: ["admin", "admins", "main"], queryFn: getMainAdmin });
  const iAmMain = !!main.data && main.data.userId === me;

  const add = useMutation<AdminUser, ApiError>({
    mutationFn: () => {
      describeNextChange({ setting: "Add admin", screen: "Admins", from: "—", to: `${name.trim()} · +91 ${mobile}`,
        impact: "This person can change every setting and see all customers and workers." });
      return createAdminUser(name, mobile);
    },
    onSuccess: (a) => {
      setNotice({ tone: "success", text: `${a.fullName ?? a.mobileNumber} added. They can log in with an OTP to +91 ${a.mobileNumber}.` });
      setAdding(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "admins"] });
    }
  });
  const toggle = useMutation<AdminUser | null, ApiError, AdminUser>({
    mutationFn: (a) => {
      describeNextChange({ setting: `Admin ${a.fullName ?? a.mobileNumber}`, screen: "Admins", from: a.isActive ? "Active" : "Off", to: a.isActive ? "Off" : "Active",
        impact: a.isActive ? "They are signed out of admin at once and cannot log in." : "They can log in to admin again.", destructive: a.isActive });
      return setAdminActive(a.userId, !a.isActive);
    },
    onMutate: () => setNotice(null),
    onSuccess: (a) => {
      if (!a) return;
      setNotice({ tone: "success", text: `${a.fullName ?? a.mobileNumber} ${a.isActive ? "activated" : "deactivated"}.` });
      void queryClient.invalidateQueries({ queryKey: ["admin", "admins"] });
    },
    onError: (e) => setNotice(isCancelledChange(e) ? null : { tone: "error", text: e.message })
  });
  const handOver = useMutation<AdminOwner, ApiError, AdminUser>({
    mutationFn: (a) => {
      describeNextChange({ setting: "Main admin", screen: "Admins", from: main.data?.fullName ?? main.data?.mobileNumber ?? "—", to: a.fullName ?? a.mobileNumber,
        impact: "Only the Main admin can hand this role on. You stay an admin.", destructive: true });
      return makeMainAdmin(a.userId);
    },
    onMutate: () => setNotice(null),
    onSuccess: (o) => {
      setNotice({ tone: "success", text: `${o.fullName ?? o.mobileNumber} is now the Main admin.` });
      void queryClient.invalidateQueries({ queryKey: ["admin", "admins"] });
    },
    onError: (e) => setNotice(isCancelledChange(e) ? null : { tone: "error", text: e.message })
  });

  if (list.isPending) return <Loading text={tr("Loading admins…")} />;
  const admins = [...(list.data ?? [])].sort((a, b) => Number(b.userId === me) - Number(a.userId === me) || Number(b.isActive) - Number(a.isActive));
  const validMobile = /^[6-9]\d{9}$/.test(mobile);

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}
      <ListBox>
        {admins.map((a, i) => (
          <ListRow
            key={a.userId}
            first={i === 0}
            title={a.fullName || tr("(no name)")}
            sub={`+91 ${a.mobileNumber} · ${a.isActive ? tr("active") : tr("deactivated")}`}
            right={
              <View style={styles.right}>
                {main.data?.userId === a.userId ? <Chip text={tr("MAIN ADMIN")} tone="warning" /> : null}
                {a.userId === me ? <Chip text={tr("You")} tone="info" /> : (
                  <View style={styles.actions}>
                    {iAmMain && a.isActive ? (
                      <Button title={tr("Make main")} variant="secondary" loading={handOver.isPending && handOver.variables?.userId === a.userId}
                        onPress={() => handOver.mutate(a)} style={styles.smallButton} />
                    ) : null}
                    <Button title={a.isActive ? tr("Deactivate") : tr("Activate")} variant={a.isActive ? "danger" : "secondary"}
                      loading={toggle.isPending && toggle.variables?.userId === a.userId}
                      onPress={() => toggle.mutate(a)} style={styles.smallButton} />
                  </View>
                )}
              </View>
            }
          />
        ))}
      </ListBox>
      <View style={styles.noteRow}>
        <Text style={[styles.note, styles.flex]}>
          {main.data ? `${tr("Main admin")}: ${main.data.fullName ?? main.data.mobileNumber}. ` : ""}{tr("A new admin logs in with an OTP to their own mobile. You cannot deactivate yourself or the last active admin.")}</Text>
        <InfoTip tip={{
          title: "Main admin",
          what: "One admin is the Main admin. They get a notification when another admin changes a setting.",
          when: "Hand it on when the person who runs MaasilV changes.",
          effect: "Only the Main admin can make someone else Main admin – with “Are you sure?” and a reason, like every change."
        }} />
      </View>
      <Button title={tr("+ Add admin")} onPress={() => { add.reset(); setName(""); setMobile(""); setAdding(true); }} />

      <Sheet visible={adding} onClose={() => setAdding(false)} title={tr("Add admin")} sub={tr("Give admin access only to people who run MaasilV.")}>
        {add.error ? <Banner tone="error" text={add.error.message} /> : null}
        <TextField label={tr("Full name")} value={name} onChangeText={setName} maxLength={150} />
        <TextField label={tr("Mobile number")} value={mobile} onChangeText={(v) => setMobile(v.replace(/\D/g, "").slice(-10))} keyboardType="phone-pad"
          maxLength={10} placeholder={tr("10 digits")} error={mobile && !validMobile ? "Enter a valid 10-digit Indian mobile number." : undefined} />
        <Button title={tr("Add admin")} loading={add.isPending} disabled={name.trim().length < 2 || !validMobile || add.isPending} onPress={() => add.mutate()} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setAdding(false)} />
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  smallButton: { minHeight: 40, height: 40, paddingHorizontal: 12 },
  right: { alignItems: "flex-end", gap: 6 },
  actions: { flexDirection: "row", gap: 6 },
  noteRow: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  flex: { flex: 1 }
}));
