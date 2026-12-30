import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import { getBookingWorker } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Booking, CustomerWorkerProfile } from "../../api/types";
import { Icon } from "../../components/brand";
import { Banner, Button, Loading } from "../../components/ui";
import { fonts, makeStyles } from "../../theme";
import { Sheet } from "../admin/adminKit";
import { tr } from "../../i18n";

const STEP: Record<string, string> = {
  AWAITING_CUSTOMER_LOCATION_CONSENT: "Share your place with the worker",
  LOCATION_SHARED: "Worker is getting ready",
  WORKER_ON_THE_WAY: "Worker on the way",
  WORKER_ARRIVED: "Worker has arrived",
  IN_PROGRESS: "Work in progress",
  COMPLETED: "Work done – pay the worker"
};

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Seconds since `from`, ticking every second (keeps renders pure). */
function useSince(fromMs: number | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (fromMs == null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [fromMs]);
  return fromMs == null ? 0 : Math.max(0, Math.floor((now - fromMs) / 1000));
}

/**
 * "Happening now": the live booking, always at the top of the customer home. One tap opens it; Call and the
 * worker's profile are right here – no scrolling.
 */
export function ActivityCard({ booking: b, fetchedAt, onOpen }: { booking: Booking; fetchedAt: number; onOpen: () => void }) {
  const styles = useStyles();
  const [profile, setProfile] = useState(false);
  const searching = b.status === "SEARCHING";
  const base = searching && b.dispatch?.secondsSearched != null ? fetchedAt - b.dispatch.secondsSearched * 1000 : null;
  const seconds = useSince(base);
  const title = searching ? `Searching · ${clock(seconds)}` : STEP[b.lifecycleStatus] ?? "Worker assigned";
  const sub = searching
    ? b.dispatch?.supply?.state === "ALL_BUSY" ? "All workers near you are busy – still looking"
      : b.dispatch?.currentTier ? `Asking workers within ring ${b.dispatch.currentTier}` : "Looking for a free worker near you"
    : b.worker ? `${b.worker.fullName} · ${b.categoryName}${b.worker.averageRating ? ` · ★ ${b.worker.averageRating.toFixed(1)}` : ""}` : b.categoryName;

  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${title}. Open booking`} onPress={onOpen} style={({ pressed }) => [styles.main, pressed && styles.pressed]}>
        <View style={styles.top}>
          <View style={[styles.dot, searching ? styles.dotBlue : styles.dotGreen]} />
          <Text style={styles.kicker}>{tr("HAPPENING NOW")}</Text>
          <Text style={styles.id}>#{b.bookingId}</Text>
        </View>
        <View style={styles.row}>
          <View style={styles.avatar}>
            {b.worker ? <Text style={styles.avatarText}>{b.worker.fullName.slice(0, 1).toUpperCase()}</Text> : <Icon name="search" size={22} color="#102A43" />}
          </View>
          <View style={styles.flex}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.sub} numberOfLines={2}>{sub}</Text>
          </View>
          <Icon name="chevronRight" size={20} color="#FFFFFF" />
        </View>
      </Pressable>
      {b.worker ? (
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => setProfile(true)} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
            <Text style={styles.actionText}>{tr("Worker profile")}</Text>
          </Pressable>
          {b.worker.mobileNumber ? (
            <Pressable accessibilityRole="button" onPress={() => void Linking.openURL(`tel:${b.worker!.mobileNumber}`)}
              style={({ pressed }) => [styles.action, styles.actionMain, pressed && styles.pressed]}>
              <Icon name="phone" size={16} color="#102A43" />
              <Text style={[styles.actionText, styles.actionMainText]}>{tr("Call")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <WorkerProfileSheet bookingId={b.bookingId} visible={profile} onClose={() => setProfile(false)} />
    </View>
  );
}

/** The assigned worker: verified, rating, jobs done, experience, about, services, recent reviews. */
export function WorkerProfileSheet({ bookingId, visible, onClose }: { bookingId: number; visible: boolean; onClose: () => void }) {
  const styles = useStyles();
  const q = useQuery<CustomerWorkerProfile, ApiError>({ queryKey: ["booking", bookingId, "worker"], queryFn: () => getBookingWorker(bookingId), enabled: visible, staleTime: 5 * 60_000 });
  const w = q.data;
  return (
    <Sheet visible={visible} title={tr("Worker profile")} onClose={onClose}>
      {q.isPending ? <Loading text={tr("Loading…")} /> : null}
      {q.error ? <Banner tone="error" text={q.error.message} /> : null}
      {w ? (
        <>
          <View style={styles.head}>
            <View style={styles.bigAvatar}><Text style={styles.bigAvatarText}>{w.fullName.slice(0, 1).toUpperCase()}</Text></View>
            <Text style={styles.name}>{w.fullName}</Text>
            {w.verified ? <Text style={styles.verified}>{tr("✓ Verified by MaasilV")}</Text> : null}
            {w.services.length ? <Text style={styles.muted}>{w.services.join(" · ")}</Text> : null}
          </View>
          <View style={styles.stats}>
            <Stat v={w.averageRating != null ? `★ ${w.averageRating.toFixed(1)}` : "New"} k={`${w.totalRatings} review${w.totalRatings === 1 ? "" : "s"}`} />
            <Stat v={String(w.jobsDone)} k="jobs done" />
            <Stat v={w.experienceYears != null ? String(Number(w.experienceYears)) : "—"} k="yrs experience" />
            <Stat v={String(w.joinedYear)} k="joined" />
          </View>
          {w.about ? (
            <View style={styles.box}>
              <Text style={styles.label}>ABOUT</Text>
              <Text style={styles.body}>{w.about}</Text>
            </View>
          ) : null}
          {w.recentReviews.length ? (
            <View style={styles.box}>
              <Text style={styles.label}>{tr("RECENT REVIEWS")}</Text>
              {w.recentReviews.map((r, i) => (
                <View key={i} style={[styles.review, i > 0 && styles.reviewLine]}>
                  <Text style={styles.reviewHead}>★ {r.stars}{r.by ? ` · ${r.by}` : ""} <Text style={styles.muted}>· {new Date(r.at).toLocaleDateString("en-IN")}</Text></Text>
                  {r.comment ? <Text style={styles.body}>“{r.comment}”</Text> : null}
                </View>
              ))}
            </View>
          ) : null}
          <Text style={styles.muted}>{tr("Only what the worker wrote and jobs done on MaasilV are shown.")}</Text>
        </>
      ) : null}
      <Button title={tr("Close")} variant="link" onPress={onClose} />
    </Sheet>
  );
}

function Stat({ v, k }: { v: string; k: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statV}>{v}</Text>
      <Text style={styles.statK}>{k}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: { borderRadius: 22, padding: 14, gap: 10, backgroundColor: "#102A43", borderWidth: 1, borderColor: c.border },
  main: { gap: 10 },
  pressed: { opacity: 0.8 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotGreen: { backgroundColor: "#5CD39A" },
  dotBlue: { backgroundColor: "#7DB7F5" },
  kicker: { fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 0.4, color: "#FFB27D" },
  id: { marginLeft: "auto", fontFamily: fonts.medium, fontSize: 12, color: "rgba(255,255,255,0.7)" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "#FF8A3D" },
  avatarText: { fontFamily: fonts.extrabold, fontSize: 18, color: "#102A43" },
  flex: { flex: 1 },
  title: { fontFamily: fonts.extrabold, fontSize: 17, color: "#FFFFFF" },
  sub: { fontFamily: fonts.regular, fontSize: 13, color: "rgba(255,255,255,0.82)" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1, minHeight: 42, borderRadius: 12, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.12)" },
  actionMain: { backgroundColor: "#FF8A3D" },
  actionText: { fontFamily: fonts.extrabold, fontSize: 14, color: "#FFFFFF" },
  actionMainText: { color: "#102A43" },
  head: { alignItems: "center", gap: 4 },
  bigAvatar: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  bigAvatarText: { fontFamily: fonts.extrabold, fontSize: 30, color: c.chipInk },
  name: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  verified: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.success, backgroundColor: c.successBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  muted: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted, textAlign: "center" },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, paddingVertical: 9, borderRadius: 14, alignItems: "center", backgroundColor: c.surfaceAlt },
  statV: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  statK: { fontFamily: fonts.medium, fontSize: 10.5, color: c.muted, textAlign: "center" },
  box: { gap: 6, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: c.border },
  label: { fontFamily: fonts.extrabold, fontSize: 11.5, color: c.muted },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text },
  review: { gap: 2, paddingTop: 6 },
  reviewLine: { borderTopWidth: 1, borderTopColor: c.border },
  reviewHead: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text }
}));
