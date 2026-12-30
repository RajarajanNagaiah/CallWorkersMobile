import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import MapView, { PROVIDER_GOOGLE, type Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button, Loading } from "../../components/ui";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { makeStyles, radius, spacing } from "../../theme";
import { getLastKnownPosition, round } from "../../utils/location";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<CustomerStackParamList, "MapPicker">;

/** Whole-India view when nothing better is known. */
const INDIA: Region = { latitude: 20.5937, longitude: 78.9629, latitudeDelta: 18, longitudeDelta: 18 };
const STREET_DELTA = 0.005;

/**
 * "Choose on map": the customer moves the map under a fixed centre pin (easier than dragging a marker).
 * Only shown when the build has a Google Maps key (Android) – see app.config.ts.
 */
export function MapPickerScreen({ navigation }: Props) {
  const styles = useStyles();
  const current = useBookingDraft((s) => s.location);
  const setLocation = useBookingDraft((s) => s.setLocation);
  const [initial, setInitial] = useState<Region | null>(null);
  const [center, setCenter] = useState<{ latitude: number; longitude: number } | null>(null);
  const [zoomedIn, setZoomedIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const start = current ?? (await getLastKnownPosition());
      if (cancelled) return;
      const region = start
        ? { latitude: start.latitude, longitude: start.longitude, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
        : INDIA;
      setInitial(region);
      setCenter({ latitude: region.latitude, longitude: region.longitude });
      setZoomedIn(!!start);
    })();
    return () => {
      cancelled = true;
    };
    // Only the first position matters; later changes come from the map itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!initial) return <Loading text={tr("Opening the map…")} />;

  const confirm = () => {
    if (!center) return;
    setLocation({
      source: "MAP",
      latitude: round(center.latitude, 7),
      longitude: round(center.longitude, 7),
      accuracyMeters: null,
      capturedAt: Date.now()
    });
    navigation.goBack();
  };

  return (
    <View style={styles.flex}>
      <View style={styles.flex}>
        <MapView
          style={styles.flex}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          initialRegion={initial}
          showsUserLocation
          showsMyLocationButton
          toolbarEnabled={false}
          onRegionChangeComplete={(r) => {
            setCenter({ latitude: r.latitude, longitude: r.longitude });
            setZoomedIn(r.latitudeDelta < 0.05);
          }}
        />
        {/* Fixed pin: its tip marks the map centre. */}
        <View style={styles.pinWrap}>
          <Text style={styles.pin}>📍</Text>
        </View>
      </View>

      <SafeAreaView edges={["bottom"]} style={styles.panel}>
        <Text style={styles.help}>
          {zoomedIn ? tr("Move the map so the pin is on the place where you need the service.") : tr("Zoom in to your street, then place the pin.")}
        </Text>
        {center ? (
          <Text style={styles.coords}>
            {center.latitude.toFixed(5)}, {center.longitude.toFixed(5)}
          </Text>
        ) : null}
        <Button title={tr("Use this place")} onPress={confirm} disabled={!center || !zoomedIn} />
      </SafeAreaView>
    </View>
  );
}

const PIN_SIZE = 40;

const useStyles = makeStyles((colors) => ({
  flex: { flex: 1 },
  pinWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
    // Lift the pin by half its height so its tip (bottom) sits exactly on the map's centre.
    paddingBottom: PIN_SIZE
  },
  pin: { fontSize: PIN_SIZE, lineHeight: PIN_SIZE + 4 },
  panel: {
    backgroundColor: colors.surface,
    padding: spacing.md,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    borderTopWidth: 1,
    borderColor: colors.border
  },
  help: { fontSize: 14, color: colors.text, marginBottom: spacing.xs },
  coords: { fontSize: 13, color: colors.muted, marginBottom: spacing.md }
}));
