import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useRef } from "react";
import { Text, View } from "react-native";

import { retryBooking, runningBookingId } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking } from "../../api/types";
import { JobDetailsViewer } from "../../components/JobDetails";
import { Banner, Button } from "../../components/ui";
import type { CustomerStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { tr } from "../../i18n";

/**
 * A request that found no worker keeps its details: service, place, description, voice note and photos.
 * "Search again" starts a new search with all of them, so the customer does not fill everything in again.
 */
export function RetryCard({ booking, showDetails = true }: { booking: Booking; showDetails?: boolean }) {
  const styles = useStyles();
  const navigation = useNavigation<NavigationProp<CustomerStackParamList>>();
  const queryClient = useQueryClient();
  const key = useRef<string | null>(null);   // one key per tap; a retry after a network error reuses it

  const retry = useMutation<Booking, ApiError, void>({
    mutationFn: () => {
      key.current ??= Crypto.randomUUID();
      return retryBooking(booking.bookingId, key.current);
    },
    onSuccess: (next) => {
      key.current = null;
      queryClient.setQueryData(["booking", next.bookingId], next);
      void queryClient.invalidateQueries({ queryKey: ["booking", "active"] });
      void queryClient.invalidateQueries({ queryKey: ["booking", "retryable"] });
      navigation.reset({
        index: 1,
        routes: [{ name: "CustomerHome" }, { name: "BookingProgress", params: { bookingId: next.bookingId } }]
      });
    },
    onError: (e) => {
      if (e.code !== "BOOKING_IN_PROGRESS" && !e.isNetworkError) key.current = null;
    }
  });

  const running = runningBookingId(retry.error);
  const hasDetails = !!booking.notes || !!booking.jobDetails;

  return (
    <View style={styles.wrap}>
      {showDetails && hasDetails ? (
        <View style={styles.details}>
          <Text style={styles.label}>{tr("Your request")}</Text>
          {booking.notes ? <Text style={styles.notes}>“{booking.notes}”</Text> : null}
          <JobDetailsViewer details={booking.jobDetails} compact />
        </View>
      ) : null}
      {retry.error && !running ? <Banner tone="error" text={retry.error.message} /> : null}
      {running ? (
        <Button title={tr("Open the running search")} variant="secondary"
          onPress={() => navigation.navigate("BookingProgress", { bookingId: running })} />
      ) : (
        <Button title={tr("Search again with the same details")} loading={retry.isPending} onPress={() => retry.mutate()} />
      )}
      <Text style={styles.hint}>{tr("Same service, place, description, voice note and photos. Available for 24 hours.")}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 10 },
  details: { gap: 6 },
  label: { fontFamily: fonts.bold, fontSize: 13, color: c.muted },
  notes: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted }
}));
