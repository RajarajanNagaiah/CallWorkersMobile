import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import Constants from "expo-constants";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Platform, Pressable, Text, View } from "react-native";

import { Screen } from "../../components/Screen";
import { Banner, Button } from "../../components/ui";
import { CHANNELS, ensureChannels } from "../../notifications/push";
import { useSettingsStore } from "../../store/settingsStore";
import { fonts, makeStyles } from "../../theme";
import { tr } from "../../i18n";

type State = "ok" | "fix" | "check";

interface Check {
  key: string;
  title: string;
  sub: string;
  state: State;
  action?: { label: string; run: () => void };
}

const pkg = Constants.expoConfig?.android?.package ?? "com.maasilv.app";

const openIntent = (action: string, extras: { key: string; value: string }[] = []) =>
  Linking.sendIntent(action, extras).catch(() => Linking.openSettings());

/**
 * Worker: make sure a job alert reaches the phone even when it is locked or asleep.
 * Reads what the app can (notification permission, the job alert channel); the battery saver and the phone
 * maker's "auto start" are checked by the worker in Settings and ticked here.
 */
export function WorkerAlertsScreen() {
  const styles = useStyles();
  const batteryDone = useSettingsStore((s) => s.alertBatteryChecked);
  const setBatteryDone = useSettingsStore((s) => s.setAlertBatteryChecked);
  const [perm, setPerm] = useState<Notifications.NotificationPermissionsStatus | null>(null);
  const [channel, setChannel] = useState<Notifications.NotificationChannel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const read = useCallback(async () => {
    setPerm(await Notifications.getPermissionsAsync());
    if (Platform.OS === "android") {
      await ensureChannels().catch(() => undefined);
      setChannel(await Notifications.getNotificationChannelAsync(CHANNELS.jobAlerts));
    }
  }, []);

  useEffect(() => {
    // Read once on open (async: the state is set after the permission answer, not during the effect).
    const first = setTimeout(() => void read(), 0);
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void read();   // back from Settings
    });
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [read]);

  // The worker can lower the importance or remove the sound in Settings; either way a locked phone stays silent.
  const loud = !channel || (channel.importance >= AndroidImportance.HIGH && channel.sound !== null);
  const checks: Check[] = [
    {
      key: "perm",
      title: "Notifications",
      sub: perm?.granted ? "Turned on" : "Off – you will not hear new jobs",
      state: perm?.granted ? "ok" : "fix",
      action: perm?.granted ? undefined : {
        label: "Allow",
        run: () => void (async () => {
          const r = await Notifications.requestPermissionsAsync();
          if (!r.granted) await Linking.openSettings();
          void read();
        })()
      }
    },
    ...(Platform.OS === "android" ? [{
      key: "channel",
      title: "Job alert sound",
      sub: loud ? "Rings for 15 seconds, shows on the lock screen" : "Made quiet in Settings – turn the sound on and set it to “Alerting / Urgent”",
      state: loud ? "ok" as const : "fix" as const,
      action: loud ? undefined : {
        label: "Open",
        run: () => void openIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [
          { key: "android.provider.extra.APP_PACKAGE", value: pkg },
          { key: "android.provider.extra.CHANNEL_ID", value: CHANNELS.jobAlerts }
        ])
      }
    }, {
      key: "battery",
      title: "Battery saver off for MaasilV",
      sub: batteryDone ? "Checked" : "Settings → Battery → MaasilV → “Unrestricted” / “Don't optimise”. On Xiaomi, Vivo, Oppo also turn on “Auto start”.",
      state: batteryDone ? "ok" as const : "check" as const,
      action: { label: batteryDone ? "Open again" : "Open", run: () => void openIntent("android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS") }
    }, {
      key: "dnd",
      title: "Do Not Disturb off while online",
      sub: "“Do Not Disturb”, “Silent” or “Focus” mode hides job alerts. Turn it off when you go online.",
      state: "check" as const,
      action: { label: "Open", run: () => void openIntent("android.settings.ZEN_MODE_SETTINGS") }
    }] : [])
  ];

  const sendTest = async () => {
    setNotice(null);
    await Notifications.scheduleNotificationAsync({
      content: { title: tr("🔔 Test job alert"), body: tr("This is how a new job sounds. Nothing to do."), data: { type: "TEST" }, sound: "job_alert_long.wav" },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 10, channelId: CHANNELS.jobAlerts }
    });
    setNotice(tr("Lock the phone now – the test alert rings in 10 seconds. If you do not hear it, fix the red rows above."));
  };

  return (
    <Screen>
      <Text style={styles.intro}>
        {tr("These let new jobs reach you while the phone is locked or asleep. Check once on each phone. Tap a job alert to open the job straight away.")}</Text>
      <View style={styles.box}>
        {checks.map((c, i) => (
          <View key={c.key} style={[styles.row, i > 0 && styles.line]}>
            <View style={[styles.mark, c.state === "ok" ? styles.ok : c.state === "fix" ? styles.fix : styles.check]}>
              <Text style={styles.markText}>{c.state === "ok" ? "✓" : "!"}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={styles.title}>{tr(c.title)}</Text>
              <Text style={styles.sub}>{tr(c.sub)}</Text>
            </View>
            {c.action ? (
              <Pressable accessibilityRole="button" onPress={c.action.run} style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
                <Text style={styles.btnText}>{tr(c.action.label)}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      {Platform.OS === "android" && !batteryDone ? (
        <Button title={tr("I have turned off the battery saver")} variant="secondary" onPress={() => setBatteryDone(true)} />
      ) : null}
      <Button title={tr("🔔 Send a test alert")} onPress={() => void sendTest()} />
      {notice ? <Banner tone="info" text={notice} /> : null}
      <Text style={styles.note}>
        {tr("Still silent on a locked phone? Tell the admin your phone model (Settings → About phone).")}</Text>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  box: { borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  line: { borderTopWidth: 1, borderTopColor: c.border },
  mark: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  ok: { backgroundColor: c.successBg },
  fix: { backgroundColor: c.errorBg },
  check: { backgroundColor: c.warningBg },
  markText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  flex: { flex: 1 },
  title: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: c.muted },
  btn: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, justifyContent: "center", backgroundColor: c.inverse },
  btnText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.onInverse },
  pressed: { opacity: 0.75 },
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted }
}));
