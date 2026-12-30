import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";

import { fonts, makeStyles, radius, spacing, useTheme } from "../theme";
import { accessReady, fixLocationAccess, openLocationSettings, readLocationAccess, type LocationAccess } from "../utils/locationAccess";
import { Icon } from "./brand";
import { Button } from "./ui";
import { tr } from "../i18n";

/**
 * "Turn on location" in one place (board FxLocation): the three checks with what is still missing, and ONE button that
 * fixes what the app can fix – the permission dialog, the precise-location dialog, Android's own "Turn on location" box.
 * A blocked permission shows "Open app settings" instead. Re-checks when the person comes back from Settings.
 * Shown only while something is missing; once all three are fine it calls onReady (e.g. read the GPS again).
 */
export function LocationAccessCard({ onReady, onChooseMap, purpose }: {
  /** Everything is fine now – read the location again / go online again. */
  onReady: () => void;
  /** Customer only: the map is the other way to give the place. */
  onChooseMap?: () => void;
  /** e.g. "to find workers near you" */
  purpose: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [access, setAccess] = useState<LocationAccess | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () => readLocationAccess().then((a) => { if (alive) setAccess(a); }, () => undefined);
    load();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") load(); });   // back from Settings
    return () => { alive = false; sub.remove(); };
  }, []);

  if (!access || accessReady(access)) return null;

  const fix = async () => {
    setBusy(true);
    try {
      const next = await fixLocationAccess();
      setAccess(next);
      if (accessReady(next)) onReady();
    } finally {
      setBusy(false);
    }
  };

  const rows: { title: string; ok: boolean; sub: string }[] = [
    { title: "Location permission", ok: access.permission === "granted",
      sub: access.permission === "granted" ? "Allowed while using the app" : access.permission === "blocked" ? "Blocked – change it in Settings" : "Not allowed yet" },
    { title: "Precise location", ok: access.precise, sub: access.precise ? "On – workers find the right street" : "Approximate only – turn on precise" },
    { title: "Phone GPS", ok: access.gpsOn, sub: access.gpsOn ? "On" : "Off – one tap turns it on" }
  ];
  const blocked = access.permission === "blocked";
  const action = blocked ? "Open app settings" : access.permission === "ask" ? "Allow location" : !access.precise ? "Turn on precise location" : "Turn on GPS";

  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.title} accessibilityRole="header">{tr("Turn on location")}</Text>
      <Text style={styles.lead}>{tr("MaasilV needs your place once,")}{" "}{purpose}.</Text>
      {rows.map((r, i) => (
        <View key={r.title} style={[styles.row, !r.ok && styles.rowBad]} accessible accessibilityLabel={`${i + 1}. ${r.title}: ${r.sub}`}>
          <View style={[styles.badge, { backgroundColor: r.ok ? colors.successBg : colors.warningBg }]}>
            {r.ok ? <Icon name="check" size={16} color={colors.success} strokeWidth={3} /> : <Text style={[styles.bang, { color: colors.warning }]}>!</Text>}
          </View>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{i + 1}. {r.title}</Text>
            <Text style={styles.rowSub}>{r.sub}</Text>
          </View>
        </View>
      ))}
      {!blocked && !access.gpsOn && access.permission === "granted" ? (
        <Text style={styles.note}>{tr("The button opens the phone's own \"Turn on location\" box. Tap OK there – no need to open Settings.")}</Text>
      ) : null}
      <Button title={action} loading={busy} onPress={() => (blocked ? openLocationSettings() : void fix())} />
      {onChooseMap ? <Button title={tr("Choose the place on the map")} variant="secondary" onPress={onChooseMap} /> : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  lead: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: c.border },
  rowBad: { borderWidth: 2, borderColor: c.accent },
  badge: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  bang: { fontFamily: fonts.extrabold, fontSize: 16 },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: c.muted },
  note: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: c.text, backgroundColor: c.infoBg, padding: 12, borderRadius: radius.md }
}));
