import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";

import type { ApiError } from "../../api/client";
import {
  answerScheduleChange, askMoveVisit, cancelScheduleVisit, skipScheduleVisit, stopScheduleSeries, withdrawScheduleChange, type ScheduleRole
} from "../../api/schedules";
import type { ScheduleChange, ScheduleVisit } from "../../api/types";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { Banner, TextField } from "../../components/ui";
import { tr } from "../../i18n";
import { fonts, makeStyles } from "../../theme";
import { Chip, dayText, hourText, isoDate, slotText, SLOTS } from "./scheduleUi";

/*
 * Scheduled jobs – managing a confirmed job (step 6, 2027-01-01; mockups ScCustManage / ScWorkManage).
 * Shared by the customer and the worker: move a visit (the other side agrees), customer skips a visit, worker can't
 * come (reason + possible strike), worker stops the whole job, and the cards for open "move" asks.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const visitStartMs = (v: ScheduleVisit) => {
  const [y, m, d] = v.date.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1, Number(v.slotStart.slice(0, 2)), Number(v.slotStart.slice(3, 5))).getTime();
};

/** A PLANNED visit that has not started yet (now passed in, so render stays pure). */
export const manageable = (v: ScheduleVisit, nowMs: number) => v.status === "PLANNED" && visitStartMs(v) > nowMs;

// ============================================================================ one visit: move / skip / can't come

export function VisitActionsPopup({ role, visit, nowMs, freeHours, strikeHours, onDone, onClose }: {
  role: ScheduleRole;
  visit: ScheduleVisit;
  nowMs: number;
  /** Customer: skipping is free until this many hours before. */
  freeHours?: number;
  /** Worker: dropping within this many hours gives a strike (0 = never). */
  strikeHours?: number;
  onDone: () => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const [mode, setMode] = useState<"menu" | "move" | "drop">("menu");
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<{ start: number; end: number } | null>(null);
  const [text, setText] = useState("");

  const hoursLeft = (visitStartMs(visit) - nowMs) / 3600_000;
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(nowMs);
    return isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i));
  });
  const hours = Array.from({ length: 16 }, (_, i) => i + 6);

  const move = useMutation<void, ApiError, void>({
    mutationFn: () => askMoveVisit(role, visit.visitId, day!, `${pad(slot!.start)}:00`, `${pad(slot!.end)}:00`, text.trim() || undefined),
    onSuccess: onDone
  });
  const drop = useMutation<void, ApiError, void>({
    mutationFn: () => (role === "customer" ? skipScheduleVisit(visit.visitId, text.trim() || undefined) : cancelScheduleVisit(visit.visitId, text.trim())),
    onSuccess: onDone
  });
  const error = move.error ?? drop.error;
  const title = `${tr("Visit {n}", { n: visit.visitNo })} · ${dayText(visit.date)} · ${slotText(visit.slotStart, visit.slotEnd)}`;

  return (
    <ActionPopup kind="menu" onClose={onClose} onBack={mode === "menu" ? onClose : () => setMode("menu")} accessibilityLabel={title}>
      <Text style={styles.title}>{title}</Text>

      {mode === "menu" ? (
        <View style={styles.gap}>
          <PopupButton tone="main" height={52} title={`🕑 ${tr("Ask to move this visit")}`} onPress={() => setMode("move")} />
          <PopupButton tone="danger" height={52} title={role === "customer" ? `⏭ ${tr("Skip this visit")}` : `✋ ${tr("I can't come")}`}
            onPress={() => setMode("drop")} />
        </View>
      ) : null}

      {mode === "move" ? (
        <View style={styles.gap}>
          <Text style={styles.label}>{tr("New day")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {days.map((d) => <Chip key={d} text={dayText(d)} selected={d === day} onPress={() => setDay(d)} />)}
          </ScrollView>
          <Text style={styles.label}>{tr("New time")}</Text>
          <View style={styles.wrap}>
            {SLOTS.map((s) => (
              <Chip key={s.key} text={`${tr(s.label)} ${hourText(s.start)}–${hourText(s.end)}`}
                selected={slot?.start === s.start && slot.end === s.end} onPress={() => setSlot({ start: s.start, end: s.end })} />
            ))}
            {hours.map((h) => (
              <Chip key={h} text={hourText(h)} selected={slot?.start === h && slot.end === h + 1} onPress={() => setSlot({ start: h, end: h + 1 })} />
            ))}
          </View>
          <TextField label={tr("Message (optional)")} value={text} onChangeText={setText} maxLength={300} tamil />
          <Text style={styles.small}>{role === "customer" ? tr("Your worker must agree. Until then the visit stays as it is.")
            : tr("The customer must agree. Until then the visit stays as it is.")}</Text>
          <PopupButton tone="main" height={52} title={tr("Send the request")} disabled={!day || !slot} loading={move.isPending} onPress={() => move.mutate()} />
        </View>
      ) : null}

      {mode === "drop" ? (
        <View style={styles.gap}>
          {role === "customer" ? (
            <Text style={styles.small}>
              {hoursLeft >= (freeHours ?? 12) ? tr("Free – your worker is told not to come.")
                : tr("Less than {n} hours left. You can still skip, but please tell your worker why.", { n: freeHours ?? 12 })}
            </Text>
          ) : (
            <Banner tone={strikeHours && hoursLeft < strikeHours ? "warning" : "info"}
              text={strikeHours && hoursLeft < strikeHours
                ? tr("Less than {n} hours left: this gives you a strike. The customer is told at once.", { n: strikeHours })
                : tr("The customer is told at once and can find another worker.")} />
          )}
          <TextField label={role === "customer" ? tr("Reason (optional)") : tr("Reason (needed)")} value={text} onChangeText={setText} maxLength={300} tamil />
          <PopupButton tone="danger" height={52} title={role === "customer" ? tr("Skip this visit") : tr("Cancel this visit")}
            disabled={role === "worker" && text.trim().length < 3} loading={drop.isPending} onPress={() => drop.mutate()} />
        </View>
      ) : null}

      {error ? <Banner tone="error" text={error.message} /> : null}
    </ActionPopup>
  );
}

// ============================================================================ open "move" asks

export function ChangeCards({ role, changes, onDone }: { role: ScheduleRole; changes: ScheduleChange[]; onDone: () => void }) {
  const styles = useStyles();
  const answer = useMutation<void, ApiError, { id: number; accept: boolean }>({
    mutationFn: ({ id, accept }) => answerScheduleChange(role, id, accept),
    onSuccess: onDone
  });
  const withdraw = useMutation<void, ApiError, number>({ mutationFn: (id) => withdrawScheduleChange(role, id), onSuccess: onDone });
  if (changes.length === 0) return null;
  const other = role === "customer" ? tr("Your worker") : tr("The customer");

  return (
    <View style={styles.gap}>
      {changes.map((c) => (
        <View key={c.changeId} style={styles.card}>
          <Text style={styles.cardTitle}>
            {c.mineToAnswer ? tr("{who} asks to move visit {n}", { who: other, n: c.visitNo }) : tr("You asked to move visit {n}", { n: c.visitNo })}
          </Text>
          <Text style={styles.line}>{dayText(c.oldDate)} · {slotText(c.oldSlotStart, c.oldSlotEnd)}  →  {dayText(c.newDate)} · {slotText(c.newSlotStart, c.newSlotEnd)}</Text>
          {c.message ? <Text style={styles.small}>“{c.message}”</Text> : null}
          {c.mineToAnswer ? (
            <View style={styles.btnRow}>
              <PopupButton flex={1} height={46} tone="go" title={tr("Accept")} loading={answer.isPending && answer.variables?.accept === true}
                onPress={() => answer.mutate({ id: c.changeId, accept: true })} />
              <PopupButton flex={1} height={46} title={tr("Decline")} loading={answer.isPending && answer.variables?.accept === false}
                onPress={() => answer.mutate({ id: c.changeId, accept: false })} />
            </View>
          ) : (
            <>
              <Text style={styles.small}>{tr("Waiting for an answer.")}</Text>
              <PopupButton height={44} title={tr("Take back")} loading={withdraw.isPending} onPress={() => withdraw.mutate(c.changeId)} />
            </>
          )}
        </View>
      ))}
      {answer.error ? <Banner tone="error" text={answer.error.message} /> : null}
      {withdraw.error ? <Banner tone="error" text={withdraw.error.message} /> : null}
    </View>
  );
}

// ============================================================================ worker: stop the whole job

export function StopJobPopup({ seriesId, strikeHours, onDone, onClose }: { seriesId: number; strikeHours?: number; onDone: () => void; onClose: () => void }) {
  const styles = useStyles();
  const [reason, setReason] = useState("");
  const stop = useMutation<void, ApiError, void>({ mutationFn: () => stopScheduleSeries(seriesId, reason.trim()), onSuccess: onDone });
  return (
    <ActionPopup kind="urgent" onClose={onClose} accessibilityLabel={tr("Stop this job?")}>
      <Text style={styles.title}>{tr("Stop this job?")}</Text>
      <Text style={styles.small}>{tr("All remaining visits are cancelled and the customer is told.")}</Text>
      {strikeHours ? <Text style={styles.small}>{tr("If the next visit is within {n} hours, you get a strike.", { n: strikeHours })}</Text> : null}
      <TextField label={tr("Reason (needed)")} value={reason} onChangeText={setReason} maxLength={300} tamil />
      <PopupButton tone="danger" height={52} title={tr("Stop the job")} disabled={reason.trim().length < 3} loading={stop.isPending} onPress={() => stop.mutate()} />
      {stop.error ? <Banner tone="error" text={stop.error.message} /> : null}
    </ActionPopup>
  );
}

const useStyles = makeStyles((c) => ({
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text, textAlign: "center", marginBottom: 8 },
  gap: { gap: 10 },
  row: { gap: 8, paddingBottom: 4 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: c.muted },
  card: { padding: 14, borderRadius: 18, backgroundColor: c.warningBg, gap: 6 },
  cardTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  line: { fontFamily: fonts.bold, fontSize: 13.5, color: c.text },
  btnRow: { flexDirection: "row", gap: 10 }
}));
