import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import { answerMaterialBill, answerScope, checkArea, getPriceGuide, joinWaitlist } from "../../api/priceLock";
import type { AreaCheck, Booking, PriceGuide } from "../../api/types";
import { BillLine, BookingPhoto, money, SCOPE_REASON_TEXT } from "../../components/PriceLock";
import { Banner, Button } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Panel, PanelTitle } from "./customerUi";
import { tr } from "../../i18n";

function useBookingRefresh(bookingId: number) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ["booking", bookingId] });
    void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
  };
}

/** Material bills the worker added. Pending ones need the customer's answer; approved ones are paid at cost. */
export function MaterialBillsCard({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const refresh = useBookingRefresh(booking.bookingId);
  const bills = booking.price?.materialBills ?? [];
  const answer = useMutation<void, ApiError, { billId: number; approve: boolean }>({
    mutationFn: ({ billId, approve }) => answerMaterialBill(booking.bookingId, billId, approve),
    onSettled: refresh
  });
  if (!bills.length) return null;
  const pending = bills.filter((b) => b.status === "PENDING");

  const refuse = (billId: number, amount: number) =>
    Alert.alert("Refuse this bill?", `You will not pay ${money(amount)} for these materials. Talk to the worker first if you are not sure.`, [
      { text: "Back", style: "cancel" },
      { text: "Refuse", style: "destructive", onPress: () => answer.mutate({ billId, approve: false }) }
    ]);

  return (
    <Panel highlight={pending.length > 0}>
      <PanelTitle icon="list" title={pending.length ? tr("Materials bill to check") : tr("Materials bills")} />
      {pending.length ? (
        <Text style={styles.small}>{tr("The worker bought materials for your job. Check the bill photo. Approved bills are added at cost; the work price does not change.")}</Text>
      ) : null}
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
      {bills.map((b) => (
        <BillLine key={b.billId} bookingId={booking.bookingId} bill={b}>
          {b.status === "PENDING" ? (
            <View style={styles.row}>
              <Button title={tr("Approve")} onPress={() => answer.mutate({ billId: b.billId, approve: true })} style={styles.flex}
                loading={answer.isPending && answer.variables?.billId === b.billId && answer.variables.approve} disabled={answer.isPending} />
              <Button title={tr("Refuse")} variant="secondary" onPress={() => refuse(b.billId, b.amount)} style={styles.flex} disabled={answer.isPending} />
            </View>
          ) : null}
        </BillLine>
      ))}
    </Panel>
  );
}

/** "Job is different": the price stays. Customer: only the work I described, or end now and pay the travel charge. */
export function ScopeReportCard({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const refresh = useBookingRefresh(booking.bookingId);
  const report = booking.price?.scopeReport;
  const answer = useMutation<void, ApiError, "DESCRIBED_ONLY" | "END">({
    mutationFn: (choice) => answerScope(booking.bookingId, report!.reportId, choice),
    onSettled: refresh
  });
  if (!report || report.status !== "OPEN") return null;
  const travel = booking.price?.travelCharge ?? booking.price?.visitCharge ?? 0;
  const firstName = booking.worker?.fullName.split(/\s+/)[0] ?? "The worker";

  const end = () =>
    Alert.alert("End the job now?", `${firstName} leaves without doing the work. You pay only the travel charge ${money(travel)}.`, [
      { text: "Back", style: "cancel" },
      { text: "End and pay travel", style: "destructive", onPress: () => answer.mutate("END") }
    ]);

  return (
    <Panel highlight>
      <PanelTitle icon="alert" title={tr("The job is different")} />
      <Text style={styles.body}>
        {firstName} {tr("says:")}{" "}{SCOPE_REASON_TEXT[report.reason] ?? report.reason}.{report.note ? ` “${report.note}”` : ""}
      </Text>
      {report.attachmentId ? <BookingPhoto bookingId={booking.bookingId} attachmentId={report.attachmentId} label={tr("Photo of the work")} /> : null}
      <Text style={styles.small}>{tr("The agreed price does not change. Choose what to do:")}</Text>
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
      <Button title={tr("Do only the work I described")} onPress={() => answer.mutate("DESCRIBED_ONLY")}
        loading={answer.isPending && answer.variables === "DESCRIBED_ONLY"} disabled={answer.isPending} />
      <Button title={`End now · pay travel ${money(travel)}`} variant="secondary" onPress={end}
        loading={answer.isPending && answer.variables === "END"} disabled={answer.isPending} />
      <Text style={styles.small}>{tr("For extra work, make a new booking after this one.")}</Text>
    </Panel>
  );
}

/** Fixed-price service while searching: no prices to choose, the first worker who accepts comes. */
export function FixedPriceSearching({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const guide = usePriceGuide(booking.categoryId, booking.location.latitude, booking.location.longitude);
  const g = guide.data;
  return (
    <Panel>
      <PanelTitle icon="rupee" title={tr("Fixed price")} />
      <Text style={styles.body}>
        {g?.fixedPrice != null ? `Labour ${money(g.fixedPrice)}` : tr("Labour at the fixed price")}
        {g?.travelChargeOn ? ` + travel (${travelRule(g)})` : ""}{tr(". The first nearby worker who accepts comes; the price is locked.")}</Text>
      <Text style={styles.small}>{g?.materialsNote ?? tr("Materials are not included – you buy them.")}</Text>
    </Panel>
  );
}

export function travelRule(g: Pick<PriceGuide, "travelPerKm" | "travelFreeKm" | "travelMax">) {
  return `${money(g.travelPerKm)}/km${g.travelFreeKm > 0 ? ` after the first ${g.travelFreeKm} km` : ""}, at most ${money(g.travelMax)}`;
}

export function usePriceGuide(categoryId: number | undefined, latitude?: number, longitude?: number) {
  return useQuery<PriceGuide, ApiError>({
    queryKey: ["priceGuide", categoryId, latitude?.toFixed(2), longitude?.toFixed(2)],
    queryFn: () => getPriceGuide(categoryId!, latitude, longitude),
    enabled: !!categoryId,
    staleTime: 5 * 60_000,
    retry: 1
  });
}

/** Before "Find worker": the usual labour price nearby, how travel is charged, materials not included. */
export function PriceGuideLine({ categoryId, latitude, longitude }: { categoryId: number; latitude?: number; longitude?: number }) {
  const styles = useStyles();
  const guide = usePriceGuide(categoryId, latitude, longitude);
  const g = guide.data;
  if (!g) return null;
  const labour = g.fixedPrice != null
    ? `Fixed price ${money(g.fixedPrice)}`
    : g.typicalFrom != null && g.typicalTo != null
      ? `Usual price nearby ${money(g.typicalFrom)}${g.typicalTo !== g.typicalFrom ? `–${money(g.typicalTo)}` : ""}`
      : "Workers send their price; you choose";
  return (
    <View style={styles.guide} accessible accessibilityRole="text">
      <Text style={styles.guideMain}>{labour}</Text>
      <Text style={styles.small}>
        {g.travelChargeOn ? `Travel: ${travelRule(g)}. ` : ""}{g.materialsNote}
      </Text>
    </View>
  );
}

/** Customer: is this place inside a LIVE area? */
export function useAreaCheck(latitude?: number, longitude?: number) {
  return useQuery<AreaCheck, ApiError>({
    queryKey: ["areaCheck", latitude?.toFixed(4), longitude?.toFixed(4)],
    queryFn: () => checkArea(latitude!, longitude!),
    enabled: latitude != null && longitude != null,
    staleTime: 60_000,
    retry: 1
  });
}

/** Shown instead of "Find worker" when the place is not in a LIVE area: coming soon + "Notify me". */
export function AreaClosedCard({ check, latitude, longitude, categoryId }: {
  check: AreaCheck; latitude: number; longitude: number; categoryId?: number;
}) {
  const styles = useStyles();
  const [saved, setSaved] = useState<string | null>(null);
  const notify = useMutation<{ saved: boolean; message: string }, ApiError, void>({
    mutationFn: () => joinWaitlist({ latitude, longitude, categoryId: categoryId ?? null }),
    onSuccess: (r) => setSaved(r.message || "Saved. We will tell you when MaasilV opens here.")
  });
  const title = check.code === "PAUSED" ? "Paused in this area" : check.code === "NOT_LIVE_YET" ? "Coming soon here" : "Not in our area yet";
  const live = check.liveAreas.map((a) => a.name).join(", ");
  return (
    <Panel highlight>
      <PanelTitle icon="pin" title={title} />
      <Text style={styles.body}>{check.message}</Text>
      {check.nearestLive && check.nearestLiveKm != null ? (
        <Text style={styles.small}>{tr("Nearest open area:")}{" "}{check.nearestLive.name} ({check.nearestLiveKm.toFixed(1)} {tr("km away).")}</Text>
      ) : null}
      {live ? <Text style={styles.small}>{tr("Open now:")}{" "}{live}.</Text> : null}
      {saved ? <Banner tone="success" text={saved} /> : (
        <Button title={tr("Notify me when it opens")} onPress={() => notify.mutate()} loading={notify.isPending} />
      )}
      {notify.error ? <Banner tone="error" text={notify.error.message} /> : null}
    </Panel>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8, marginTop: 6 },
  body: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  guide: { gap: 2, padding: 12, borderRadius: 14, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border, marginBottom: 14 },
  guideMain: { fontFamily: fonts.bold, fontSize: 14, color: c.text }
}));
