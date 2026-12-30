import { useState, type ReactNode } from "react";
import { Linking, Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Booking } from "../../api/types";
import { ActionPopup } from "../../components/ActionPopup";
import { money, PriceBreakdown } from "../../components/PriceLock";
import { mapsEnabled } from "../../config/env";
import { tr } from "../../i18n";
import { fonts, makeStyles } from "../../theme";
import { WorkerProfileSheet } from "./ActivityCard";
import { Avatar, MapArt } from "./customerUi";
import { LocationConsentCard } from "./LocationConsentCard";
import { headlineFor, TrackingMap, useWorkerLocation } from "./TrackingCard";
import { StepBar, type StepItem } from "../../components/StepBar";

/** The six steps after a worker is assigned (the bar at the top of the trip sheet). */
const STEP_LABELS = ["Assigned", "Place", "On way", "Arrived", "Working", "Done"];
const STEP_TITLES = ["Worker assigned", "You shared the place", "On the way", "Arrived", "Work in progress", "Done – pay & rate"];
const STEP_STATUSES = [["WORKER_ASSIGNED", "AWAITING_CUSTOMER_LOCATION_CONSENT"], ["LOCATION_SHARED"], ["WORKER_ON_THE_WAY"], ["WORKER_ARRIVED"], ["IN_PROGRESS"], ["COMPLETED"]];

/** Steps with the time each one happened (from the booking timeline). */
function tripSteps(booking: Booking): StepItem[] {
  const tl = booking.timeline ?? [];
  return STEP_LABELS.map((label, i) => ({
    label,
    title: STEP_TITLES[i],
    at: tl.find((t) => STEP_STATUSES[i].includes(t.lifecycleStatus))?.at ?? null
  }));
}
function stepIndex(lifecycle: string) {
  switch (lifecycle) {
    case "AWAITING_CUSTOMER_LOCATION_CONSENT":
    case "LOCATION_SHARED": return 1;
    case "WORKER_ON_THE_WAY": return 2;
    case "WORKER_ARRIVED": return 3;
    case "IN_PROGRESS": return 4;
    case "COMPLETED": return 5;
    default: return 0;
  }
}

interface Props {
  booking: Booking;
  /** Popups and "Later" strips from the booking screen (price change, bills …). */
  popupLayer: ReactNode;
  strips: ReactNode;
  /** Timeline, live state, help – shown in the "⋯" popup. */
  details: ReactNode;
  sos: ReactNode;
  canCancel: boolean;
  cancelling: boolean;
  onCancel: () => void;
}

/**
 * Worker assigned → done: one screen, no scrolling. A big map behind, one small sheet at the bottom with the status,
 * the time, the worker and 📞. Price, profile, place and timeline open as popups. Sharing the place is its own popup
 * the moment the worker is assigned.
 */
export function TripView({ booking, popupLayer, strips, details, sos, canCancel, cancelling, onCancel }: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { location, travelling } = useWorkerLocation(booking);
  const [sharedPoint, setSharedPoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [open, setOpen] = useState<null | "price" | "profile" | "place" | "more">(null);
  const w = booking.worker;
  const firstName = w?.fullName.split(/\s+/)[0] ?? tr("The worker");
  const status = booking.lifecycleStatus;
  const awaitingConsent = status === "AWAITING_CUSTOMER_LOCATION_CONSENT";
  const canCorrect = !awaitingConsent && booking.allowedActions.includes("SHARE_LOCATION");
  const current = stepIndex(status);
  const target = sharedPoint ?? { latitude: booking.location.latitude, longitude: booking.location.longitude };
  const pos = location.data ?? null;
  const price = booking.price;
  const lockedAmount = price?.totalToPay ?? price?.agreedAmount ?? null;

  return (
    <View style={styles.root}>
      {mapsEnabled ? (
        <TrackingMap full target={target} worker={travelling ? pos : null} bottomPadding={360} />
      ) : (
        <View style={styles.mapFallback}><MapArt width={width} height={height} /></View>
      )}

      <View style={[styles.top, { top: 10 }]} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          <View style={styles.flex} />
          <View>{sos}</View>
        </View>
        {strips}
      </View>

      <View style={[styles.sheet, { paddingBottom: insets.bottom + 14 }]}>
        <View style={styles.grip} />
        <StepBar steps={tripSteps(booking)} current={current}
          subheading={`#${booking.bookingId} · ${booking.categoryName}${lockedAmount != null ? ` · ${money(lockedAmount)}` : ""}`} />

        <View style={styles.statusRow}>
          <View style={styles.flex}>
            <Text style={styles.status} numberOfLines={2}>{headlineFor(status, firstName)}</Text>
            <Text style={styles.sub} numberOfLines={1}>
              {awaitingConsent ? tr("Share your place so the worker can come") : tr("Your place is shown to the worker only")}
            </Text>
          </View>
          {pos && travelling ? (
            <View style={styles.eta}>
              <Text style={styles.etaValue}>{pos.etaMinutes != null ? `~${pos.etaMinutes}` : tr("Here")}</Text>
              <Text style={styles.etaLabel}>{pos.etaMinutes != null ? `${tr("min")} · ` : ""}{pos.estimatedRoadKm.toFixed(1)} km</Text>
            </View>
          ) : null}
        </View>

        {w ? (
          <View style={styles.worker}>
            <Avatar name={w.fullName} size={44} />
            <View style={styles.flex}>
              <Text style={styles.workerName} numberOfLines={1}>{w.fullName} ✓</Text>
              <Text style={styles.sub} numberOfLines={1}>
                {w.averageRating != null && w.totalRatings > 0 ? `★ ${w.averageRating.toFixed(1)}` : tr("New worker")}
                {lockedAmount != null ? ` · 🔒 ${money(lockedAmount)}` : ""}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Profile")} onPress={() => setOpen("profile")} hitSlop={6}
              style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
              <Text style={styles.roundInfo}>ⓘ</Text>
            </Pressable>
            {w.mobileNumber ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr("Call")} ${w.fullName}`} hitSlop={6}
                onPress={() => void Linking.openURL(`tel:${w.mobileNumber}`)} style={({ pressed }) => [styles.round, styles.call, pressed && styles.pressed]}>
                <Text style={styles.callIcon}>📞</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footer}>
          {canCancel ? (
            <Pressable accessibilityRole="button" onPress={onCancel} disabled={cancelling} hitSlop={8}>
              <Text style={[styles.link, styles.danger]}>{cancelling ? tr("Cancelling…") : tr("Cancel")}</Text>
            </Pressable>
          ) : <View />}
          <Pressable accessibilityRole="button" onPress={() => setOpen("more")} hitSlop={8}>
            <Text style={styles.link}>⋯ {tr("Price, place, help")}</Text>
          </Pressable>
        </View>
      </View>

      {/* Sharing the exact place: its own popup the moment the worker is assigned (no "Later" – the worker needs it). */}
      {awaitingConsent ? (
        <ActionPopup kind="location" accessibilityLabel={tr("Share your exact place")}>
          <Text style={styles.popupKicker}>✓ {firstName} {tr("took the job")}{lockedAmount != null ? ` · ${money(lockedAmount)}` : ""}</Text>
          <LocationConsentCard booking={booking} onShared={setSharedPoint} />
        </ActionPopup>
      ) : popupLayer}

      {open === "price" && price ? (
        <ActionPopup kind="price" onClose={() => setOpen(null)} accessibilityLabel={tr("Price")}>
          <PriceBreakdown price={price} />
        </ActionPopup>
      ) : null}
      {open === "place" ? (
        <ActionPopup kind="location" onClose={() => setOpen(null)} accessibilityLabel={tr("Change the work location")}>
          <LocationConsentCard booking={booking} correction onShared={(p) => { setSharedPoint(p); setOpen(null); }} />
        </ActionPopup>
      ) : null}
      {open === "more" ? (
        <ActionPopup kind="menu" onClose={() => setOpen(null)} accessibilityLabel={tr("Price, place, help")}>
          {price ? <PriceBreakdown price={price} /> : null}
          {canCorrect ? (
            <Pressable accessibilityRole="button" onPress={() => setOpen("place")} style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
              <Text style={styles.menuRowText}>📍 {tr("Change the work location")} ›</Text>
            </Pressable>
          ) : null}
          {details}
        </ActionPopup>
      ) : null}
      <WorkerProfileSheet bookingId={booking.bookingId} visible={open === "profile"} onClose={() => setOpen(null)} />
    </View>
  );
}

const useStyles = makeStyles((c, dark) => ({
  root: { flex: 1, backgroundColor: c.background },
  flex: { flex: 1, minWidth: 0 },
  mapFallback: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  top: { position: "absolute", left: 12, right: 12, gap: 8 },
  topRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  toast: {
    flex: 1, minHeight: 40, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: "#2E9E5B",
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 5
  },
  toastText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: "#FFFFFF" },
  sheet: {
    position: "absolute", left: 0, right: 0, bottom: 0, gap: 12, paddingTop: 10, paddingHorizontal: 18, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    backgroundColor: c.surface, shadowColor: "#000", shadowOpacity: dark ? 0.5 : 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: -6 }, elevation: 14
  },
  grip: { alignSelf: "center", width: 40, height: 5, borderRadius: 999, backgroundColor: c.border },
  steps: { gap: 5 },
  bars: { flexDirection: "row", gap: 4 },
  bar: { flex: 1, height: 6, borderRadius: 999 },
  barLabel: { flex: 1, textAlign: "center", fontFamily: fonts.bold, fontSize: 9.5, color: c.muted },
  barLabelNow: { color: c.text, fontFamily: fonts.extrabold },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  status: { fontFamily: fonts.extrabold, fontSize: 19, lineHeight: 24, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted },
  eta: { alignItems: "flex-end" },
  etaValue: { fontFamily: fonts.extrabold, fontSize: 24, lineHeight: 28, color: c.text },
  etaLabel: { fontFamily: fonts.medium, fontSize: 11.5, color: c.muted },
  worker: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 18, backgroundColor: c.surfaceAlt },
  workerName: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  round: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  roundInfo: { fontFamily: fonts.extrabold, fontSize: 18, color: c.link },
  call: { backgroundColor: "#2E9E5B", borderColor: "#2E9E5B" },
  callIcon: { fontSize: 19 },
  chips: { flexDirection: "row", gap: 8 },
  chip: { flex: 1, minHeight: 40, paddingHorizontal: 8, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  chipGreen: { backgroundColor: c.successBg },
  chipGreenText: { color: c.success },
  chipBlue: { backgroundColor: c.infoBg },
  chipBlueText: { color: dark ? "#9CC7F0" : "#1B4F80" },
  chipText: { fontFamily: fonts.extrabold, fontSize: 13 },
  footer: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 30 },
  link: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  danger: { color: c.danger },
  menuRow: { minHeight: 48, paddingHorizontal: 14, borderRadius: 14, justifyContent: "center", backgroundColor: c.infoBg },
  menuRowText: { fontFamily: fonts.extrabold, fontSize: 14, color: dark ? "#9CC7F0" : "#1B4F80" },
  popupKicker: { fontFamily: fonts.extrabold, fontSize: 13, color: c.success, textAlign: "center" },
  pressed: { opacity: 0.8 }
}));
