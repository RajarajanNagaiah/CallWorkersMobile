import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View } from "react-native";
import * as Location from "expo-location";
import MapView, { Circle, Marker, PROVIDER_GOOGLE, type MapPressEvent } from "react-native-maps";

import type { ApiError } from "../../api/client";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { adminAreaDemand, adminAreaHistory, adminCreateArea, adminListAreas, adminSetAreaStatus, adminUpdateArea } from "../../api/priceLock";
import type { AdminArea, AreaDemandRow, AreaHistoryItem, AreaStatus, SaveAreaRequest } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { mapsEnabled } from "../../config/env";
import { Icon } from "../../components/brand";
import { getCurrentGpsLocation } from "../../utils/location";
import { fonts, makeStyles, useTheme } from "../../theme";
import { FilterTabs, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";
import { Chip } from "./adminUi";
import { tr } from "../../i18n";

const KEY = ["admin", "areas"] as const;

const STATUS: Record<AreaStatus, { label: string; tone: "success" | "warning" | "muted" | "info"; help: string }> = {
  LIVE: { label: "Live", tone: "success", help: "Customers can book here." },
  RECRUITING: { label: "Recruiting", tone: "info", help: "Workers join and go online; customers see “Coming soon”." },
  PAUSED: { label: "Paused", tone: "warning", help: "Bookings stopped for now (e.g. too few workers)." },
  HIDDEN: { label: "Hidden", tone: "muted", help: "Not shown anywhere." }
};
const ORDER: AreaStatus[] = ["LIVE", "RECRUITING", "PAUSED", "HIDDEN"];

type Tab = "areas" | "demand";

/**
 * Admin: launch areas. Each area (Poonamallee first) is a circle; the admin decides when it is LIVE.
 * Counts show home workers, ready workers, who is online now and the "Notify me" demand.
 */
export function AdminAreasScreen() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("areas");
  const [editing, setEditing] = useState<AdminArea | "new" | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const areas = useQuery<AdminArea[], ApiError>({ queryKey: KEY, queryFn: adminListAreas, refetchInterval: 30_000 });
  const demand = useQuery<AreaDemandRow[], ApiError>({ queryKey: [...KEY, "demand"], queryFn: () => adminAreaDemand(50), enabled: tab === "demand" });

  const status = useMutation<AdminArea, ApiError, { area: AdminArea; to: AreaStatus; warn: string }>({
    mutationFn: ({ area, to, warn }) => {
      describeNextChange({ setting: `${area.name} status`, screen: "Launch areas", from: STATUS[area.status as AreaStatus]?.label ?? area.status,
        to: STATUS[to].label, impact: warn, destructive: to === "PAUSED" || to === "HIDDEN" });
      return adminSetAreaStatus(area.localityId, to);
    },
    onMutate: () => setNotice(null),
    onSuccess: (a) => {
      setNotice({ tone: "success", text: `${a.name} is now ${STATUS[a.status as AreaStatus]?.label ?? a.status}.${a.status === "LIVE" && a.waiting ? ` ${a.waiting} people who tapped “Notify me” get a message.` : ""}` });
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: (e) => setNotice(isCancelledChange(e) ? null : { tone: "error", text: e.message })
  });

  const change = (area: AdminArea, to: AreaStatus) => {
    if (to === area.status) return;
    const warn = to === "LIVE"
      ? `Customers in ${area.name} can book from now. Online now: ${area.onlineNow} worker${area.onlineNow === 1 ? "" : "s"}.${area.onlineNow < 3 ? " That is few – bookings may find no worker." : ""}`
      : to === "PAUSED" ? `New bookings in ${area.name} stop. Running jobs continue.` : STATUS[to].help;
    status.mutate({ area, to, warn });
  };

  if (areas.isPending) return <Loading text={tr("Loading areas…")} />;
  const list = [...(areas.data ?? [])].sort((a, b) => ORDER.indexOf(a.status as AreaStatus) - ORDER.indexOf(b.status as AreaStatus) || a.displayOrder - b.displayOrder);
  const live = list.filter((a) => a.status === "LIVE").length;

  return (
    <Screen refreshing={areas.isRefetching} onRefresh={() => { void areas.refetch(); if (tab === "demand") void demand.refetch(); }}>
      {areas.error ? <Banner tone="error" text={areas.error.message} /> : null}
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}
      <Text style={styles.hint}>{live} {tr("of")}{" "}{list.length} {tr("areas live. Recruit workers first, then turn an area LIVE when enough are online.")}</Text>

      <FilterTabs<Tab> items={[{ key: "areas", label: "Areas" }, { key: "demand", label: "Notify me demand" }]} value={tab} onChange={setTab} />

      {tab === "areas" ? (
        <>
          {mapsEnabled && list.length ? <AreasMap areas={list} onPick={(a) => setEditing(a)} /> : null}
          {list.map((a) => (
            <AreaCard key={a.localityId} area={a} busy={status.isPending && status.variables?.area.localityId === a.localityId}
              onStatus={(to) => change(a, to)} onEdit={() => setEditing(a)} />
          ))}
          <Button title={tr("Add an area")} variant="secondary" onPress={() => setEditing("new")} />
        </>
      ) : (
        <DemandList query={demand} />
      )}

      <AreaEditor area={editing} onClose={() => setEditing(null)}
        onSaved={(name) => { setEditing(null); setNotice({ tone: "success", text: `${name} saved.` }); void queryClient.invalidateQueries({ queryKey: KEY }); }} />
    </Screen>
  );
}

function AreaCard({ area: a, busy, onStatus, onEdit }: { area: AdminArea; busy: boolean; onStatus: (to: AreaStatus) => void; onEdit: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const st = STATUS[a.status as AreaStatus] ?? STATUS.HIDDEN;
  const services = a.onlineByService.map((s) => `${s.categoryName} ${s.count}`).join(" · ");
  return (
    <View style={styles.card}>
      <View style={styles.cardHead}>
        <View style={styles.flex}>
          <Text style={styles.name}>{a.name}{a.nameTamil ? ` · ${a.nameTamil}` : ""}</Text>
          <Text style={styles.sub}>{a.pincode ? `${a.pincode} · ` : ""}{tr("radius")}{" "}{a.radiusKm} {tr("km")}{a.launchedAt ? ` · live since ${new Date(a.launchedAt).toLocaleDateString("en-IN")}` : ""}</Text>
        </View>
        <Chip text={tr(st.label)} tone={st.tone} />
      </View>
      <View style={styles.stats}>
        <Stat value={a.onlineNow} label={tr("Online now")} strong />
        <Stat value={a.readyWorkers} label={tr("Ready")} />
        <Stat value={a.workers} label={tr("Home workers")} />
        <Stat value={a.waiting} label={tr("Notify me")} />
      </View>
      {services ? <Text style={styles.sub}>{tr("Online by service:")}{" "}{services}</Text> : null}
      <Text style={styles.sub}>{tr("Last 30 days:")}{" "}{a.bookings30Days} {tr("bookings ·")}{" "}{a.completed30Days} {tr("done ·")}{" "}{a.noWorker30Days} {tr("no worker")}</Text>
      <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel={`${a.name} status`}>
        {ORDER.map((s) => {
          const on = a.status === s;
          return (
            <Pressable key={s} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: busy }} disabled={busy || on}
              onPress={() => onStatus(s)} style={[styles.segItem, on && { backgroundColor: colors.inverse }]}>
              <Text style={[styles.segText, { color: on ? colors.onInverse : colors.muted }]}>{tr(STATUS[s].label)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Button title={tr("Edit centre, radius, name")} variant="link" onPress={onEdit} />
    </View>
  );
}

function Stat({ value, label, strong }: { value: number; label: string; strong?: boolean }) {
  const styles = useStyles();
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={[styles.statValue, strong && value === 0 && styles.zero]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function circleColors(status: string, c: { success: string; warning: string; muted: string; link: string }) {
  const base = status === "LIVE" ? c.success : status === "PAUSED" ? c.warning : status === "RECRUITING" ? c.link : c.muted;
  return { stroke: base, fill: `${base}33` };
}

function AreasMap({ areas, onPick }: { areas: AdminArea[]; onPick: (a: AdminArea) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const lats = areas.map((a) => a.latitude);
  const lngs = areas.map((a) => a.longitude);
  const region = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
    latitudeDelta: Math.max(0.05, (Math.max(...lats) - Math.min(...lats)) * 1.6),
    longitudeDelta: Math.max(0.05, (Math.max(...lngs) - Math.min(...lngs)) * 1.6)
  };
  return (
    <View style={styles.mapWrap}>
      <View style={styles.mapBox}>
      <MapView style={styles.map} provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined} initialRegion={region}
        toolbarEnabled={false} rotateEnabled={false}>
        {areas.map((a) => {
          const col = circleColors(a.status, colors);
          return (
            <Circle key={`c${a.localityId}`} center={{ latitude: a.latitude, longitude: a.longitude }} radius={a.radiusKm * 1000}
              strokeColor={col.stroke} fillColor={col.fill} strokeWidth={2} />
          );
        })}
        {areas.map((a) => (
          <Marker key={`m${a.localityId}`} coordinate={{ latitude: a.latitude, longitude: a.longitude }} title={a.name}
            description={`${STATUS[a.status as AreaStatus]?.label ?? a.status} · ${a.onlineNow} online`} onCalloutPress={() => onPick(a)}
            pinColor={a.status === "LIVE" ? "green" : a.status === "PAUSED" ? "orange" : "azure"} />
        ))}
      </MapView>
      </View>
      <Text style={styles.mapHint}>{tr("Green = live, blue = recruiting, orange = paused. Tap a pin, then its name, to edit.")}</Text>
    </View>
  );
}

function AreaEditor({ area, onClose, onSaved }: { area: AdminArea | "new" | null; onClose: () => void; onSaved: (name: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const isNew = area === "new";
  const a = area && area !== "new" ? area : null;
  const [form, setForm] = useState<Record<string, string>>({});
  const [openedFor, setOpenedFor] = useState<AdminArea | "new" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const mapRef = useRef<MapView>(null);
  const [query, setQuery] = useState("");
  const [finding, setFinding] = useState<"search" | "gps" | null>(null);
  const [placeName, setPlaceName] = useState<string | null>(null);

  // Fill the form each time the sheet opens for another area.
  if (area !== openedFor) {
    setOpenedFor(area);
    setProblem(null);
    setQuery("");
    setPlaceName(null);
    setForm(a ? {
      name: a.name, nameTamil: a.nameTamil ?? "", pincode: a.pincode ?? "", latitude: String(a.latitude), longitude: String(a.longitude),
      radiusKm: String(a.radiusKm), displayOrder: String(a.displayOrder)
    } : { name: "", nameTamil: "", pincode: "", latitude: "13.0469", longitude: "80.0946", radiusKm: "2", displayOrder: "100" });
  }

  const history = useQuery<AreaHistoryItem[], ApiError>({
    queryKey: [...KEY, "history", a?.localityId], queryFn: () => adminAreaHistory(a!.localityId), enabled: !!a
  });

  const save = useMutation<AdminArea, ApiError, SaveAreaRequest>({
    mutationFn: (r) => {
      const text = (x: { name?: string | null; latitude: number; longitude: number; radiusKm: number }) =>
        `${x.name ?? ""} · ${Number(x.latitude).toFixed(5)}, ${Number(x.longitude).toFixed(5)} · ${x.radiusKm} km`;
      describeNextChange({ setting: a ? `Area ${a.name}` : `New area ${r.name}`, screen: "Launch areas", from: a ? text(a) : null, to: text(r),
        impact: "Who counts as inside the area (booking, worker counts, Notify me) changes at once." });
      return a ? adminUpdateArea(a.localityId, r) : adminCreateArea(r);
    },
    onSuccess: (saved) => onSaved(saved.name)
  });

  const set = (k: string) => (t: string) => setForm((f) => ({ ...f, [k]: t }));
  const lat = Number(form.latitude);
  const lng = Number(form.longitude);
  const radius = Number(form.radiusKm);
  const pointOk = Number.isFinite(lat) && Number.isFinite(lng) && lat >= 6 && lat <= 38 && lng >= 68 && lng <= 98;

  const submit = () => {
    if ((form.name ?? "").trim().length < 2) return setProblem("Enter the area name.");
    if (!pointOk) return setProblem("Centre must be inside India (latitude 6–38, longitude 68–98).");
    if (!Number.isFinite(radius) || radius < 0.5 || radius > 15) return setProblem("Radius must be 0.5–15 km.");
    if (form.pincode && !/^[1-9][0-9]{5}$/.test(form.pincode)) return setProblem("Pincode must be 6 digits.");
    setProblem(null);
    save.mutate({
      name: form.name.trim(), nameTamil: form.nameTamil.trim() || null, pincode: form.pincode.trim() || null,
      latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lng * 1e6) / 1e6, radiusKm: Math.round(radius * 10) / 10,
      displayOrder: Math.max(0, Math.min(1000, Number(form.displayOrder) || 0))
    });
  };

  /** Puts the centre at a point; with recentre the map also moves there (search, my location). Fills an empty pincode. */
  const placePin = (latitude: number, longitude: number, recentre: boolean) => {
    setForm((f) => ({ ...f, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) }));
    if (recentre) {
      const d = Math.max(0.02, (Number.isFinite(radius) ? radius : 2) * 0.03);
      mapRef.current?.animateToRegion({ latitude, longitude, latitudeDelta: d, longitudeDelta: d }, 400);
    }
    // The phone's own geocoder (no Google API cost): the place name under the map, and the pincode if none was typed.
    Location.reverseGeocodeAsync({ latitude, longitude }).then((r) => {
      const p = r[0];
      if (!p) return;
      setPlaceName([p.district ?? p.name, p.city ?? p.subregion, p.postalCode].filter(Boolean).join(", ") || null);
      if (p.postalCode && /^[1-9][0-9]{5}$/.test(p.postalCode)) setForm((f) => (f.pincode ? f : { ...f, pincode: p.postalCode! }));
    }, () => setPlaceName(null));
  };

  const movePin = (e: MapPressEvent) => placePin(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude, false);

  /** "Poonamallee bus stand" → the first match the phone's geocoder finds (India added when the name alone finds nothing). */
  const findPlace = async () => {
    const text = query.trim();
    if (text.length < 3) return setProblem("Type at least 3 letters of a place or landmark.");
    setProblem(null);
    setFinding("search");
    try {
      let hits = await Location.geocodeAsync(text);
      if (!hits.length && !/india/i.test(text)) hits = await Location.geocodeAsync(`${text}, Tamil Nadu, India`);
      const hit = hits.find((h) => h.latitude >= 6 && h.latitude <= 38 && h.longitude >= 68 && h.longitude <= 98);
      if (!hit) setProblem(`No place found for “${text}”. Try a nearby landmark or the pincode.`);
      else placePin(hit.latitude, hit.longitude, true);
    } catch {
      setProblem("Place search is not available on this phone. Move the pin on the map instead.");
    } finally {
      setFinding(null);
    }
  };

  const goToMyLocation = async () => {
    setProblem(null);
    setFinding("gps");
    try {
      const fix = await getCurrentGpsLocation();
      placePin(fix.latitude, fix.longitude, true);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not read your location.");
    } finally {
      setFinding(null);
    }
  };

  const stepRadius = (delta: number) =>
    setForm((f) => {
      const next = Math.min(15, Math.max(0.5, Math.round(((Number(f.radiusKm) || 2) + delta) * 2) / 2));
      return { ...f, radiusKm: String(next) };
    });

  return (
    <Sheet visible={!!area} onClose={onClose} title={isNew ? tr("Add an area") : `Edit ${a?.name ?? ""}`}
      sub={tr("Search a place, use your location, or tap / drag the pin. Customers inside the circle can book once the area is LIVE.")}>
      <View style={styles.searchRow}>
        <View style={styles.flex}>
          <TextField label={tr("Search a place or landmark")} value={query} onChangeText={setQuery} placeholder={tr("e.g. Poonamallee bus stand")}
            returnKeyType="search" onSubmitEditing={() => void findPlace()} maxLength={120} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Find this place")} onPress={() => void findPlace()} disabled={finding !== null}
          style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
          {finding === "search" ? <ActivityIndicator color={colors.text} /> : <Icon name="search" size={20} color={colors.text} />}
        </Pressable>
      </View>
      {mapsEnabled && pointOk ? (
        <View style={styles.editMap}>
          <MapView ref={mapRef} style={styles.map} provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: Math.max(0.02, radius * 0.03), longitudeDelta: Math.max(0.02, radius * 0.03) }}
            onPress={movePin} toolbarEnabled={false} rotateEnabled={false}>
            {Number.isFinite(radius) && radius > 0 ? (
              <Circle center={{ latitude: lat, longitude: lng }} radius={radius * 1000} strokeColor={colors.accent} fillColor={`${colors.accent}33`} strokeWidth={2} />
            ) : null}
            <Marker coordinate={{ latitude: lat, longitude: lng }} draggable
              onDragEnd={(e) => placePin(e.nativeEvent.coordinate.latitude, e.nativeEvent.coordinate.longitude, false)} />
          </MapView>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Use my current location")} onPress={() => void goToMyLocation()} disabled={finding !== null}
            style={({ pressed }) => [styles.myLoc, pressed && styles.pressed]}>
            {finding === "gps" ? <ActivityIndicator color={colors.text} /> : <Icon name="crosshair" size={20} color={colors.text} />}
          </Pressable>
          <View style={styles.mapCaption} pointerEvents="none">
            <Text style={styles.mapCaptionText} numberOfLines={2}>
              {placeName ? `${placeName} · ` : ""}{lat.toFixed(6)}, {lng.toFixed(6)}
            </Text>
          </View>
        </View>
      ) : mapsEnabled ? null : (
        <View>
          <Banner tone="warning" text={tr("The map is not in this build (no Google Maps key). Search a place or use your location – or type the centre below.")} />
          <Button title={tr("Use my current location")} variant="secondary" loading={finding === "gps"} onPress={() => void goToMyLocation()} />
          {placeName ? <Text style={styles.hint}>{placeName}</Text> : null}
        </View>
      )}
      <View style={styles.radiusBox}>
        <Text style={styles.radiusLabel}>{tr("Radius")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Smaller radius")} onPress={() => stepRadius(-0.5)} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <Text style={styles.radiusValue} accessibilityLiveRegion="polite">{Number.isFinite(radius) ? `${radius} km` : "—"}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Bigger radius")} onPress={() => stepRadius(0.5)} style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}>
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>
      <TextField label={tr("Name")} value={form.name ?? ""} onChangeText={set("name")} maxLength={80} />
      <TextField label={tr("Tamil name (optional)")} value={form.nameTamil ?? ""} onChangeText={set("nameTamil")} maxLength={80} />
      <View style={styles.row}>
        <View style={styles.flex}><TextField label={tr("Latitude")} value={form.latitude ?? ""} onChangeText={set("latitude")} keyboardType="numeric" maxLength={11} /></View>
        <View style={styles.flex}><TextField label={tr("Longitude")} value={form.longitude ?? ""} onChangeText={set("longitude")} keyboardType="numeric" maxLength={11} /></View>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}><TextField label={tr("Pincode")} value={form.pincode ?? ""} onChangeText={set("pincode")} keyboardType="number-pad" maxLength={6} /></View>
        <View style={styles.flex}><TextField label={tr("Order")} value={form.displayOrder ?? ""} onChangeText={set("displayOrder")} keyboardType="number-pad" maxLength={4} /></View>
      </View>
      {problem ? <Banner tone="error" text={problem} /> : null}
      {save.error && !isCancelledChange(save.error) ? <Banner tone="error" text={save.error.message} /> : null}
      <Button title={isNew ? tr("Add area (Recruiting)") : tr("Save")} onPress={submit} loading={save.isPending} />
      <Button title={tr("Cancel")} variant="link" onPress={onClose} />
      {a && history.data?.length ? (
        <>
          <SectionTitle title={tr("Status history")} />
          <ListBox>
            {history.data.slice(0, 10).map((h, i) => (
              <ListRow key={`${h.changedAt}-${i}`} first={i === 0} title={`${h.oldStatus ?? "—"} → ${h.newStatus}`}
                sub={`${new Date(h.changedAt).toLocaleString("en-IN")}${h.changedBy ? ` · ${h.changedBy}` : ""}${h.note ? ` · ${h.note}` : ""}`} />
            ))}
          </ListBox>
        </>
      ) : null}
    </Sheet>
  );
}

function DemandList({ query }: { query: { data?: AreaDemandRow[]; isPending: boolean; error: ApiError | null } }) {
  const styles = useStyles();
  if (query.isPending) return <Loading text={tr("Loading…")} />;
  if (query.error) return <Banner tone="error" text={query.error.message} />;
  const rows = query.data ?? [];
  if (!rows.length) return <Text style={styles.hint}>{tr("No “Notify me” taps yet.")}</Text>;
  return (
    <>
      <Text style={styles.hint}>{tr("Places (about 1 km) where people tapped “Notify me”. Many taps near an area = a good next area to open.")}</Text>
      <ListBox>
        {rows.map((r, i) => (
          <ListRow key={`${r.areaLat},${r.areaLng}`} first={i === 0}
            title={`${r.customers} customer${r.customers === 1 ? "" : "s"}${r.workers ? ` · ${r.workers} worker${r.workers === 1 ? "" : "s"}` : ""}${r.nearestArea ? ` · near ${r.nearestArea}` : ""}`}
            sub={`${r.areaLat.toFixed(2)}, ${r.areaLng.toFixed(2)}${r.nearestKm != null ? ` · ${r.nearestKm.toFixed(1)} km away` : ""}${r.topService ? ` · mostly ${r.topService}` : ""} · last ${new Date(r.lastTappedAt).toLocaleDateString("en-IN")}`} />
        ))}
      </ListBox>
    </>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", gap: 8 },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  card: { gap: 10, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  name: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: c.muted },
  stats: { flexDirection: "row", gap: 6 },
  stat: { flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: "center", backgroundColor: c.surfaceAlt },
  statValue: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  zero: { color: c.danger },
  statLabel: { fontFamily: fonts.medium, fontSize: 10.5, color: c.muted, textAlign: "center" },
  segment: { flexDirection: "row", gap: 4, padding: 4, borderRadius: 14, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  segItem: { flex: 1, minHeight: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  segText: { fontFamily: fonts.extrabold, fontSize: 11.5, textAlign: "center" },
  mapWrap: { gap: 6 },
  map: { flex: 1 },
  mapHint: { fontFamily: fonts.regular, fontSize: 11, color: c.muted },
  mapBox: { height: 260, borderRadius: 18, overflow: "hidden", borderWidth: 1, borderColor: c.border },
  editMap: { height: 330, borderRadius: 16, overflow: "hidden" },
  searchRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  iconBtn: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border, marginBottom: 2 },
  pressed: { opacity: 0.7 },
  myLoc: { position: "absolute", right: 10, top: 10, width: 46, height: 46, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  mapCaption: { position: "absolute", left: 10, right: 66, bottom: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: c.surface },
  mapCaptionText: { fontFamily: fonts.semibold, fontSize: 12, color: c.muted },
  radiusBox: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  radiusLabel: { flex: 1, fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  radiusValue: { minWidth: 64, textAlign: "center", fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  stepBtn: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  stepText: { fontFamily: fonts.extrabold, fontSize: 22, color: c.text }
}));
