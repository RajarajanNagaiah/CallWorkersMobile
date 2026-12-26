import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import { Alert, Text } from "react-native";

import { shareLocation } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, LocationConsentRequest } from "../../api/types";
import { Banner, Button } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { fonts, makeStyles } from "../../theme";
import { getCurrentGpsLocation, LocationError, MAX_GPS_ACCURACY_M } from "../../utils/location";
import { Panel, PanelTitle } from "./customerUi";

interface Props {
  booking: Booking;
  /** true = already shared; the card offers a correction (allowed a few times, within 2 km). */
  correction?: boolean;
  onShared: (point: { latitude: number; longitude: number } | null) => void;
}

/**
 * Explicit consent before the assigned worker may see the exact service point (Phase 11 rules):
 * the search point, a fresh GPS fix, or a map pin (both within 2 km of the search point). Refusing cancels the booking.
 * Nothing is shared without the customer pressing a button here.
 */
export function LocationConsentCard({ booking, correction = false, onShared }: Props) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const mapOpenedAt = useRef<number | null>(null);
  const workerName = booking.worker?.fullName ?? "the worker";

  const consent = useMutation<Booking, ApiError | LocationError, LocationConsentRequest>({
    mutationFn: (req) => shareLocation(booking.bookingId, req),
    onSuccess: (b, req) => {
      queryClient.setQueryData(["booking", booking.bookingId], b);
      void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
      if (req.consent) {
        onShared(req.latitude != null && req.longitude != null ? { latitude: req.latitude, longitude: req.longitude } : null);
      }
    }
  });

  // Back from "Choose on map": the pin placed after we opened the map is the point to share.
  useFocusEffect(
    useCallback(() => {
      const openedAt = mapOpenedAt.current;
      const picked = useBookingDraft.getState().location;
      if (openedAt === null || !picked || picked.source !== "MAP" || picked.capturedAt < openedAt) return;
      mapOpenedAt.current = null;
      useBookingDraft.getState().setLocation(null);
      consent.mutate({ consent: true, source: "MAP", latitude: picked.latitude, longitude: picked.longitude });
      // consent.mutate is stable; re-running on every render is not wanted.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
  );

  const shareGps = async () => {
    try {
      const fix = await getCurrentGpsLocation();
      if ((fix.accuracyMeters ?? 9999) > MAX_GPS_ACCURACY_M) {
        Alert.alert("GPS not accurate", `Accuracy is about ${Math.round(fix.accuracyMeters ?? 0)} m. Move near a window or outside, or use another option.`);
        return;
      }
      consent.mutate({
        consent: true,
        source: "GPS",
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracyMeters: fix.accuracyMeters ?? undefined,
        capturedAt: new Date(fix.capturedAt).toISOString()
      });
    } catch (e) {
      Alert.alert("Location", e instanceof Error ? e.message : "Could not read the location.");
    }
  };

  const openMap = () => {
    // Start the map at the search point; only a pin placed after this moment is shared.
    useBookingDraft.getState().setLocation({
      source: "MAP",
      latitude: booking.location.latitude,
      longitude: booking.location.longitude,
      accuracyMeters: null,
      capturedAt: Date.now() - 1
    });
    mapOpenedAt.current = Date.now();
    navigation.navigate("MapPicker");
  };

  const refuse = () =>
    Alert.alert(
      "Don't share your location?",
      `${workerName} cannot come without the address, so this booking will be cancelled.`,
      [
        { text: "Go back", style: "cancel" },
        { text: "Cancel booking", style: "destructive", onPress: () => consent.mutate({ consent: false }) }
      ]
    );

  return (
    <Panel highlight={!correction}>
      <PanelTitle icon="pin" title={correction ? "Change the work location" : "Share your exact location?"} />
      <Text style={styles.text}>
        {correction
          ? "If the worker should come to a slightly different place (within 2 km), update it here."
          : `${workerName} sees only how far away you are. Only ${workerName} will see the exact place, and only until the job ends.`}
      </Text>

      {consent.error ? <Banner tone="error" text={consent.error.message} /> : null}

      {!correction ? (
        <Button
          title="Share the location I searched from"
          loading={consent.isPending && consent.variables?.source === "BOOKING"}
          disabled={consent.isPending}
          onPress={() => consent.mutate({ consent: true, source: "BOOKING" })}
          style={styles.gap}
        />
      ) : null}
      <Button
        title="Use my current GPS location"
        variant="secondary"
        loading={consent.isPending && consent.variables?.source === "GPS"}
        disabled={consent.isPending}
        onPress={() => void shareGps()}
        style={styles.gap}
      />
      {mapsEnabled ? (
        <Button
          title="Choose the place on the map"
          variant="secondary"
          disabled={consent.isPending}
          onPress={openMap}
          style={styles.gap}
        />
      ) : null}
      {!correction ? (
        <>
          <Text style={styles.hint}>Only this one point is shared. No continuous tracking.</Text>
          <Button title="Don't share (cancel booking)" variant="link" disabled={consent.isPending} onPress={refuse} style={styles.refuse} />
        </>
      ) : null}
    </Panel>
  );
}

const useStyles = makeStyles((c) => ({
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: c.muted },
  gap: { marginBottom: 2 },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted, textAlign: "center" },
  refuse: { minHeight: 40 }
}));
