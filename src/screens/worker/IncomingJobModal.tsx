import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import type { SendQuoteRequest, WorkerInvitation } from "../../api/types";
import { JobDetailsViewer } from "../../components/JobDetails";
import { ActionPopup, PopupButton } from "../../components/ActionPopup";
import { Icon } from "../../components/brand";
import { money } from "../../components/PriceLock";
import { Banner } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { PriceForm, useCountdown } from "./InvitationCard";
import { tr } from "../../i18n";

interface Props {
  invitation: WorkerInvitation;
  fetchedAt: number;
  busy: "accept" | "decline" | "quote" | null;
  disabled: boolean;
  error: string | null;
  /** More offers waiting after this one. */
  moreCount: number;
  onAccept: () => void;
  onDecline: () => void;
  onQuote: (request: SendQuoteRequest) => void;
  /** "Later": close the full screen, the offer stays in the list. */
  onHide: () => void;
}

/**
 * A new job comes as a popup over the worker's own screen: countdown, service, distance and a big Accept under the
 * thumb. "Full details" opens inside the popup. Price modes show the price form instead. "Later" keeps it as a strip.
 */
export function IncomingJobModal({ invitation, fetchedAt, busy, disabled, error, moreCount, onAccept, onDecline, onQuote, onHide }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [details, setDetails] = useState(false);
  const seconds = useCountdown(fetchedAt + invitation.secondsLeft * 1000);
  const expired = seconds <= 0;
  const priceMode = invitation.priceMode === 1 || invitation.priceMode === 2;
  const total = invitation.fixedLabour != null ? invitation.fixedLabour + (invitation.travelCharge ?? 0) : null;
  const r = 24;
  const circumference = 2 * Math.PI * r;
  const part = Math.max(0, Math.min(1, seconds / Math.max(20, invitation.secondsLeft)));
  const low = seconds <= 5;

  return (
    <ActionPopup kind="job" queue={moreCount ? `+${moreCount} ${tr("waiting")}` : null} onLater={onHide} laterLabel={tr("Later (keep as a strip)")}
      accessibilityLabel={`${tr("New job")}: ${invitation.categoryName}`}>
      <View style={styles.top}>
        <View style={styles.flex}>
          <Text style={styles.kicker}>{priceMode ? tr("NEW JOB · asks your price") : tr("NEW JOB")}</Text>
          <Text style={styles.service} numberOfLines={2}>{invitation.categoryName}</Text>
        </View>
        <View style={styles.ring} accessible accessibilityRole="timer" accessibilityLabel={expired ? tr("Offer closed") : `${seconds} seconds left`}>
          <Svg width={60} height={60} style={styles.absolute}>
            <Circle cx={30} cy={30} r={r} fill="none" stroke={colors.border} strokeWidth={5} />
            <Circle cx={30} cy={30} r={r} fill="none" stroke={low ? colors.danger : colors.accent} strokeWidth={5} strokeLinecap="round"
              strokeDasharray={`${circumference} ${circumference}`} strokeDashoffset={circumference * (1 - part)} transform="rotate(-90 30 30)" />
          </Svg>
          <Text style={[styles.seconds, low && styles.secondsLow]}>{expired ? "–" : seconds}</Text>
        </View>
      </View>

      <View style={styles.facts}>
        <Fact value={`📍 ${invitation.distanceKm.toFixed(1)} km`} />
        {invitation.travelCharge != null ? <Fact value={`${invitation.travelCharge > 0 ? money(invitation.travelCharge) : tr("Free")} ${tr("travel")}`} /> : null}
        {total != null ? <Fact value={`${money(total)} ${tr("you get")}`} /> : null}
      </View>

      <View style={styles.placeBox}>
        <Text style={styles.place}>{tr("Exact place and customer details after you accept")}</Text>
        {invitation.notes ? <Text style={styles.notes} numberOfLines={details ? undefined : 3}>“{invitation.notes}”</Text> : null}
        {priceMode ? <JobDetailsViewer details={invitation.jobDetails} compact /> : null}
      </View>

      {priceMode ? (
        <>
          {error ? <Banner tone="error" text={error} /> : null}
          <PriceForm compact invitation={invitation} expired={expired} busy={busy} disabled={disabled} onDecline={onDecline} onSend={onQuote} />
        </>
      ) : (
        <>
          {details ? <JobDetailsViewer details={invitation.jobDetails} /> : (
            <Pressable accessibilityRole="button" onPress={() => setDetails(true)} style={styles.more}>
              <Text style={styles.moreText}>{tr("Full details")}</Text>
              <Icon name="chevronRight" size={16} color={colors.link} />
            </Pressable>
          )}
          {error ? <Banner tone="error" text={error} /> : null}
          <View style={styles.bottom}>
            <PopupButton title={busy === "decline" ? "…" : tr("Decline")} tone="danger" onPress={onDecline} disabled={disabled || expired} flex={1} height={64} />
            <PopupButton tone="go" flex={2} height={64} onPress={onAccept} disabled={disabled || expired} loading={busy === "accept"}
              title={expired ? tr("Offer closed") : total != null ? `✓ ${tr("Accept")} · ${money(total)}` : `✓ ${tr("Accept")}`} />
          </View>
          <Text style={styles.foot}>{tr("The first worker to accept gets the job.")}</Text>
        </>
      )}
    </ActionPopup>
  );
}

function Fact({ value }: { value: string }) {
  const styles = useStyles();
  return <Text style={styles.fact}>{value}</Text>;
}

const useStyles = makeStyles((c) => ({
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  kicker: { fontFamily: fonts.extrabold, fontSize: 12.5, letterSpacing: 0.4, color: c.chipInk },
  service: { fontFamily: fonts.extrabold, fontSize: 23, lineHeight: 29, color: c.text },
  ring: { width: 60, height: 60, alignItems: "center", justifyContent: "center" },
  absolute: { position: "absolute" },
  seconds: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  secondsLow: { color: c.danger },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fact: {
    fontFamily: fonts.extrabold, fontSize: 13, color: c.text, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, overflow: "hidden",
    backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border
  },
  placeBox: { gap: 6, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt },
  place: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted },
  notes: { fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 21, color: c.text },
  mode: { fontFamily: fonts.extrabold, fontSize: 13.5, color: c.link },
  more: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40, alignSelf: "center", paddingHorizontal: 8 },
  moreText: { fontFamily: fonts.extrabold, fontSize: 14, color: c.link },
  bottom: { flexDirection: "row", gap: 10 },
  foot: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
