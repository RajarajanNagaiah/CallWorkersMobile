import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { rateBooking } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { StarPicker, StarRow } from "../../components/rating";
import { Banner, Button, TextField } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Panel, PanelTitle } from "./customerUi";
import { tr } from "../../i18n";

const COMMENT_MAX = 500;

/** Quick tags shown under the stars (codes saved with the rating). */
export const RATING_TAGS: Record<string, string> = {
  ON_TIME: "On time",
  CLEAN_WORK: "Clean work",
  POLITE: "Polite",
  FAIR_PRICE: "Fair price",
  EXPLAINED_WELL: "Explained well"
};

/**
 * Completed booking: rate the worker once (1–5 stars + optional comment), or see the rating already given.
 * The server decides whether rating is allowed ("RATE" in allowedActions).
 */
export function RatingCard({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const workerName = booking.worker?.fullName.split(/\s+/)[0] ?? "the worker";

  const rate = useMutation<Booking, ApiError>({
    mutationFn: () => rateBooking(booking.bookingId, stars, comment.trim() || null, tags),
    onSuccess: (b) => {
      queryClient.setQueryData(["booking", booking.bookingId], b);
      void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    },
    // Already rated on another phone / a retry: show the saved rating.
    onError: (e) => {
      if (e.code === "ALREADY_RATED") void queryClient.invalidateQueries({ queryKey: ["booking", booking.bookingId] });
    }
  });

  if (booking.rating) {
    return (
      <Panel>
        <PanelTitle icon="check" title={tr("Thanks for your rating")} />
        <StarRow value={booking.rating.stars} size={22} />
        {booking.rating.tags?.length ? <Text style={styles.text}>{booking.rating.tags.map((t) => tr(RATING_TAGS[t] ?? t)).join(" · ")}</Text> : null}
        {booking.rating.comment ? <Text style={styles.comment}>“{booking.rating.comment}”</Text> : null}
      </Panel>
    );
  }

  if (!booking.allowedActions.includes("RATE")) return null;

  return (
    <Panel highlight>
      <PanelTitle icon="user" title={`How was ${workerName}?`} />
      <Text style={styles.text}>{tr("Your rating helps other customers and helps good workers get more jobs.")}</Text>
      <StarPicker value={stars} onChange={setStars} disabled={rate.isPending} />
      <View style={styles.tags} accessibilityRole="list">
        {Object.entries(RATING_TAGS).map(([code, label]) => {
          const on = tags.includes(code);
          return (
            <Pressable key={code} accessibilityRole="checkbox" accessibilityState={{ checked: on }} disabled={rate.isPending}
              onPress={() => setTags((t) => (on ? t.filter((x) => x !== code) : [...t, code]))}
              style={({ pressed }) => [styles.tag, on && styles.tagOn, pressed && styles.pressed]}>
              <Text style={[styles.tagText, on && styles.tagTextOn]}>{on ? "✓ " : ""}{tr(label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {writing ? (
        <>
          <TextField
            label={tr("Comment (optional)")}
            style={styles.input}
            placeholder={tr("Add a comment (optional)")}
            value={comment}
            onChangeText={setComment}
            multiline
            tamil
            maxLength={COMMENT_MAX}
            editable={!rate.isPending}
          />
          <Text style={styles.count}>{comment.length}/{COMMENT_MAX}</Text>
        </>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => setWriting(true)} hitSlop={8} style={styles.addComment}>
          <Text style={styles.addCommentText}>✎ {tr("Add a comment (optional)")}</Text>
        </Pressable>
      )}
      {rate.error && rate.error.code !== "ALREADY_RATED" ? <Banner tone="error" text={rate.error.message} /> : null}
      <Button title={tr("Submit rating")} disabled={stars === 0} loading={rate.isPending} onPress={() => rate.mutate()} />
    </Panel>
  );
}

const useStyles = makeStyles((c) => ({
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.muted },
  comment: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21, color: c.text },
  input: {
    minHeight: 80,
    textAlignVertical: "top",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: c.text
  },
  tags: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  tag: { minHeight: 38, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center", borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  tagOn: { borderColor: "#2E9E5B", backgroundColor: c.successBg },
  tagText: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  tagTextOn: { color: c.success },
  addComment: { alignSelf: "center", minHeight: 36, justifyContent: "center" },
  addCommentText: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  pressed: { opacity: 0.8 },
  count: { alignSelf: "flex-end", fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: -6 }
}));
