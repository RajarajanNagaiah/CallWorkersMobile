import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, Text } from "react-native";

import { createBooking, runningBookingId } from "../../api/bookings";
import { ApiError } from "../../api/client";
import type { Booking, CreateBookingRequest } from "../../api/types";
import { Banner, Button, Card, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { mapsEnabled } from "../../config/env";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft, type DraftLocation } from "../../store/bookingDraftStore";
import { colors, spacing } from "../../theme";
import { getCurrentGpsLocation, LocationError, MAX_GPS_ACCURACY_M, MAX_GPS_AGE_MS } from "../../utils/location";

type Props = NativeStackScreenProps<CustomerStackParamList, "ConfirmLocation">;

const NOTES_MAX = 500;

/**
 * Step 2 of "Find Worker": confirm where the service is needed, then start the automatic search.
 * The exact point is sent only to the API; workers see it only after one is assigned AND the customer consents
 * (Module 4). Nothing here tracks the customer: GPS is read once, when the customer taps the button.
 */
export function ConfirmLocationScreen({ navigation }: Props) {
  const category = useBookingDraft((s) => s.category);
  const location = useBookingDraft((s) => s.location);
  const setLocation = useBookingDraft((s) => s.setLocation);
  const queryClient = useQueryClient();

  const [notes, setNotes] = useState("");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<LocationError | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // One idempotency key per "Find Worker" attempt: a retry after a network error sends the same key, so the
  // server never creates two bookings. Changing the request (place, service, notes) starts a new attempt.
  const idempotencyKey = useRef<string | null>(null);
  useEffect(() => {
    idempotencyKey.current = null;
  }, [category?.categoryId, location, notes]);

  // Re-evaluate the GPS age every 30 s (the API refuses fixes older than 10 minutes).
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const find = useMutation<Booking, ApiError, CreateBookingRequest>({
    mutationFn: createBooking,
    onSuccess: (booking) => {
      idempotencyKey.current = null;
      queryClient.setQueryData(["booking", booking.bookingId], booking);
      void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
      useBookingDraft.getState().reset();
      navigation.reset({
        index: 1,
        routes: [{ name: "CustomerHome" }, { name: "BookingProgress", params: { bookingId: booking.bookingId } }]
      });
    }
  });

  if (!category) {
    return (
      <Screen>
        <Banner text="Choose a service first." />
        <Button title="Choose a service" onPress={() => navigation.replace("SelectCategory")} />
      </Screen>
    );
  }

  const readGps = async () => {
    setGpsBusy(true);
    setGpsError(null);
    try {
      setLocation(await getCurrentGpsLocation());
    } catch (e) {
      setGpsError(e instanceof LocationError ? e : new LocationError("Could not read the location.", "failed"));
    } finally {
      setGpsBusy(false);
    }
  };

  const gpsTooInaccurate = location?.source === "GPS" && (location.accuracyMeters ?? 9999) > MAX_GPS_ACCURACY_M;
  const gpsTooOld = location?.source === "GPS" && now - location.capturedAt > MAX_GPS_AGE_MS;
  const notesTooLong = notes.trim().length > NOTES_MAX;
  const canFind = !!location && !gpsTooInaccurate && !gpsTooOld && !notesTooLong;

  const submit = () => {
    if (!location || !canFind) return;
    idempotencyKey.current ??= Crypto.randomUUID();
    find.mutate(toRequest(category.categoryId, location, notes, idempotencyKey.current));
  };

  const runningId = runningBookingId(find.error);

  return (
    <Screen>
      <Card>
        <Text style={styles.label}>Service</Text>
        <Text style={styles.value}>{category.categoryName}</Text>
        <Button title="Change service" variant="link" onPress={() => navigation.navigate("SelectCategory")} />
      </Card>

      <Title>Where do you need the service?</Title>
      <Subtitle>
        Your exact location is shared with the worker only after a worker accepts and you agree to share it.
      </Subtitle>

      {location ? <LocationSummary location={location} /> : null}

      {gpsTooInaccurate ? (
        <Banner
          tone="warning"
          text={`GPS accuracy is ${Math.round(location?.accuracyMeters ?? 0)} m – it must be ${MAX_GPS_ACCURACY_M} m or better. Move near a window or outside and refresh${mapsEnabled ? ", or choose the place on the map" : ""}.`}
        />
      ) : null}
      {gpsTooOld ? <Banner tone="warning" text="This GPS location is old. Refresh it before finding a worker." /> : null}
      {gpsError ? <Banner tone="error" text={gpsError.message} /> : null}
      {gpsError?.kind === "denied" ? (
        <Button title="Open app settings" variant="link" onPress={() => void Linking.openSettings()} />
      ) : null}

      <Button
        title={location?.source === "GPS" ? "Refresh my current location" : "Use my current location"}
        variant={location ? "secondary" : "primary"}
        loading={gpsBusy}
        onPress={() => void readGps()}
        style={styles.gap}
      />
      {mapsEnabled ? (
        <Button
          title={location?.source === "MAP" ? "Move the pin on the map" : "Choose the place on the map"}
          variant="secondary"
          onPress={() => navigation.navigate("MapPicker")}
          style={styles.gap}
        />
      ) : (
        <Text style={styles.hint}>Choosing the place on a map will be available once the map is set up.</Text>
      )}

      <TextField
        label="Describe the work (optional)"
        placeholder="e.g. Kitchen tap is leaking"
        value={notes}
        onChangeText={setNotes}
        multiline
        maxLength={NOTES_MAX + 50}
        style={styles.notes}
        error={notesTooLong ? `At most ${NOTES_MAX} characters.` : undefined}
        hint="Workers see this before accepting. Do not write your phone number or address here."
      />

      {find.error && !runningId ? <Banner tone="error" text={errorText(find.error)} /> : null}
      {runningId ? (
        <>
          <Banner tone="warning" text={find.error?.message ?? "You already have a search running."} />
          <Button
            title="Open the running search"
            variant="secondary"
            onPress={() => navigation.replace("BookingProgress", { bookingId: runningId })}
            style={styles.gap}
          />
        </>
      ) : null}

      <Button title="Find Worker" onPress={submit} disabled={!canFind} loading={find.isPending} />
      {find.error?.isNetworkError ? (
        <Text style={styles.hint}>Tapping again is safe: the same request will not create a second booking.</Text>
      ) : null}
    </Screen>
  );
}

function LocationSummary({ location }: { location: DraftLocation }) {
  return (
    <Card>
      <Text style={styles.label}>{location.source === "GPS" ? "Current location (GPS)" : "Place chosen on the map"}</Text>
      <Text style={styles.value}>
        {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
      </Text>
      {location.source === "GPS" && location.accuracyMeters !== null ? (
        <Text style={styles.hint}>Accuracy about {Math.round(location.accuracyMeters)} m</Text>
      ) : null}
    </Card>
  );
}

function toRequest(categoryId: number, loc: DraftLocation, notes: string, key: string): CreateBookingRequest {
  const trimmed = notes.trim();
  return {
    categoryId,
    locationSource: loc.source,
    latitude: loc.latitude,
    longitude: loc.longitude,
    ...(loc.source === "GPS" && loc.accuracyMeters !== null ? { accuracyMeters: loc.accuracyMeters } : {}),
    capturedAt: new Date(loc.capturedAt).toISOString(),
    ...(trimmed ? { notes: trimmed } : {}),
    idempotencyKey: key
  };
}

function errorText(error: ApiError) {
  // GPS_NOT_ACCURATE / GPS_TOO_OLD messages from the API already say what to do.
  return error.code === "ACCOUNT_INACTIVE" ? "Your account is not active. Please contact support." : error.message;
}

const styles = StyleSheet.create({
  label: { fontSize: 13, color: colors.muted, fontWeight: "600" },
  value: { fontSize: 17, color: colors.text, fontWeight: "600", marginTop: spacing.xs },
  hint: { fontSize: 13, color: colors.muted, marginBottom: spacing.md },
  gap: { marginBottom: spacing.md },
  notes: { minHeight: 80, textAlignVertical: "top" }
});
