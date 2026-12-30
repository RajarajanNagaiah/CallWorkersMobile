import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import type { ApiError } from "../../api/client";
import { acknowledgeSafetyIncident, getSafetyIncident, resolveSafetyIncident } from "../../api/safety";
import type { AdminSafetyDetail, SafetyPerson } from "../../api/types";
import { Icon } from "../../components/brand";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import type { AdminStackParamList } from "../../navigation/types";
import { useServerEvent } from "../../realtime/useRealtime";
import { fonts, makeStyles, useTheme } from "../../theme";
import { fmtTime, SectionTitle } from "./adminKit";
import { statusChip } from "./AdminSafetyScreen";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminSos">;

/**
 * One SOS: who pressed it, both people with a Call button, the position at the press and the service location.
 * "I'm handling it" tells the other admins (and the person's app shows "Seen by MaasilV"); Resolve needs a note.
 */
export function AdminSosScreen({ route, navigation }: Props) {
  const { incidentId } = route.params;
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [sheet, setSheet] = useState(false);
  const [note, setNote] = useState("");

  const key = ["admin", "safety", "detail", incidentId];
  const detail = useQuery<AdminSafetyDetail, ApiError>({ queryKey: key, queryFn: () => getSafetyIncident(incidentId), refetchInterval: 20_000 });
  useServerEvent<{ incidentId?: number }>("SafetyAlert", (e) => {
    if (e?.incidentId === incidentId) void detail.refetch();
  });

  const done = (d: AdminSafetyDetail) => {
    queryClient.setQueryData(key, d);
    void queryClient.invalidateQueries({ queryKey: ["admin", "safety"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "dashboard"] });
  };
  const ack = useMutation<AdminSafetyDetail, ApiError>({ mutationFn: () => acknowledgeSafetyIncident(incidentId), onSuccess: done });
  const resolve = useMutation<AdminSafetyDetail, ApiError>({
    mutationFn: () => resolveSafetyIncident(incidentId, note),
    onSuccess: (d) => {
      done(d);
      setSheet(false);
    }
  });

  if (detail.isPending) return <Loading text={tr("Loading SOS…")} />;
  if (detail.error || !detail.data) return <Screen><Banner tone="error" text={detail.error?.message ?? tr("Not found.")} /></Screen>;
  const d = detail.data;
  const pin = d.latitude != null && d.longitude != null ? { latitude: d.latitude, longitude: d.longitude } : null;
  const service = { latitude: d.serviceLatitude, longitude: d.serviceLongitude };
  const center = pin ?? service;
  const openMaps = (p: { latitude: number; longitude: number }) =>
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${p.latitude},${p.longitude}`);
  const error = ack.error?.message ?? resolve.error?.message;

  return (
    <Screen refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
      <View style={[styles.banner, d.status !== "OPEN" && styles.bannerCalm]}>
        <Text style={styles.bannerSos}>SOS</Text>
        <View style={styles.flex}>
          <Text style={styles.bannerTitle}>
            {d.raisedByRole === "WORKER" ? tr("Worker") : tr("Customer")} {tr("pressed SOS")}{d.pressCount > 1 ? ` · ${d.pressCount} times` : ""}
          </Text>
          <Text style={styles.bannerText}>{fmtTime(new Date(d.createdAt))} {tr("· booking #")}{d.bookingId} · {d.categoryName}</Text>
        </View>
        {statusChip(d.status)}
      </View>
      {d.note ? <Text style={styles.note}>“{d.note}”</Text> : null}
      {error ? <Banner tone="error" text={error} /> : null}

      <View style={styles.box}>
        <PersonRow label={`${d.raisedByRole === "CUSTOMER" ? tr("Pressed by · ") : ""}Customer`} p={d.customer} first />
        {d.worker ? <PersonRow label={`${d.raisedByRole === "WORKER" ? tr("Pressed by · ") : ""}Worker`} p={d.worker} /> : null}
      </View>

      <SectionTitle title={pin ? tr("Position at SOS") : tr("Service location")} />
      {mapsEnabled ? (
        <View style={styles.mapBox}>
          <MapView
            style={StyleSheet.absoluteFill}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{ ...center, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
            toolbarEnabled={false}
          >
            {pin ? <Marker coordinate={pin} title={tr("Position at SOS")} pinColor="#D62828" /> : null}
            <Marker coordinate={service} title={tr("Service location")} pinColor="#FF8A3D" />
          </MapView>
        </View>
      ) : null}
      <Text style={styles.small}>
        {pin
          ? `Taken at the press${d.accuracyMeters ? ` · ±${Math.round(d.accuracyMeters)} m` : ""}${d.locationCapturedAt ? ` · ${fmtTime(new Date(d.locationCapturedAt))}` : ""}. Orange pin: service location.`
          : tr("The phone could not share a position. Orange pin: service location.")}
      </Text>
      <View style={styles.row2}>
        {pin ? <Button title={tr("SOS position in Maps")} variant="secondary" onPress={() => openMaps(pin)} style={styles.flex} /> : null}
        <Button title={tr("Service location in Maps")} variant="secondary" onPress={() => openMaps(service)} style={styles.flex} />
      </View>

      {d.acknowledgedAt ? <Text style={styles.small}>{tr("Handling:")}{" "}{d.acknowledgedBy ?? tr("admin")} · {fmtTime(new Date(d.acknowledgedAt))}</Text> : null}
      {d.resolvedAt ? (
        <Text style={styles.small}>{tr("Resolved by")}{" "}{d.resolvedBy ?? tr("admin")} · {fmtTime(new Date(d.resolvedAt))}{d.resolutionNote ? ` – ${d.resolutionNote}` : ""}</Text>
      ) : null}

      {d.status !== "RESOLVED" ? (
        <View style={styles.row2}>
          {d.status === "OPEN" ? (
            <Pressable accessibilityRole="button" disabled={ack.isPending} onPress={() => ack.mutate()} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
              <Text style={styles.primaryText}>{ack.isPending ? "…" : tr("I’m handling it")}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => setSheet(true)} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryText}>{tr("Resolve…")}</Text>
          </Pressable>
        </View>
      ) : null}
      <Button title={tr("Open the booking’s dispatch log")} variant="link" onPress={() => navigation.navigate("AdminDispatch", { bookingId: d.bookingId })} />

      <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
          <View style={styles.sheet} accessibilityViewIsModal>
            <Text style={styles.sheetTitle} accessibilityRole="header">{tr("Resolve SOS #")}{d.incidentId}</Text>
            <Text style={styles.small}>{tr("What happened and what was done? Kept with the incident.")}</Text>
            <TextInput
              accessibilityLabel={tr("Resolution note")}
              style={styles.input}
              placeholder={tr("e.g. Called both, customer safe, worker left")}
              placeholderTextColor={colors.muted}
              value={note}
              onChangeText={setNote}
              multiline
              maxLength={1000}
            />
            <Button title={tr("Resolve")} loading={resolve.isPending} disabled={note.trim().length < 3} onPress={() => resolve.mutate()} />
            <Button title={tr("Cancel")} variant="link" onPress={() => setSheet(false)} />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function PersonRow({ label, p, first }: { label: string; p: SafetyPerson; first?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={[styles.person, !first && styles.personBorder]}>
      <View style={styles.flex}>
        <Text style={styles.small}>{label}</Text>
        <Text style={styles.name}>{p.fullName || tr("(no name)")}</Text>
        <Text style={styles.small}>+91 {p.mobileNumber}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Call ${p.fullName ?? p.mobileNumber}`}
        onPress={() => void Linking.openURL(`tel:${p.mobileNumber}`)}
        style={({ pressed }) => [styles.callBtn, pressed && styles.pressed]}
      >
        <Icon name="phone" size={18} color={colors.onInverse} />
        <Text style={styles.callText}>{tr("Call")}</Text>
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  banner: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 18, backgroundColor: "#D62828" },
  bannerCalm: { backgroundColor: c.inverse },
  bannerSos: { fontFamily: fonts.extrabold, fontSize: 15, color: "#FFFFFF" },
  bannerTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: "#FFFFFF" },
  bannerText: { fontFamily: fonts.regular, fontSize: 12, color: "#FFFFFF" },
  note: { fontFamily: fonts.medium, fontSize: 14, color: c.text },
  box: { borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14 },
  person: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  personBorder: { borderTopWidth: 1, borderTopColor: c.border },
  name: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  callBtn: { flexDirection: "row", alignItems: "center", gap: 6, height: 44, paddingHorizontal: 16, borderRadius: 14, backgroundColor: c.inverse },
  callText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.onInverse },
  pressed: { opacity: 0.8 },
  mapBox: { height: 180, borderRadius: 20, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  small: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  row2: { flexDirection: "row", gap: 8 },
  primary: { flex: 1, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.accent },
  primaryText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.onAccent },
  secondary: { flex: 1, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.border },
  secondaryText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: { gap: 12, padding: 20, paddingBottom: 32, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: c.surface },
  sheetTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  input: {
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
