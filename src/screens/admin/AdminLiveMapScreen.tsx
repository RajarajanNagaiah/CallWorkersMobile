import { useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import MapView, { Circle, Marker, PROVIDER_GOOGLE } from "react-native-maps";

import type { ApiError } from "../../api/client";
import { adminLiveMap } from "../../api/priceLock";
import type { AdminLiveMap, LiveArea, LiveBooking } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Loading } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { fonts, makeStyles, useTheme } from "../../theme";
import { ListBox, ListRow, SectionTitle, StatTile, useNow } from "./adminKit";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

type Layer = "workers" | "bookings" | "demand";

const AREA_TONE: Record<string, "success" | "info" | "warning" | "muted"> = {
  LIVE: "success", RECRUITING: "info", PAUSED: "warning", HIDDEN: "muted"
};
const AREA_LABEL: Record<string, string> = { LIVE: "Live", RECRUITING: "Recruiting", PAUSED: "Paused", HIDDEN: "Hidden" };

/**
 * Admin: live map. Which areas have workers online right now (free / on a job), where bookings are live,
 * and today's searches and "No worker" per area. Refreshes every 15 seconds.
 * A customer's place shows only while their booking is live, rounded to about 100 m, with no name or phone.
 */
export function AdminLiveMapScreen() {
  const styles = useStyles();
  const mapRef = useRef<MapView>(null);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ workers: true, bookings: true, demand: true });
  const live = useQuery<AdminLiveMap, ApiError>({ queryKey: ["admin", "areas", "live"], queryFn: adminLiveMap, refetchInterval: 15_000 });
  const now = useNow(5_000);

  if (live.isPending) return <Loading text={tr("Loading the live map…")} />;
  const data = live.data;
  const workers = data?.workers ?? [];
  const bookings = data?.bookings ?? [];
  const areas = data?.areas ?? [];
  const free = workers.filter((w) => w.state === "FREE").length;
  const onJob = workers.length - free;
  const searching = bookings.filter((b) => b.status === "SEARCHING").length;
  const age = live.dataUpdatedAt ? Math.max(0, Math.round((now - live.dataUpdatedAt) / 1000)) : null;

  const focus = (a: LiveArea) => mapRef.current?.animateToRegion({
    latitude: a.latitude, longitude: a.longitude,
    latitudeDelta: Math.max(0.02, (a.radiusKm / 111) * 2.6), longitudeDelta: Math.max(0.02, (a.radiusKm / 111) * 2.6)
  }, 400);

  return (
    <Screen refreshing={live.isRefetching} onRefresh={() => void live.refetch()}>
      {live.error ? <Banner tone="error" text={live.error.message} /> : null}
      <Text style={styles.hint}>{age == null ? "" : age < 10 ? tr("Updated just now") : `Updated ${age} s ago`} {tr("· refreshes every 15 s")}</Text>

      <View style={styles.tiles}>
        <StatTile value={String(workers.length)} label={tr("Online")} tone={workers.length ? "text" : "danger"} />
        <StatTile value={String(free)} label={tr("Free")} tone="success" />
        <StatTile value={String(onJob)} label={tr("On a job")} tone="warning" />
        <StatTile value={String(searching)} label={tr("Searching")} tone="link" />
      </View>

      <View style={styles.layerRow} accessibilityRole="toolbar">
        <LayerChip label={tr("Workers")} on={layers.workers} onPress={() => setLayers((l) => ({ ...l, workers: !l.workers }))} />
        <LayerChip label={tr("Live bookings")} on={layers.bookings} onPress={() => setLayers((l) => ({ ...l, bookings: !l.bookings }))} />
        <LayerChip label={tr("Demand today")} on={layers.demand} onPress={() => setLayers((l) => ({ ...l, demand: !l.demand }))} />
      </View>

      {mapsEnabled && areas.length ? (
        <LiveMap mapRef={mapRef} data={data!} layers={layers} />
      ) : !mapsEnabled ? (
        <Banner tone="info" text={tr("The map needs the Google Maps key in this build. The lists below still show everything.")} />
      ) : null}

      <SectionTitle title={tr("BY AREA · TODAY")} />
      {areas.length === 0 ? <Text style={styles.hint}>{tr("No areas yet. Add one in Launch areas.")}</Text> : null}
      {areas.map((a) => <AreaRow key={a.localityId} area={a} onPress={mapsEnabled ? () => focus(a) : undefined} />)}

      {layers.bookings ? (
        <>
          <SectionTitle title={`LIVE BOOKINGS · ${bookings.length}`} />
          {bookings.length === 0 ? <Text style={styles.hint}>{tr("No booking is searching or running right now.")}</Text> : (
            <ListBox>
              {bookings.slice(0, 50).map((b, i) => <BookingRow key={b.bookingId} b={b} first={i === 0} />)}
            </ListBox>
          )}
        </>
      ) : null}

      {layers.workers ? (
        <>
          <SectionTitle title={`WORKERS ONLINE · ${workers.length}`} />
          {workers.length === 0 ? <Text style={styles.hint}>{tr("No worker is online now.")}</Text> : (
            <ListBox>
              {workers.slice(0, 50).map((w, i) => (
                <ListRow key={w.workerId} first={i === 0} title={w.name}
                  sub={`${w.services.join(", ") || tr("No service")} · ${w.areaName ?? tr("outside areas")} · GPS ${w.secondsAgo < 60 ? `${w.secondsAgo} s` : `${Math.round(w.secondsAgo / 60)} min`} ago`}
                  right={<Chip text={w.state === "FREE" ? tr("Free") : tr("On a job")} tone={w.state === "FREE" ? "success" : "warning"} />} />
              ))}
            </ListBox>
          )}
        </>
      ) : null}

      <Text style={styles.hint}>{tr("A customer&apos;s place shows only while their booking is live, rounded to about 100 m. No names or phone numbers, and never their home after the job.")}</Text>
    </Screen>
  );
}

function LiveMap({ mapRef, data, layers }: { mapRef: React.RefObject<MapView | null>; data: AdminLiveMap; layers: Record<Layer, boolean> }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const lats = data.areas.map((a) => a.latitude);
  const lngs = data.areas.map((a) => a.longitude);
  const pad = Math.max(...data.areas.map((a) => a.radiusKm)) / 111;
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.05, (Math.max(...lats) - Math.min(...lats)) * 1.4 + pad * 2),
    longitudeDelta: Math.max(0.05, (Math.max(...lngs) - Math.min(...lngs)) * 1.4 + pad * 2)
  };
  const areaColor = (s: string) => (s === "LIVE" ? colors.success : s === "PAUSED" ? colors.warning : s === "RECRUITING" ? colors.link : colors.muted);
  return (
    <View style={styles.mapWrap}>
      <View style={styles.mapBox}>
        <MapView ref={mapRef} style={styles.map} provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined} initialRegion={region}
          toolbarEnabled={false} rotateEnabled={false}>
          {data.areas.map((a) => (
            <Circle key={`c${a.localityId}`} center={{ latitude: a.latitude, longitude: a.longitude }} radius={a.radiusKm * 1000}
              strokeColor={areaColor(a.status)} fillColor={`${areaColor(a.status)}22`} strokeWidth={2} />
          ))}
          {layers.demand ? data.areas.map((a) => (
            <Marker key={`d${a.localityId}`} coordinate={{ latitude: a.latitude, longitude: a.longitude }} title={a.name}
              description={`Today: ${a.searchesToday} searches · ${a.noWorkerToday} no worker · ${a.workersOnline} online`}
              pinColor={a.noWorkerToday > 0 ? "red" : "azure"} opacity={0.9} />
          )) : null}
          {layers.workers ? data.workers.map((w) => (
            <Marker key={`w${w.workerId}`} coordinate={{ latitude: w.latitude, longitude: w.longitude }} title={w.name}
              description={`${w.state === "FREE" ? tr("Free") : tr("On a job")} · ${w.services.join(", ")}`}
              pinColor={w.state === "FREE" ? "green" : "orange"} />
          )) : null}
          {layers.bookings ? data.bookings.map((b) => (
            <Marker key={`b${b.bookingId}`} coordinate={{ latitude: b.latitude, longitude: b.longitude }} title={`#${b.bookingId} ${b.service}`}
              description={b.status === "SEARCHING" ? `Searching · ${b.minutesAgo} min` : `${b.workerName ?? tr("Worker")} assigned`}
              pinColor="violet" />
          )) : null}
        </MapView>
      </View>
      <Text style={styles.mapHint}>{tr("Green = free worker · orange = on a job · violet = live booking · red pin = area with “No worker” today.")}</Text>
    </View>
  );
}

function LayerChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.layer, on && styles.layerOn, pressed && styles.pressed]}>
      <Text style={[styles.layerText, on && styles.layerTextOn]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function AreaRow({ area: a, onPress }: { area: LiveArea; onPress?: () => void }) {
  const styles = useStyles();
  const body = (
    <>
      <View style={styles.cardHead}>
        <Text style={styles.name} numberOfLines={1}>{a.name}</Text>
        <Chip text={AREA_LABEL[a.status] ?? a.status} tone={AREA_TONE[a.status] ?? "muted"} />
      </View>
      <View style={styles.stats}>
        <Num value={a.workersOnline} label={tr("Online")} warnZero={a.status === "LIVE"} />
        <Num value={a.workersFree} label={tr("Free")} />
        <Num value={a.customers30Days} label={tr("Customers")} />
        <Num value={a.searchesToday} label={tr("Searches")} />
        <Num value={a.noWorkerToday} label={tr("No worker")} bad />
      </View>
      <Text style={styles.sub}>
        {a.workersOnJob} {tr("on a job ·")}{" "}{a.searchingNow} {tr("searching now")}{a.waiting ? ` · ${a.waiting} Notify me` : ""} {tr("· radius")}{" "}{a.radiusKm} {tr("km")}</Text>
    </>
  );
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityLabel={`${a.name}: show on map`} onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      {body}
    </Pressable>
  ) : <View style={styles.card}>{body}</View>;
}

function Num({ value, label, bad, warnZero }: { value: number; label: string; bad?: boolean; warnZero?: boolean }) {
  const styles = useStyles();
  const red = (bad && value > 0) || (warnZero && value === 0);
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, red && styles.red]}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

function BookingRow({ b, first }: { b: LiveBooking; first: boolean }) {
  const searching = b.status === "SEARCHING";
  return (
    <ListRow first={first} title={`#${b.bookingId} · ${b.service}`}
      sub={`${b.areaName ?? tr("outside areas")} · ${b.minutesAgo} min ago${searching ? (b.tier ? ` · ring ${b.tier}` : tr(" · waiting for workers")) : ` · ${b.workerName ?? tr("worker")}`}`}
      right={<Chip text={searching ? tr("Searching") : tr("Assigned")} tone={searching ? "info" : "success"} />} />
  );
}

const useStyles = makeStyles((c) => ({
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  tiles: { flexDirection: "row", gap: 8 },
  layerRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  layer: { paddingHorizontal: 14, minHeight: 38, borderRadius: 19, justifyContent: "center", backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  layerOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  layerText: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.muted },
  layerTextOn: { color: c.onInverse },
  pressed: { opacity: 0.7 },
  mapWrap: { gap: 6 },
  mapBox: { height: 360, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  map: { flex: 1 },
  mapHint: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 15, color: c.muted },
  card: { gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10, justifyContent: "space-between" },
  name: { flex: 1, fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: c.muted },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: "center", backgroundColor: c.surfaceAlt },
  statValue: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  red: { color: c.danger },
  statLabel: { fontFamily: fonts.medium, fontSize: 10, color: c.muted, textAlign: "center" }
}));
