import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { getWorkerProfile, updateWorkerProfile } from "../../api/profile";
import type { WorkerJob, WorkerProfile } from "../../api/types";
import { listJobs } from "../../api/worker";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "../admin/adminUi";
import { JOBS_KEY } from "./JobHistoryScreen";
import { tr } from "../../i18n";

/** Worker "My profile": name, experience, about. The mobile number is fixed (support changes it). */
export function WorkerProfileScreen() {
  const queryClient = useQueryClient();
  const profile = useQuery<WorkerProfile, ApiError>({ queryKey: ["worker", "profile"], queryFn: getWorkerProfile });

  if (profile.isPending) return <Loading text={tr("Loading profile…")} />;
  if (!profile.data) return <Screen><Banner tone="error" text={profile.error?.message ?? tr("Profile not found.")} /></Screen>;
  // Keyed by the loaded profile, so the form starts from the saved values (no copying in an effect).
  return <ProfileForm key={profile.dataUpdatedAt} p={profile.data} onSaved={(saved) => queryClient.setQueryData(["worker", "profile"], saved)} />;
}

function ProfileForm({ p, onSaved }: { p: WorkerProfile; onSaved: (p: WorkerProfile) => void }) {
  const styles = useStyles();
  const [name, setName] = useState(p.fullName ?? "");
  const [years, setYears] = useState(p.experienceYears != null ? String(p.experienceYears) : "");
  const [about, setAbout] = useState(p.about ?? "");
  const [saved, setSaved] = useState(false);
  const jobs = useQuery<WorkerJob[], ApiError>({ queryKey: JOBS_KEY, queryFn: () => listJobs(50) });

  const save = useMutation<WorkerProfile, ApiError>({
    mutationFn: () => updateWorkerProfile({
      fullName: name.trim(),
      experienceYears: years.trim() === "" ? null : Number(years),
      about: about.trim() || null,
      profileImageUrl: p.profileImageUrl
    }),
    onMutate: () => setSaved(false),
    onSuccess: (r) => {
      setSaved(true);
      onSaved(r);
    }
  });

  const yearsNum = years.trim() === "" ? 0 : Number(years);
  const yearsOk = years.trim() === "" || (!Number.isNaN(yearsNum) && yearsNum >= 0 && yearsNum <= 99.9);
  const changed = name.trim() !== (p.fullName ?? "") || years !== (p.experienceYears != null ? String(p.experienceYears) : "") || about.trim() !== (p.about ?? "");
  const rated = (jobs.data ?? []).filter((j) => j.rating);
  const avg = rated.length ? rated.reduce((s, j) => s + j.rating!.stars, 0) / rated.length : null;

  return (
    <Screen>
      <View style={styles.head}>
        <View style={styles.avatar}><Text style={styles.avatarText}>{(name || p.fullName || "W").slice(0, 1).toUpperCase()}</Text></View>
        <View style={styles.headText}>
          <Text style={styles.name} accessibilityRole="header">{p.fullName || tr("Worker")}</Text>
          <Text style={styles.meta}>+91 {p.mobileNumber}{avg != null ? ` · ★ ${avg.toFixed(1)}` : ""}</Text>
          <View style={styles.chips}>
            {p.isApproved ? <Chip text={tr("Approved")} tone="success" /> : <Chip text={p.verificationStatus === "REJECTED" ? tr("Rejected") : tr("Waiting for approval")} tone="warning" />}
          </View>
        </View>
      </View>

      {save.error ? <Banner tone="error" text={save.error.message} /> : null}
      {saved && !changed ? <Banner tone="success" text={tr("Profile saved.")} /> : null}

      <TextField label={tr("Full name")} value={name} onChangeText={setName} maxLength={150} autoComplete="name"
        error={name.trim().length > 0 && name.trim().length < 2 ? "At least 2 letters." : undefined} />
      <TextField label={tr("Experience (years)")} value={years} onChangeText={(v) => setYears(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" maxLength={4}
        error={!yearsOk ? "0 to 99.9 years." : undefined} />
      <TextField label={tr("About you")} value={about} onChangeText={setAbout} multiline tamil maxLength={1000}
        hint={`Customers see this after you accept a job. ${about.length}/1000`} style={styles.about} />
      <TextField label={tr("Mobile number")} value={`+91 ${p.mobileNumber}`} editable={false} hint={tr("To change the number, contact MaasilV support.")} />

      <Button title={tr("Save profile")} loading={save.isPending} disabled={!changed || name.trim().length < 2 || !yearsOk || save.isPending}
        onPress={() => save.mutate()} />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: 14 },
  avatar: { width: 64, height: 64, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 26, color: c.chipInk },
  headText: { flex: 1, minWidth: 0 },
  name: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  chips: { flexDirection: "row", marginTop: 6 },
  about: { minHeight: 110, textAlignVertical: "top" }
}));
