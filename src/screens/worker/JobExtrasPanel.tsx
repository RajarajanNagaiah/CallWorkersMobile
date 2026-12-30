import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

import { ApiError } from "../../api/client";
import { addMaterialBill, cancelMaterialBill, reportScope, withdrawScope } from "../../api/priceLock";
import type { ScopeReason, WorkerJob } from "../../api/types";
import { BillLine, BookingPhoto, pickJobPhoto, SCOPE_REASON_TEXT } from "../../components/PriceLock";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong. Try again.");

/**
 * "Tap On the way within 3 minutes": after the customer shares the location the server gives a deadline; a missed
 * deadline moves the job to another worker and records a strike. Counts down from the server's secondsLeft.
 */
export function StartDeadlineBanner({ job, fetchedAt }: { job: WorkerJob; fetchedAt: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  // secondsLeft counts from when this copy of the job was fetched (not from the phone clock).
  const left = useSecondsLeft(job.startSecondsLeft != null ? fetchedAt + job.startSecondsLeft * 1000 : null);
  if (job.startSecondsLeft == null || !job.allowedActions.includes("ON_THE_WAY")) return null;
  const low = left <= 60;
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <View style={[styles.deadline, { backgroundColor: low ? colors.errorBg : colors.warningBg }]}
      accessible accessibilityRole="timer" accessibilityLiveRegion="polite"
      accessibilityLabel={left > 0 ? `Tap I'm on my way within ${left} seconds` : tr("Time is over")}>
      <Text style={[styles.deadlineTime, { color: low ? colors.danger : colors.warning }]}>{left > 0 ? time : "0:00"}</Text>
      <Text style={styles.deadlineText}>
        {left > 0
          ? tr("Tap “I'm on my way” before this time ends, or the job goes to another worker and you get a strike.")
          : tr("Time is over. The job may be moving to another worker.")}
      </Text>
    </View>
  );
}

/** After the price is locked: material bills (at cost, customer approves) and "Job is different". */
export function JobExtrasPanel({ job, onDone }: { job: WorkerJob; onDone: (j: WorkerJob) => void }) {
  const p = job.price;
  if (!p) return null;
  const bills = p.materialBills ?? [];
  const report = p.scopeReport;
  if (!p.canAddMaterialBill && !p.canReportScope && !bills.length && !(report && report.status === "OPEN")) return null;
  return (
    <>
      <ScopeSection job={job} onDone={onDone} />
      <BillsSection job={job} onDone={onDone} />
    </>
  );
}

function BillsSection({ job, onDone }: { job: WorkerJob; onDone: (j: WorkerJob) => void }) {
  const styles = useStyles();
  const p = job.price!;
  const bills = (p.materialBills ?? []).filter((b) => b.status !== "CANCELLED");
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = useMutation<WorkerJob, ApiError, { amount: number; note: string | null; photo: number | null }>({
    mutationFn: (v) => addMaterialBill(job.requestId, v.amount, v.note, v.photo),
    onSuccess: (j) => {
      setOpen(false);
      setAmount("");
      setNote("");
      setPhotoId(null);
      onDone(j);
    }
  });
  const withdraw = useMutation<WorkerJob, ApiError, number>({ mutationFn: (billId) => cancelMaterialBill(job.requestId, billId), onSuccess: onDone });

  if (!p.canAddMaterialBill && !bills.length) return null;

  const takePhoto = async () => {
    setProblem(null);
    setPhotoBusy(true);
    try {
      const id = await pickJobPhoto(job.requestId, "MATERIAL_BILL");
      if (id) setPhotoId(id);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = () => {
    const n = Number(amount.replace(/[,₹\s]/g, ""));
    if (!Number.isFinite(n) || n < 1 || n > 100_000) return setProblem("Enter the bill amount (₹1 – ₹1,00,000).");
    if (!photoId) return setProblem("Add a photo of the shop bill.");
    setProblem(null);
    add.mutate({ amount: n, note: note.trim() || null, photo: photoId });
  };

  return (
    <View style={styles.box}>
      <Text style={styles.title}>{tr("Materials")}</Text>
      <Text style={styles.hint}>{tr("Not part of your price. If you bought materials for this job, add the shop bill: the customer approves it and pays it at cost.")}</Text>
      {bills.map((b) => (
        <BillLine key={b.billId} bookingId={job.bookingId} bill={b}>
          {b.status === "PENDING" ? (
            <Button title={tr("Withdraw")} variant="link" onPress={() => withdraw.mutate(b.billId)}
              loading={withdraw.isPending && withdraw.variables === b.billId} />
          ) : null}
        </BillLine>
      ))}
      {bills.some((b) => b.status === "PENDING") ? (
        <Text style={styles.hint}>{tr("You can complete the job after the customer answers the bill.")}</Text>
      ) : null}
      {withdraw.error ? <Banner tone="error" text={withdraw.error.message} /> : null}

      {open ? (
        <View style={styles.form}>
          <TextField label={tr("Bill amount (₹)")} value={amount} onChangeText={setAmount} keyboardType="number-pad" maxLength={6} />
          <TextField label={tr("What did you buy? (optional)")} placeholder={tr("e.g. Tap washer, PVC pipe")} value={note} onChangeText={setNote} maxLength={200} />
          {photoId ? (
            <View style={styles.photoRow}>
              <BookingPhoto bookingId={job.bookingId} attachmentId={photoId} label={tr("Bill photo")} />
              <Button title={tr("Change photo")} variant="link" onPress={() => void takePhoto()} loading={photoBusy} />
            </View>
          ) : (
            <Button title={tr("Add bill photo")} variant="secondary" onPress={() => void takePhoto()} loading={photoBusy} />
          )}
          {problem ? <Banner tone="error" text={problem} /> : null}
          {add.error ? <Banner tone="error" text={add.error.message} /> : null}
          <View style={styles.row}>
            <Button title={tr("Cancel")} variant="secondary" onPress={() => setOpen(false)} style={styles.flex} />
            <Button title={tr("Send to customer")} onPress={submit} loading={add.isPending} disabled={photoBusy} style={styles.flex} />
          </View>
        </View>
      ) : p.canAddMaterialBill ? (
        <Button title={tr("Add materials bill")} variant="secondary" onPress={() => { setProblem(null); setOpen(true); }} />
      ) : null}
    </View>
  );
}

const REASONS: ScopeReason[] = ["MORE_WORK", "DIFFERENT_WORK", "UNSAFE", "OTHER"];

function ScopeSection({ job, onDone }: { job: WorkerJob; onDone: (j: WorkerJob) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const p = job.price!;
  const report = p.scopeReport?.status === "OPEN" ? p.scopeReport : null;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ScopeReason>("MORE_WORK");
  const [note, setNote] = useState("");
  const [photoId, setPhotoId] = useState<number | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = useMutation<WorkerJob, ApiError, void>({
    mutationFn: () => reportScope(job.requestId, reason, note.trim() || null, photoId),
    onSuccess: (j) => {
      setOpen(false);
      onDone(j);
    }
  });
  const withdraw = useMutation<WorkerJob, ApiError, void>({ mutationFn: () => withdrawScope(job.requestId), onSuccess: onDone });

  if (!report && !p.canReportScope) return null;

  const takePhoto = async () => {
    setProblem(null);
    setPhotoBusy(true);
    try {
      const id = await pickJobPhoto(job.requestId, "SCOPE_REPORT");
      if (id) setPhotoId(id);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = () => {
    if (reason === "OTHER" && note.trim().length < 3) return setProblem("Tell the customer what is different (a few words).");
    setProblem(null);
    Alert.alert("Send to the customer?", "The price stays the same. The customer chooses: only the described work, or end the job and pay the travel charge.", [
      { text: "Back", style: "cancel" },
      { text: "Send", onPress: () => send.mutate() }
    ]);
  };

  if (report) {
    return (
      <View style={[styles.box, { borderColor: colors.warning, borderWidth: 1 }]}>
        <Text style={styles.title}>{tr("Waiting for the customer")}</Text>
        <Text style={styles.hint}>
          {tr("You said:")}{" "}{SCOPE_REASON_TEXT[report.reason] ?? report.reason}{report.note ? ` – “${report.note}”` : ""}{tr(". Start waits until the customer chooses.")}</Text>
        {withdraw.error ? <Banner tone="error" text={withdraw.error.message} /> : null}
        <Button title={tr("Withdraw – do the described work")} variant="link" onPress={() => withdraw.mutate()} loading={withdraw.isPending} />
      </View>
    );
  }

  return open ? (
    <View style={styles.box}>
      <Text style={styles.title}>{tr("The job is different")}</Text>
      <Text style={styles.hint}>{tr("The agreed price does not change. Tell the customer what you found:")}</Text>
      <View style={styles.chips}>
        {REASONS.map((r) => (
          <Pressable key={r} accessibilityRole="radio" accessibilityState={{ selected: reason === r }} onPress={() => setReason(r)}
            style={[styles.chip, reason === r && styles.chipOn]}>
            <Text style={[styles.chipText, reason === r && styles.chipTextOn]}>{SCOPE_REASON_TEXT[r]}</Text>
          </Pressable>
        ))}
      </View>
      <TextField label={reason === "OTHER" ? tr("What is different?") : tr("Details (optional)")} value={note} onChangeText={setNote} maxLength={500} multiline tamil />
      {photoId ? (
        <View style={styles.photoRow}>
          <BookingPhoto bookingId={job.bookingId} attachmentId={photoId} label={tr("Photo of the work")} />
          <Button title={tr("Change photo")} variant="link" onPress={() => void takePhoto()} loading={photoBusy} />
        </View>
      ) : (
        <Button title={tr("Add a photo (optional)")} variant="link" onPress={() => void takePhoto()} loading={photoBusy} />
      )}
      {problem ? <Banner tone="error" text={problem} /> : null}
      {send.error ? <Banner tone="error" text={send.error.message} /> : null}
      <View style={styles.row}>
        <Button title={tr("Cancel")} variant="secondary" onPress={() => setOpen(false)} style={styles.flex} />
        <Button title={tr("Send")} onPress={submit} loading={send.isPending} disabled={photoBusy} style={styles.flex} />
      </View>
    </View>
  ) : (
    <Button title={tr("Job is different from the description")} variant="link" onPress={() => { setProblem(null); setOpen(true); }} />
  );
}

function useSecondsLeft(deadline: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline == null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [deadline]);
  return deadline == null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 10 },
  box: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.surfaceAlt },
  title: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  form: { gap: 10 },
  photoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { minHeight: 36, justifyContent: "center", paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  chipOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  chipText: { fontFamily: fonts.semibold, fontSize: 12, color: c.text },
  chipTextOn: { color: c.onInverse },
  deadline: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16 },
  deadlineTime: { fontFamily: fonts.extrabold, fontSize: 26 },
  deadlineText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: c.text }
}));
