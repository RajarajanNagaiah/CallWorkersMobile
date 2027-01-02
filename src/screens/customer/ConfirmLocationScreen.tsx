import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { createBooking, runningBookingId } from "../../api/bookings";
import { ApiError } from "../../api/client";
import type { Booking, CreateBookingRequest } from "../../api/types";
import { Icon } from "../../components/brand";
import { draftAttachmentIds, draftBusy, emptyJobDraft, JobDetailsEditor, SpeakToText, useJobSettings, type JobDraft } from "../../components/JobDetails";
import { Banner, Button, TextField } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { mapsEnabled } from "../../config/env";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft, type DraftLocation } from "../../store/bookingDraftStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { getCurrentGpsLocation, LocationError, MAX_GPS_ACCURACY_M, MAX_GPS_AGE_MS } from "../../utils/location";
import { LocationAccessCard } from "../../components/LocationAccessCard";
import { ServiceChip } from "./customerUi";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { AreaClosedCard, PriceGuideLine, useAreaCheck } from "./PriceLockCards";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<CustomerStackParamList, "ConfirmLocation">;

const NOTES_MAX = 500;

/**
 * Step 2 of "Find Worker": confirm where the service is needed, then start the automatic search.
 * The exact point is sent only to the API; workers see it only after one is assigned AND the customer consents
 * (Module 4). Nothing here tracks the customer: GPS is read once, when the customer taps the button.
 */
export function ConfirmLocationScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const category = useBookingDraft((s) => s.category);
  const location = useBookingDraft((s) => s.location);
  const setLocation = useBookingDraft((s) => s.setLocation);
  const preferred = useBookingDraft((s) => s.preferredWorker);
  const queryClient = useQueryClient();

  const [notes, setNotes] = useState("");
  const [draft, setDraft] = useState<JobDraft>(emptyJobDraft);
  const jobSettings = useJobSettings();
  const js = jobSettings.data;
  const jobDetailsOn = js?.jobDetailsEnabled ?? false;
  // Scheduled jobs (2027-01-01): "Now" searches at once; "Later" books a day and time and asks workers for prices.
  const scheduleOn = !!js?.scheduleEnabled;
  const [later, setLater] = useState(false);
  const isLater = scheduleOn && later;
  const [gpsBusy, setGpsBusy] = useState(false);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [gpsError, setGpsError] = useState<LocationError | null>(null);
  const [now, setNow] = useState(() => Date.now());
  // Launch areas: bookings only inside a LIVE area (the server checks it again on "Find worker").
  const area = useAreaCheck(location?.latitude, location?.longitude);
  const areaClosed = !!area.data && !area.data.canBook;

  // One idempotency key per "Find Worker" attempt: a retry after a network error sends the same key, so the
  // server never creates two bookings. Changing the request (place, service, notes) starts a new attempt.
  const idempotencyKey = useRef<string | null>(null);
  const attachmentKey = draftAttachmentIds(draft).join(",");
  useEffect(() => {
    idempotencyKey.current = null;
  }, [category?.categoryId, location, notes, attachmentKey, preferred?.workerId]);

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
      const asked = useBookingDraft.getState().preferredWorker;
      useBookingDraft.getState().setAskedFirst(asked ? { bookingId: booking.bookingId, name: asked.name } : null);
      useBookingDraft.getState().reset();
      navigation.reset({
        index: 1,
        routes: [{ name: "CustomerHome" }, { name: "BookingProgress", params: { bookingId: booking.bookingId } }]
      });
    },
    // The admin may have paused the area since the check: read it again so "Notify me" shows.
    onError: (e) => {
      if (e.code === "AREA_NOT_LIVE" || e.code === "AREA_PAUSED") void queryClient.invalidateQueries({ queryKey: ["areaCheck"] });
    }
  });

  if (!category) {
    return (
      <Screen>
        <Banner text={tr("Choose a service first.")} />
        <Button title={tr("Choose a service")} onPress={() => navigation.replace("SelectCategory")} />
      </Screen>
    );
  }

  const readGps = async (): Promise<void> => {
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
  // Job details rules from admin settings (the server checks them again).
  const photosDone = draft.photos.filter((p) => p.status === "done").length;
  const voiceDone = draft.voice?.status === "done";
  const needPhotos = jobDetailsOn && !!js?.photosRequired && photosDone < (js?.minPhotos ?? 1) ? (js?.minPhotos ?? 1) - photosDone : 0;
  const needDescription = jobDetailsOn && !!js?.descriptionRequired && !notes.trim() && !voiceDone;
  const uploading = draftBusy(draft);
  const canFind = !!location && !areaClosed && !gpsTooInaccurate && !gpsTooOld && !notesTooLong && !needPhotos && !needDescription && !uploading;
  const canSchedule = !!location && !areaClosed && !gpsTooInaccurate;

  const submit = () => {
    if (!location || !canFind) return;
    idempotencyKey.current ??= Crypto.randomUUID();
    find.mutate({
      ...toRequest(category.categoryId, location, notes, idempotencyKey.current, jobDetailsOn ? draftAttachmentIds(draft) : []),
      ...(preferred ? { preferredWorkerId: preferred.workerId } : {})
    });
  };

  const runningId = runningBookingId(find.error);
  // Payment confirmation: the last job must be confirmed before a new booking (the API sends its booking id).
  const unpaidId = find.error?.code === "PAYMENT_PENDING" && typeof (find.error.data as { bookingId?: unknown } | null)?.bookingId === "number"
    ? (find.error.data as { bookingId: number }).bookingId : null;

  const findButton = isLater ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !canSchedule }}
      disabled={!canSchedule}
      onPress={() => navigation.navigate("ScheduleRequest", notes.trim() ? { notes: notes.trim() } : undefined)}
      style={({ pressed }) => [styles.findBtn, !canSchedule && styles.dim, pressed && styles.pressed]}
    >
      <Text style={styles.findText}>{tr("Choose day & time")}</Text>
      <Icon name="arrowRight" size={20} color={colors.onAccent} strokeWidth={2.4} />
    </Pressable>
  ) : (
    <>
      {location && (needPhotos || needDescription || uploading) ? (
        <Text style={styles.footHint} accessibilityLiveRegion="polite">
          {uploading
            ? tr("Uploading… wait a moment.")
            : [needDescription ? (js?.voiceNoteEnabled ? "describe the work or add a voice note" : "describe the work") : null,
               needPhotos ? `add ${needPhotos} more photo${needPhotos === 1 ? "" : "s"}` : null]
                .filter(Boolean).join(" and ").replace(/^./, (c) => c.toUpperCase()) + tr(" to find a worker.")}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !canFind, busy: find.isPending }}
        disabled={!canFind || find.isPending}
        onPress={submit}
        style={({ pressed }) => [styles.findBtn, (!canFind || find.isPending) && styles.dim, pressed && styles.pressed]}
      >
        <Text style={styles.findText}>{find.isPending ? tr("Starting the search…") : tr("Find worker")}</Text>
        <Icon name="arrowRight" size={20} color={colors.onAccent} strokeWidth={2.4} />
      </Pressable>
    </>
  );

  return (
    <Screen footer={findButton}>
      <View style={styles.serviceRow}>
        <ServiceChip name={category.categoryName} />
        <Button title={tr("Change service")} variant="link" onPress={() => navigation.navigate("SelectCategory")} style={styles.linkBtn} />
      </View>

      {scheduleOn && !preferred ? (
        <View style={styles.whenRow} accessibilityRole="tablist">
          {[false, true].map((v) => (
            <Pressable key={String(v)} accessibilityRole="tab" accessibilityState={{ selected: later === v }} onPress={() => setLater(v)}
              style={({ pressed }) => [styles.whenBtn, later === v && styles.whenOn, pressed && styles.pressed]}>
              <Text style={[styles.whenText, later === v && styles.whenTextOn]}>{v ? `📅 ${tr("Later")}` : `⚡ ${tr("Now")}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {preferred ? (
        // Same worker again (2026-12-31): he alone gets the job first, then anyone nearby.
        <View style={styles.sameRow} accessible accessibilityLabel={tr("{name} gets the job first", { name: preferred.name })}>
          <Text style={styles.sameText}>🔁 {tr("{name} gets the job first", { name: preferred.name })} ({preferred.seconds} s)</Text>
          <Button title={tr("Anyone nearby")} variant="link" onPress={() => useBookingDraft.getState().clearPreferredWorker()} style={styles.linkBtn} />
        </View>
      ) : null}

      {/* The place in one row; "Change" opens a small popup (GPS / map). */}
      <Pressable accessibilityRole="button" onPress={() => setPlaceOpen(true)} style={({ pressed }) => [styles.placeRow, pressed && styles.pressed]}>
        <View style={styles.placeIcon}><Icon name={location?.source === "MAP" ? "pin" : "crosshair"} size={22} color={colors.chipInk} /></View>
        <View style={styles.flex}>
          <Text style={styles.mapTitle} numberOfLines={1}>
            {location ? (location.source === "GPS" ? tr("Current location (GPS)") : tr("Place chosen on the map")) : tr("No location yet")}
          </Text>
          <Text style={styles.mapSub} numberOfLines={1}>
            {location
              ? location.source === "GPS" && location.accuracyMeters !== null ? `GPS · ${tr("about")} ${Math.round(location.accuracyMeters)} m` : tr("Pin on the map")
              : tr("Tap to use your location or the map")}
          </Text>
        </View>
        <Text style={styles.change}>{location ? tr("Change") : tr("Set")}</Text>
      </Pressable>

      {location && area.data && !area.data.canBook ? (
        <AreaClosedCard check={area.data} latitude={location.latitude} longitude={location.longitude} categoryId={category.categoryId} />
      ) : null}
      {gpsTooInaccurate ? (
        <Banner tone="warning" text={`GPS accuracy is ${Math.round(location?.accuracyMeters ?? 0)} m – it must be ${MAX_GPS_ACCURACY_M} m or better. Tap the place to refresh${mapsEnabled ? tr(", or choose the place on the map") : ""}.`} />
      ) : null}
      {gpsTooOld ? <Banner tone="warning" text={tr("This GPS location is old. Refresh it before finding a worker.")} /> : null}
      {gpsError && (gpsError.kind === "denied" || gpsError.kind === "services_off") ? (
        <LocationAccessCard purpose={tr("to find workers near you")} onReady={() => void readGps()}
          onChooseMap={mapsEnabled ? () => navigation.navigate("MapPicker") : undefined} />
      ) : gpsError ? <Banner tone="error" text={gpsError.message} /> : null}

      <TextField
        label={jobDetailsOn && js?.descriptionRequired ? tr("What's the problem?") : tr("What's the problem? (optional)")}
        placeholder={tr("e.g. Bedroom fan not working")}
        value={notes}
        onChangeText={setNotes}
        multiline
        tamil
        maxLength={NOTES_MAX + 50}
        style={styles.notes}
        error={notesTooLong ? `At most ${NOTES_MAX} characters.` : undefined}
      />
      {jobDetailsOn && js?.voiceToTextEnabled ? (
        <SpeakToText compact onText={(t) => setNotes((n) => (n.trim() ? `${n.trim()} ${t}` : t))} />
      ) : null}
      {jobDetailsOn && js && !isLater ? <JobDetailsEditor compact settings={js} draft={draft} setDraft={setDraft} /> : null}

      {!areaClosed ? <PriceGuideLine categoryId={category.categoryId} latitude={location?.latitude} longitude={location?.longitude} /> : null}

      {find.error && !runningId ? <Banner tone="error" text={errorText(find.error)} /> : null}
      {unpaidId ? (
        <Button title={`Open booking #${unpaidId} to confirm the payment`} variant="secondary"
          onPress={() => navigation.navigate("BookingProgress", { bookingId: unpaidId })} style={styles.gap} />
      ) : null}
      {runningId ? (
        <>
          <Banner tone="warning" text={find.error?.message ?? tr("You already have a search running.")} />
          <Button title={tr("Open the running search")} variant="secondary"
            onPress={() => navigation.replace("BookingProgress", { bookingId: runningId })} style={styles.gap} />
        </>
      ) : null}

      <View style={styles.privacy}>
        <Icon name="shieldCheck" size={16} color={colors.success} />
        <Text style={styles.privacyText}>{tr("Workers see only the distance until you choose. No phone number or address in the text, please.")}</Text>
      </View>
      {find.error?.isNetworkError ? (
        <Text style={styles.hint}>{tr("Tapping again is safe: the same request will not create a second booking.")}</Text>
      ) : null}

      {placeOpen ? (
        <ActionPopup kind="location" onClose={() => setPlaceOpen(false)} accessibilityLabel={tr("Where do you need the service?")}>
          <Text style={styles.popupTitle}>{tr("Where do you need the service?")}</Text>
          <PopupButton tone="main" height={56} loading={gpsBusy}
            title={`🎯 ${location?.source === "GPS" ? tr("Refresh my location") : tr("Use my location")}`}
            onPress={() => void readGps().then(() => setPlaceOpen(false))} />
          {mapsEnabled ? (
            <PopupButton height={52} title={`🗺 ${location?.source === "MAP" ? tr("Move the pin") : tr("Choose on map")}`}
              onPress={() => { setPlaceOpen(false); navigation.navigate("MapPicker"); }} />
          ) : <Text style={styles.hint}>{tr("Choosing the place on a map will be available once the map is set up.")}</Text>}
        </ActionPopup>
      ) : null}
    </Screen>
  );
}

function toRequest(categoryId: number, loc: DraftLocation, notes: string, key: string, attachmentIds: number[]): CreateBookingRequest {
  const trimmed = notes.trim();
  return {
    categoryId,
    locationSource: loc.source,
    latitude: loc.latitude,
    longitude: loc.longitude,
    ...(loc.source === "GPS" && loc.accuracyMeters !== null ? { accuracyMeters: loc.accuracyMeters } : {}),
    capturedAt: new Date(loc.capturedAt).toISOString(),
    ...(trimmed ? { notes: trimmed } : {}),
    ...(attachmentIds.length ? { attachmentIds } : {}),
    idempotencyKey: key
  };
}

function errorText(error: ApiError) {
  // GPS_NOT_ACCURATE / GPS_TOO_OLD messages from the API already say what to do.
  if (error.code === "ACCOUNT_INACTIVE") return "Your account is not active. Please contact support.";
  if (error.code === "AREA_NOT_LIVE" || error.code === "AREA_PAUSED") return `${error.message} Tap “Notify me” above to know when it opens.`;
  return error.message;
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  whenRow: { flexDirection: "row", gap: 6, padding: 4, borderRadius: 16, backgroundColor: c.surfaceAlt, marginBottom: 12 },
  whenBtn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  whenOn: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  whenText: { fontFamily: fonts.bold, fontSize: 15, color: c.muted },
  whenTextOn: { color: c.text },
  sameRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: c.chipBg },
  sameText: { flex: 1, fontFamily: fonts.bold, fontSize: 13, color: c.chipInk },
  serviceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 },
  linkBtn: { minHeight: 44, paddingHorizontal: 0 },
  h1: { fontFamily: fonts.extrabold, fontSize: 25, lineHeight: 29, letterSpacing: -0.6, color: c.text, marginBottom: 16 },
  mapCard: {
    height: 186,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 14
  },
  mapInfo: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  mapTitle: { fontFamily: fonts.bold, fontSize: 15, color: c.text },
  placeRow: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, marginBottom: 14 },
  placeIcon: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  change: { fontFamily: fonts.extrabold, fontSize: 14, color: c.link, paddingHorizontal: 4 },
  footHint: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted, textAlign: "center" },
  popupTitle: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text, textAlign: "center" },
  mapSub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  choices: { flexDirection: "row", gap: 10, marginBottom: 16 },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: c.muted, marginBottom: 16 },
  gap: { marginBottom: 16 },
  notes: { minHeight: 76, textAlignVertical: "top" },
  privacy: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 12 },
  privacyText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted },
  findBtn: {
    height: 58,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.accent
  },
  findText: { fontFamily: fonts.extrabold, fontSize: 17, color: c.onAccent },
  dim: { opacity: 0.5 },
  pressed: { opacity: 0.88 }
}));
