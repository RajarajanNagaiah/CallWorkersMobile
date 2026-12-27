import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, TextInput } from "react-native";

import { rateBooking } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { StarPicker, StarRow } from "../../components/rating";
import { Banner, Button } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Panel, PanelTitle } from "./customerUi";

const COMMENT_MAX = 500;

/**
 * Completed booking: rate the worker once (1–5 stars + optional comment), or see the rating already given.
 * The server decides whether rating is allowed ("RATE" in allowedActions).
 */
export function RatingCard({ booking }: { booking: Booking }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const workerName = booking.worker?.fullName.split(/\s+/)[0] ?? "the worker";

  const rate = useMutation<Booking, ApiError>({
    mutationFn: () => rateBooking(booking.bookingId, stars, comment.trim() || null),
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
        <PanelTitle icon="check" title="Thanks for your rating" />
        <StarRow value={booking.rating.stars} size={22} />
        {booking.rating.comment ? <Text style={styles.comment}>“{booking.rating.comment}”</Text> : null}
      </Panel>
    );
  }

  if (!booking.allowedActions.includes("RATE")) return null;

  return (
    <Panel highlight>
      <PanelTitle icon="user" title={`How was ${workerName}?`} />
      <Text style={styles.text}>Your rating helps other customers and helps good workers get more jobs.</Text>
      <StarPicker value={stars} onChange={setStars} disabled={rate.isPending} />
      <TextInput
        accessibilityLabel="Comment (optional)"
        style={styles.input}
        placeholder="Add a comment (optional)"
        placeholderTextColor={colors.muted}
        value={comment}
        onChangeText={setComment}
        multiline
        maxLength={COMMENT_MAX}
        editable={!rate.isPending}
      />
      <Text style={styles.count}>{comment.length}/{COMMENT_MAX}</Text>
      {rate.error && rate.error.code !== "ALREADY_RATED" ? <Banner tone="error" text={rate.error.message} /> : null}
      <Button title="Submit rating" disabled={stars === 0} loading={rate.isPending} onPress={() => rate.mutate()} />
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
  count: { alignSelf: "flex-end", fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: -6 }
}));
