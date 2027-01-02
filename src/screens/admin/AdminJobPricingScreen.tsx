import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { getDispatchSettings, updateDispatchSetting } from "../../api/admin";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { InfoTip } from "../../admin/InfoTip";
import type { ApiError } from "../../api/client";
import type { DispatchSettingItem, DispatchSettingsResponse } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { SectionTitle, Sheet } from "./adminKit";
import { tr } from "../../i18n";

const KEY = ["admin", "dispatch-settings"];

/** Price modes A and B work once the price step is built; until then only Off can be chosen. */
const PRICE_MODES_READY = true;

type Row = { key: string; title: string; sub?: string; kind: "toggle" | "number"; unit?: string };

const JOB_DETAILS: Row[] = [
  { key: "DescriptionRequired", title: "Job description required", sub: "Typed text, voice-to-text or a voice note", kind: "toggle" },
  { key: "VoiceToTextEnabled", title: "Voice to text (Tamil, English)", sub: "Mic button that writes speech as text", kind: "toggle" },
  { key: "VoiceNoteEnabled", title: "Voice note", sub: "Customer may add a recorded note", kind: "toggle" },
  { key: "VoiceNoteMaxSeconds", title: "Longest voice note", kind: "number", unit: "s" },
  { key: "PhotosRequired", title: "Photos required", sub: "At least the number below", kind: "toggle" },
  { key: "MinPhotos", title: "Fewest photos", kind: "number" },
  { key: "MaxPhotos", title: "Most photos", kind: "number" }
];

const PRICING: Row[] = [
  { key: "QuoteSecondsPerTier", title: "Quote time per tier", sub: "B: workers send prices", kind: "number", unit: "s" },
  { key: "QuotesShown", title: "Prices shown", sub: "B: customer sees up to", kind: "number" },
  { key: "CustomerDecisionSeconds", title: "Customer decision time", sub: "Worker waits at most this", kind: "number", unit: "s" },
  { key: "OneOpenQuotePerWorker", title: "One open price per worker", sub: "No new invitations while a price waits", kind: "toggle" },
  { key: "BargainEnabled", title: "Ask lower price (1 round)", sub: "Customer may ask once", kind: "toggle" },
  { key: "BargainMaxPercent", title: "Lowest ask", sub: "% below the worker's price", kind: "number", unit: "%" },
  { key: "VisitChargeEnabled", title: "Visit charge", sub: "Paid if a new price at the place is refused", kind: "toggle" },
  { key: "PriceChangeEnabled", title: "Price change at the place", sub: "Customer must approve", kind: "toggle" }
];

const PRICE_LOCK: Row[] = [
  { key: "TravelChargeEnabled", title: "Travel charge", sub: "km × rate, added to every price, shown apart", kind: "toggle" },
  { key: "TravelChargePerKm", title: "Travel per km", kind: "number", unit: "₹" },
  { key: "TravelFreeKm", title: "Free km", sub: "First km without travel charge", kind: "number", unit: "km" },
  { key: "TravelChargeMax", title: "Highest travel charge", kind: "number", unit: "₹" },
  { key: "SeeFirstEnabled", title: "“See first”", sub: "Price told once at the place, customer approves", kind: "toggle" },
  { key: "CounterAnswerSeconds", title: "Worker answer time", sub: "For the customer's lower-price ask", kind: "number", unit: "s" },
  { key: "QuickMessagesEnabled", title: "Ready-made messages", sub: "Buttons only, no phone numbers", kind: "toggle" },
  { key: "FixedPriceEnabled", title: "Fixed-price services", sub: "Set the price in Service categories", kind: "toggle" },
  { key: "StartMovingMinutes", title: "Tap “On the way” within", sub: "Late = next worker + strike (0 = off)", kind: "number", unit: "min" },
  { key: "StrikeAlertCount", title: "Strike alert", sub: "Strikes in 30 days before a warning", kind: "number" },
  { key: "LateCancelChargeEnabled", title: "Late cancel = travel charge", sub: "Customer cancels after “On the way”", kind: "toggle" },
  { key: "MaterialBillsEnabled", title: "Material bills", sub: "Worker adds the shop bill, customer approves", kind: "toggle" },
  { key: "MaterialBillPhotoRequired", title: "Bill photo required", kind: "toggle" },
  { key: "ScopeReportEnabled", title: "“Job is different”", sub: "Price stays; customer chooses", kind: "toggle" }
];

const PAYMENTS: Row[] = [
  { key: "PaymentConfirmEnabled", title: "Payment confirmation", sub: "Worker and customer confirm each payment", kind: "toggle" },
  { key: "PaymentAutoConfirmHours", title: "Wait for the other side", sub: "Then a one-sided answer is taken", kind: "number", unit: "h" },
  { key: "UnpaidBlocksBooking", title: "Unconfirmed payment blocks booking", sub: "Customer must confirm before booking again", kind: "toggle" },
  { key: "DisputeBlocksBooking", title: "Dispute blocks booking", sub: "Until an admin decides", kind: "toggle" },
  { key: "UpiPayEnabled", title: "“Pay by UPI” button", sub: "Opens the customer's UPI app to the worker's own id", kind: "toggle" }
];

const AREAS: Row[] = [
  { key: "LocalityCheckEnabled", title: "Book only in LIVE areas", sub: "Off = anywhere (testing)", kind: "toggle" },
  { key: "WorkerAreaMarginKm", title: "Worker online margin", sub: "Km outside an area a worker may go online", kind: "number", unit: "km" }
];

/**
 * Admin: job details & pricing settings with on/off switches. A switch saves at once (the change history records
 * who and when, with an automatic reason); numbers open a small sheet.
 */
export function AdminJobPricingScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ row: Row; item: DispatchSettingItem } | null>(null);
  const [value, setValue] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const settings = useQuery<DispatchSettingsResponse, ApiError>({ queryKey: KEY, queryFn: getDispatchSettings });

  const save = useMutation<DispatchSettingsResponse, ApiError, { key: string; value: string; label: string; reason: string }>({
    mutationFn: (v) => {
      const now = settings.data?.settings.find((s) => s.key === v.key)?.effectiveValue;
      const text = (x: string | undefined) => (x === "1" ? "ON" : x === "0" && v.reason.startsWith("Turned") ? "OFF" : x ?? "—");
      describeNextChange({ setting: v.label, screen: "Job details & pricing", from: text(now), to: text(v.value) });
      return updateDispatchSetting(v.key, v.value, "");
    },
    onMutate: () => setNotice(null),
    onSuccess: (data, v) => {
      queryClient.setQueryData(KEY, data);
      setNotice({ tone: "success", text: `${v.label} saved. The app uses it within a minute.` });
      setEditing(null);
    },
    onError: (e) => setNotice(isCancelledChange(e) ? null : { tone: "error", text: e.message })
  });

  if (settings.isPending) return <Loading text={tr("Loading settings…")} />;
  const items = new Map((settings.data?.settings ?? []).map((s) => [s.key, s]));
  const val = (k: string) => items.get(k)?.effectiveValue ?? "";
  const on = (k: string) => val(k) === "1";
  const jobDetailsOn = on("JobDetailsEnabled") || val("PriceMode") !== "0";
  const pricingOn = val("PriceMode") !== "0";
  const busyKey = save.isPending ? save.variables?.key : undefined;

  const flip = (row: Row) => {
    const next = on(row.key) ? "0" : "1";
    save.mutate({ key: row.key, value: next, label: row.title, reason: `${next === "1" ? "Turned on" : "Turned off"} in Job details & pricing` });
  };
  const openNumber = (row: Row) => {
    const item = items.get(row.key);
    if (!item) return;
    save.reset();
    setValue(item.effectiveValue);
    setEditing({ row, item });
  };

  const render = (rows: Row[], enabled: boolean) => (
    <View style={styles.box}>
      {rows.map((row, i) => {
        const item = items.get(row.key);
        if (!item) return null;
        return (
          <View key={row.key} style={[styles.row, i > 0 && styles.rowLine, !enabled && styles.dim]}>
            <View style={styles.rowMain}>
              <View style={styles.titleLine}>
                <Text style={styles.rowTitle}>{tr(row.title)}</Text>
                <InfoTip tip={{
                  title: row.title,
                  what: item.description || row.sub || row.title,
                  when: row.sub,
                  facts: [
                    { k: "Now", v: row.kind === "toggle" ? (item.effectiveValue === "1" ? "ON" : "OFF") : `${item.effectiveValue}${row.unit ? ` ${row.unit}` : ""}` },
                    { k: "Default", v: row.kind === "toggle" ? (item.defaultValue === "1" ? "ON" : "OFF") : item.defaultValue },
                    ...(row.kind === "number" ? [{ k: "Allowed", v: `${item.min}–${item.max}` }] : [])
                  ]
                }} onChange={row.kind === "toggle" ? () => flip(row) : () => openNumber(row)} />
              </View>
              {row.sub ? <Text style={styles.rowSub}>{tr(row.sub)}</Text> : null}
            </View>
            {row.kind === "toggle" ? (
              <Toggle on={on(row.key)} busy={busyKey === row.key} label={tr(row.title)} onPress={() => flip(row)} />
            ) : (
              <Pressable accessibilityRole="button" accessibilityLabel={`${tr(row.title)}: ${item.effectiveValue}. ${tr("Change")}`}
                onPress={() => openNumber(row)} style={styles.number}>
                <Text style={styles.numberText}>{item.effectiveValue}{row.unit ? ` ${row.unit}` : ""}</Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </View>
  );

  return (
    <Screen refreshing={settings.isRefetching} onRefresh={() => void settings.refetch()}>
      {settings.error ? <Banner tone="error" text={settings.error.message} /> : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}

      <View style={[styles.box, styles.master]}>
        <View style={styles.rowMain}>
          <Text style={styles.masterTitle}>{tr("Job details")}</Text>
          <Text style={styles.rowSub}>{tr("Customer describes the job with text, voice and photos before “Find worker”.")}</Text>
        </View>
        <Toggle on={on("JobDetailsEnabled")} busy={busyKey === "JobDetailsEnabled"} label={tr("Job details")}
          onPress={() => flip({ key: "JobDetailsEnabled", title: "Job details", kind: "toggle" })} />
      </View>
      {render(JOB_DETAILS, jobDetailsOn)}
      {!jobDetailsOn ? <Text style={styles.hint}>{tr("These work when Job details is on.")}</Text> : null}

      <SectionTitle title={tr("Price mode")} />
      <PriceMode value={val("PriceMode")} busy={busyKey === "PriceMode"}
        onChange={(v) => save.mutate({ key: "PriceMode", value: v, label: "Price mode", reason: `Price mode set to ${v === "0" ? "Off" : v === "1" ? "A" : "B"}` })} />
      <Text style={styles.hint}>
        {PRICE_MODES_READY
          ? tr("Off = first worker to accept gets the job. A = the first worker's price, the customer accepts or asks another. B = several prices, the customer chooses. A booking keeps the mode it started with.")
          : tr("Off = first worker to accept gets the job, no price. A and B start working in a coming update.")}
      </Text>
      {render(PRICING, pricingOn)}
      {!pricingOn ? <Text style={styles.hint}>{tr("These work when a price mode (A or B) is on.")}</Text> : null}

      <SectionTitle title={tr("Price lock & travel")} />
      {render(PRICE_LOCK, true)}
      <Text style={styles.hint}>
        {tr("The price locks when the customer accepts (or approves the “see first” price). No extra amount until the job is completed; only material bills the customer approves are added at cost.")}</Text>

      <SectionTitle title={tr("Payments")} />
      {render(PAYMENTS, true)}
      <Text style={styles.hint}>{tr("Job money goes directly to the worker (cash / UPI). MaasilV only records both answers; income is the subscription.")}</Text>

      <SectionTitle title={tr("Launch areas")} />
      {render(AREAS, true)}
      <Text style={styles.hint}>{tr("Turn each area on or off in More → Launch areas.")}</Text>
      <Text style={styles.hint}>{tr("Every change is kept in the dispatch settings history with your name.")}</Text>

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing ? tr(editing.row.title) : ""}
        sub={editing ? `Allowed ${editing.item.min}–${editing.item.max}. Default ${editing.item.defaultValue}.` : undefined}>
        {save.error && editing ? <Banner tone="error" text={save.error.message} /> : null}
        <TextField label={`${tr("New value")}${editing?.row.unit ? ` (${editing.row.unit})` : ""}`} value={value}
          onChangeText={(t) => setValue(t.replace(/\D/g, ""))} keyboardType="number-pad" maxLength={4} />
        <Button title={tr("Save")} loading={save.isPending} disabled={!value || save.isPending}
          onPress={() => editing && save.mutate({ key: editing.row.key, value, label: editing.row.title, reason: `${editing.row.title} set to ${value} in Job details & pricing` })} />
        <Button title={tr("Cancel")} variant="link" onPress={() => setEditing(null)} />
      </Sheet>
    </Screen>
  );
}

function Toggle({ on, busy, label, onPress }: { on: boolean; busy: boolean; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, busy }}
      disabled={busy} onPress={onPress} hitSlop={8}
      style={[styles.track, { backgroundColor: on ? colors.accent : colors.border }, busy && { opacity: 0.5 }]}>
      <View style={[styles.knob, on ? styles.knobOn : styles.knobOff]} />
    </Pressable>
  );
}

function PriceMode({ value, busy, onChange }: { value: string; busy: boolean; onChange: (v: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const options = [
    { v: "0", label: "Off" },
    { v: "1", label: "A · First price" },
    { v: "2", label: "B · Many prices" }
  ];
  return (
    <View style={styles.segment} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = value === o.v;
        const disabled = busy || (!PRICE_MODES_READY && o.v !== "0");
        return (
          <Pressable key={o.v} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
            disabled={disabled || selected} onPress={() => onChange(o.v)}
            style={[styles.segItem, selected && { backgroundColor: colors.inverse }, disabled && !selected && { opacity: 0.45 }]}>
            <Text style={[styles.segText, { color: selected ? colors.onInverse : colors.muted }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  titleLine: { flexDirection: "row", alignItems: "center", gap: 2, flexWrap: "wrap" },
  box: { paddingHorizontal: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  master: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  masterTitle: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: c.border },
  rowMain: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: c.muted },
  dim: { opacity: 0.55 },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  track: { width: 52, height: 32, borderRadius: 999, justifyContent: "center", paddingHorizontal: 3 },
  knob: { width: 26, height: 26, borderRadius: 999, backgroundColor: "#FFFFFF" },
  knobOn: { alignSelf: "flex-end" },
  knobOff: { alignSelf: "flex-start" },
  number: { minWidth: 64, height: 36, paddingHorizontal: 12, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  numberText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.link },
  segment: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  segItem: { flex: 1, minHeight: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segText: { fontFamily: fonts.extrabold, fontSize: 12.5, textAlign: "center" }
}));
