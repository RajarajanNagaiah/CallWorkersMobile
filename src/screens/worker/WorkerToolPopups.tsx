import { useQuery } from "@tanstack/react-query";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import type { DemandNearby } from "../../api/types";
import { getDemandNearby } from "../../api/worker";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import { useSettingsStore } from "../../store/settingsStore";
import { fonts, makeStyles, useTheme } from "../../theme";

/** Phone makers whose "battery saver" / "autostart" stop apps in the background (MIUI, ColorOS, Funtouch …). */
const STRICT_MAKERS = ["xiaomi", "redmi", "poco", "oppo", "vivo", "realme", "oneplus", "iqoo"];

function phoneMaker(): string {
  if (Platform.OS !== "android") return "";
  const c = Platform.constants as { Brand?: string; Manufacturer?: string };
  return `${c.Manufacturer ?? ""} ${c.Brand ?? ""}`.toLowerCase();
}

/** true when this phone needs the Autostart step. */
export const needsAutostart = () => STRICT_MAKERS.some((m) => phoneMaker().includes(m));

/** Show the guide before going online: Android only, until the worker finished it once. */
export const shouldShowPhoneGuide = () => Platform.OS === "android" && !useSettingsStore.getState().phoneGuideDone;

const openIntent = (action: string) => Linking.sendIntent(action).catch(() => Linking.openSettings());

type Row = { key: string; title: string; sub: string; ok: boolean; open?: () => void };

/**
 * "So you never miss a job" (mockup NxPhone, 2026-12-31). Shown the first time a worker goes online and again when
 * the server says his GPS stopped. ✓ = the app read it; ? = the worker opens Settings (MIUI settings cannot be read).
 */
export function PhoneSetupPopup({ onGoOnline, onLater, goLabel }: { onGoOnline: () => void; onLater: () => void; goLabel?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const battery = useSettingsStore((s) => s.alertBatteryChecked);
  const autostart = useSettingsStore((s) => s.autostartChecked);
  const [location, setLocation] = useState<boolean | null>(null);
  const [notify, setNotify] = useState<boolean | null>(null);

  const read = useCallback(async () => {
    setLocation((await Location.getForegroundPermissionsAsync()).granted);
    setNotify((await Notifications.getPermissionsAsync()).granted);
  }, []);
  useEffect(() => {
    // Read once on open (async: the state is set after the answer, not during the effect).
    const first = setTimeout(() => void read(), 0);
    // Coming back from Settings: read again.
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") void read(); });
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [read]);

  const rows: Row[] = [
    {
      key: "location", title: tr("Location permission"), ok: !!location,
      sub: location ? tr("“While using the app” – given") : tr("Needed so customers near you find you"),
      open: async () => {
        const r = await Location.requestForegroundPermissionsAsync();
        if (!r.granted) await Linking.openSettings();
        void read();
      }
    },
    {
      key: "notify", title: tr("Notifications"), ok: !!notify,
      sub: notify ? tr("Job alerts on, with sound") : tr("Turn on so job alerts ring"),
      open: async () => {
        const r = await Notifications.requestPermissionsAsync();
        if (!r.granted) await Linking.openSettings();
        void read();
      }
    },
    ...(needsAutostart() ? [{
      key: "autostart", title: tr("Autostart"), ok: autostart,
      sub: tr("Settings → Apps → MaasilV → turn Autostart on"),
      open: () => {
        useSettingsStore.getState().setAutostartChecked(true);
        void Linking.openSettings();
      }
    }] : []),
    {
      key: "battery", title: tr("Battery saver"), ok: battery,
      sub: tr("Battery saver → “No restrictions”"),
      open: () => {
        useSettingsStore.getState().setAlertBatteryChecked(true);
        void openIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS");
      }
    }
  ];

  return (
    <ActionPopup kind="location" accessibilityLabel={tr("So you never miss a job")} onBack={onLater}>
      <Text style={styles.title}>{tr("So you never miss a job")}</Text>
      <Text style={styles.sub}>{tr("Xiaomi / Redmi and some other phones stop apps in the background. Set these once.")}</Text>
      {location === null ? <Loading text={tr("Checking…")} /> : rows.map((r) => (
        <View key={r.key} style={styles.row}>
          <View style={[styles.mark, { backgroundColor: r.ok ? colors.successBg : colors.chipBg }]}>
            <Text style={[styles.markText, { color: r.ok ? colors.success : colors.chipInk }]}>{r.ok ? "✓" : "?"}</Text>
          </View>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{r.title}</Text>
            <Text style={styles.rowSub}>{r.sub}</Text>
          </View>
          {r.open ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${r.title}: ${r.ok ? tr("Done") : tr("Open")}`} onPress={r.open}
              style={[styles.btn, { backgroundColor: r.ok ? colors.surfaceAlt : colors.accent }]}>
              <Text style={[styles.btnText, { color: r.ok ? colors.muted : colors.onAccent }]}>{r.ok ? tr("Done") : tr("Open")}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <View style={styles.buttons}>
        <PopupButton title={tr("Later")} onPress={onLater} flex={1} height={54} />
        <PopupButton title={goLabel ?? tr("Go online")} tone="go" flex={2} height={54} onPress={() => {
          useSettingsStore.getState().setPhoneGuideDone(true);
          onGoOnline();
        }} />
      </View>
    </ActionPopup>
  );
}

/**
 * "Work is waiting near you" (mockup NxDemand, 2026-12-31): opened from the DEMAND_NEARBY push on an offline worker.
 */
export function DemandPopup({ onGoOnline, onClose, switching }: { onGoOnline: () => void; onClose: () => void; switching: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const demand = useQuery<DemandNearby, ApiError>({ queryKey: ["worker", "demand-nearby"], queryFn: getDemandNearby, refetchInterval: 30_000 });
  const d = demand.data;
  const cells = d ? [
    { n: d.searchingNow, l: tr("searching now"), c: "#FF8A3D" },
    { n: d.noWorkerToday, l: tr("no worker (today)"), c: colors.danger },
    { n: d.onlineNearby, l: `${tr("online")} ${d.service ?? tr("workers")}`, c: colors.muted }
  ] : [];
  return (
    <ActionPopup kind="urgent" accessibilityLabel={tr("Work is waiting near you")} onLater={onClose} laterLabel={tr("Not now")}>
      <Text style={styles.title}>{tr("Work is waiting near you")}</Text>
      <Text style={styles.sub}>{d?.area ? `${d.area} · ` : ""}{tr("last")} {d?.windowMinutes ?? 15} {tr("min")}</Text>
      {demand.isPending ? <Loading text={tr("Checking…")} /> : null}
      {demand.error ? <Banner tone="warning" text={demand.error.message} /> : null}
      {d ? (
        <View style={styles.cells}>
          {cells.map((c, i) => (
            <View key={i} style={styles.cell}>
              <Text style={[styles.cellNo, { color: c.c }]}>{c.n}</Text>
              <Text style={styles.cellLabel} numberOfLines={2}>{c.l}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {d && d.searchingNow === 0 ? <Text style={styles.sub}>{tr("Nobody is searching this minute – customers keep coming. Go online to be first.")}</Text> : null}
      <View style={styles.buttons}>
        <PopupButton title={tr("Not now")} onPress={onClose} flex={1} height={56} />
        <PopupButton title={`🟢 ${tr("Go online")}`} tone="go" flex={2} height={56} loading={switching} onPress={onGoOnline} />
      </View>
    </ActionPopup>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.extrabold, fontSize: 19, color: c.text, textAlign: "center" },
  sub: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: c.muted, textAlign: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  mark: { width: 30, height: 30, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  markText: { fontFamily: fonts.extrabold, fontSize: 14 },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  btn: { height: 34, paddingHorizontal: 12, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: fonts.extrabold, fontSize: 12.5 },
  buttons: { flexDirection: "row", gap: 10, marginTop: 4 },
  cells: { flexDirection: "row", gap: 8 },
  cell: { flex: 1, padding: 10, borderRadius: 14, backgroundColor: c.surfaceAlt, alignItems: "center" },
  cellNo: { fontFamily: fonts.extrabold, fontSize: 20 },
  cellLabel: { fontFamily: fonts.regular, fontSize: 11, color: c.muted, textAlign: "center" }
}));
