import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text } from "react-native";

import { createAdminUser, listAdminUsers, setAdminActive } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminUser } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles } from "../../theme";
import { Chip, confirm } from "./adminUi";
import { ListBox, ListRow, Sheet } from "./adminKit";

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

  const add = useMutation<AdminUser, ApiError>({
    mutationFn: () => createAdminUser(name, mobile),
    onSuccess: (a) => {
      setNotice({ tone: "success", text: `${a.fullName ?? a.mobileNumber} added. They can log in with an OTP to +91 ${a.mobileNumber}.` });
      setAdding(false);
      void queryClient.invalidateQueries({ queryKey: ["admin", "admins"] });
    }
  });
  const toggle = useMutation<AdminUser | null, ApiError, AdminUser>({
    mutationFn: async (a) => {
      if (a.isActive && !(await confirm(`Deactivate ${a.fullName ?? a.mobileNumber}?`, "They are signed out of admin at once and cannot log in.", "Deactivate"))) return null;
      return setAdminActive(a.userId, !a.isActive);
    },
    onMutate: () => setNotice(null),
    onSuccess: (a) => {
      if (!a) return;
      setNotice({ tone: "success", text: `${a.fullName ?? a.mobileNumber} ${a.isActive ? "activated" : "deactivated"}.` });
      void queryClient.invalidateQueries({ queryKey: ["admin", "admins"] });
    },
    onError: (e) => setNotice({ tone: "error", text: e.message })
  });

  if (list.isPending) return <Loading text="Loading admins…" />;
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
            title={a.fullName || "(no name)"}
            sub={`+91 ${a.mobileNumber} · ${a.isActive ? "active" : "deactivated"}`}
            right={
              a.userId === me ? <Chip text="You" tone="info" /> : (
                <Button title={a.isActive ? "Deactivate" : "Activate"} variant={a.isActive ? "danger" : "secondary"}
                  loading={toggle.isPending && toggle.variables?.userId === a.userId}
                  onPress={() => toggle.mutate(a)} style={styles.smallButton} />
              )
            }
          />
        ))}
      </ListBox>
      <Text style={styles.note}>A new admin logs in with an OTP to their own mobile. You cannot deactivate yourself or the last active admin.</Text>
      <Button title="+ Add admin" onPress={() => { add.reset(); setName(""); setMobile(""); setAdding(true); }} />

      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add admin" sub="Give admin access only to people who run MaasilV.">
        {add.error ? <Banner tone="error" text={add.error.message} /> : null}
        <TextField label="Full name" value={name} onChangeText={setName} maxLength={150} />
        <TextField label="Mobile number" value={mobile} onChangeText={(v) => setMobile(v.replace(/\D/g, "").slice(-10))} keyboardType="phone-pad"
          maxLength={10} placeholder="10 digits" error={mobile && !validMobile ? "Enter a valid 10-digit Indian mobile number." : undefined} />
        <Button title="Add admin" loading={add.isPending} disabled={name.trim().length < 2 || !validMobile || add.isPending} onPress={() => add.mutate()} />
        <Button title="Cancel" variant="link" onPress={() => setAdding(false)} />
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  smallButton: { minHeight: 40, height: 40, paddingHorizontal: 12 }
}));
