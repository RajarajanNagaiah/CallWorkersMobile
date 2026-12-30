import * as ImagePicker from "expo-image-picker";
import { useState, type ReactNode } from "react";
import { Alert, Image, Pressable, Text, View } from "react-native";

import { attachmentSource } from "../api/jobDetails";
import { bookingPhotoUrl, uploadJobPhoto } from "../api/priceLock";
import type { BookingPrice, MaterialBill } from "../api/types";
import { fonts, makeStyles, useTheme } from "../theme";
import { Icon } from "./brand";
import { PhotoViewer, preparePhoto } from "./JobDetails";
import { tr } from "../i18n";

export const money = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** "Labour ₹500 + Travel ₹13 (2.3 km)". Null when the price has no parts (older bookings, price at the place). */
export function priceParts(p: { labourAmount?: number | null; travelCharge?: number | null; travelDistanceKm?: number | null }) {
  if (p.labourAmount == null) return null;
  const travel = p.travelCharge != null && p.travelCharge > 0
    ? ` + Travel ${money(p.travelCharge)}${p.travelDistanceKm != null ? ` (${p.travelDistanceKm.toFixed(1)} km)` : ""}`
    : p.travelCharge === 0 ? " + Travel free" : "";
  return `Labour ${money(p.labourAmount)}${travel}`;
}

export const BILL_STATUS_TEXT: Record<string, string> = {
  PENDING: "Waiting for the customer",
  APPROVED: "Approved",
  REFUSED: "Refused",
  CANCELLED: "Withdrawn"
};

export const SCOPE_REASON_TEXT: Record<string, string> = {
  MORE_WORK: "More work than described",
  DIFFERENT_WORK: "Different work than described",
  UNSAFE: "Not safe to do",
  OTHER: "Other"
};

/**
 * The agreed price, part by part: labour, travel, approved material bills and what is paid in the end.
 * The server works every number out; the app only shows them.
 */
export function PriceBreakdown({ price, title = "Price" }: { price: BookingPrice; title?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const labour = price.labourAmount ?? null;
  const travel = price.travelCharge ?? null;
  const materials = price.materialsApproved ?? 0;
  const total = price.totalToPay ?? price.finalAmount ?? price.agreedAmount ?? null;
  if (labour == null && total == null && travel == null) return null;

  return (
    <View style={styles.box} accessible accessibilityLabel={`${title}. ${labour != null ? `Labour ${labour} rupees. ` : ""}${travel != null ? `Travel ${travel} rupees. ` : ""}${materials ? `Materials ${materials} rupees. ` : ""}${total != null ? `Total ${total} rupees.` : ""}`}>
      <View style={styles.head}>
        <Text style={styles.title}>{title}</Text>
        {price.priceLocked ? (
          <View style={styles.lock}>
            <Icon name="lock" size={13} color={colors.success} strokeWidth={2.4} />
            <Text style={styles.lockText}>{tr("Locked")}</Text>
          </View>
        ) : null}
      </View>
      {price.visitOnly ? (
        <Row label={tr("Travel / visit only")} value={money(price.finalAmount ?? travel ?? price.visitCharge ?? 0)} />
      ) : (
        <>
          {labour != null ? <Row label={tr("Labour")} value={money(labour)} /> : null}
          {travel != null ? (
            <Row label={`Travel${price.travelDistanceKm != null ? ` · ${price.travelDistanceKm.toFixed(1)} km` : ""}`}
              value={travel > 0 ? money(travel) : "Free"} />
          ) : null}
        </>
      )}
      {materials > 0 ? <Row label={tr("Materials (bills approved)")} value={money(materials)} /> : null}
      {total != null ? (
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>{price.finalAmount != null ? tr("Total to pay") : tr("Total")}</Text>
          <Text style={styles.total}>{money(total)}</Text>
        </View>
      ) : null}
      {price.cancellationCharge != null && price.cancellationCharge > 0 ? (
        <Text style={styles.note}>{tr("Cancelled after the worker set off: travel charge")}{" "}{money(price.cancellationCharge)}.</Text>
      ) : null}
      <Text style={styles.note}>{price.materialsNote || tr("Materials are not included – the customer buys them.")}</Text>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** Small photo of a bill / report; tap to open full screen. */
export function BookingPhoto({ bookingId, attachmentId, label }: { bookingId: number; attachmentId: number; label: string }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const url = bookingPhotoUrl(bookingId, attachmentId);
  return (
    <>
      <Pressable accessibilityRole="imagebutton" accessibilityLabel={`${label}. Open`} onPress={() => setOpen(true)}>
        <Image source={attachmentSource(url)} style={styles.thumb} />
      </Pressable>
      <PhotoViewer uri={open ? url : null} onClose={() => setOpen(false)} />
    </>
  );
}

/** One material bill line (amount, note, status, photo). */
export function BillLine({ bookingId, bill, children }: { bookingId: number; bill: MaterialBill; children?: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tone = bill.status === "APPROVED" ? colors.success : bill.status === "PENDING" ? colors.warning : colors.muted;
  return (
    <View style={styles.bill}>
      {bill.attachmentId ? <BookingPhoto bookingId={bookingId} attachmentId={bill.attachmentId} label={`Bill ${money(bill.amount)}`} /> : null}
      <View style={styles.flex}>
        <Text style={styles.billAmount}>{money(bill.amount)}</Text>
        {bill.note ? <Text style={styles.label}>{bill.note}</Text> : null}
        <Text style={[styles.billStatus, { color: tone }]}>{BILL_STATUS_TEXT[bill.status] ?? bill.status}</Text>
        {children}
      </View>
    </View>
  );
}

/** Worker: take or choose a photo, shrink it (no location data) and upload it for this job. Returns the id, or null. */
export async function pickJobPhoto(requestId: number, purpose: "MATERIAL_BILL" | "SCOPE_REPORT"): Promise<number | null> {
  const from = await new Promise<"camera" | "library" | null>((resolve) =>
    Alert.alert("Add a photo", purpose === "MATERIAL_BILL" ? "A clear photo of the shop bill." : "A photo of the work.", [
      { text: "Camera", onPress: () => resolve("camera") },
      { text: "Gallery", onPress: () => resolve("library") },
      { text: "Cancel", style: "cancel", onPress: () => resolve(null) }
    ], { cancelable: true, onDismiss: () => resolve(null) }));
  if (!from) return null;
  if (from === "camera") {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error("Camera permission is off. Allow it in the phone settings.");
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };
  const result = from === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets[0]) return null;
  const prepared = await preparePhoto(result.assets[0].uri);
  const res = await uploadJobPhoto(requestId, purpose, { uri: prepared, name: "photo.jpg", type: "image/jpeg" });
  return res.attachmentId;
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  box: { gap: 6, padding: 14, borderRadius: 16, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 2 },
  title: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  lock: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: c.successBg },
  lockText: { fontFamily: fonts.bold, fontSize: 11, color: c.success },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  label: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  value: { fontFamily: fonts.semibold, fontSize: 13, color: c.text },
  totalRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10, paddingTop: 6, marginTop: 2, borderTopWidth: 1, borderTopColor: c.border },
  totalLabel: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  total: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  note: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  thumb: { width: 56, height: 56, borderRadius: 10, backgroundColor: c.border },
  bill: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  billAmount: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  billStatus: { fontFamily: fonts.semibold, fontSize: 12 }
}));
