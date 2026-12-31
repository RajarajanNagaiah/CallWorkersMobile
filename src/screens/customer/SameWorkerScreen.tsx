import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { Text, View } from "react-native";

import { getSameWorker } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { SameWorkerOffer } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { fonts, makeStyles } from "../../theme";
import { Avatar } from "./customerUi";

type Props = NativeStackScreenProps<CustomerStackParamList, "SameWorker">;

/**
 * "Same worker again" (mockup NxAgain, 2026-12-31): the worker of a finished booking gets the new job alone for the
 * first 30 seconds; if he is offline, busy or says no, the normal nearby search runs. Price and place sharing as usual.
 */
export function SameWorkerScreen({ route, navigation }: Props) {
  const styles = useStyles();
  const offer = useQuery<SameWorkerOffer, ApiError>({
    queryKey: ["same-worker", route.params.bookingId],
    queryFn: () => getSameWorker(route.params.bookingId)
  });

  if (offer.isPending) return <Loading text={tr("Loading…")} />;
  const o = offer.data;

  const start = (withWorker: boolean) => {
    if (!o) return;
    const category = { categoryId: o.categoryId, categoryName: o.category };
    if (withWorker) useBookingDraft.getState().setSameWorker(category, { workerId: o.workerId, name: o.name, seconds: o.firstSeconds });
    else useBookingDraft.getState().setCategory(category);
    navigation.navigate("ConfirmLocation");
  };

  const last = o?.lastJobAt ? new Date(o.lastJobAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null;
  const steps = [
    tr("He alone gets the job first, for {n} s", { n: o?.firstSeconds ?? 30 }),
    tr("If he can’t, nearby workers are asked automatically"),
    tr("Price, place sharing – all as usual")
  ];

  return (
    <Screen
      footer={o ? (
        <View style={styles.foot}>
          {o.available ? <Button title={`🔁 ${tr("Ask {name}", { name: o.name })}`} onPress={() => start(true)} /> : null}
          <Button title={tr("Anyone nearby is fine")} variant="secondary" onPress={() => start(false)} />
        </View>
      ) : undefined}
    >
      {offer.error ? <Banner tone="error" text={offer.error.message} /> : null}
      {o ? (
        <>
          <View style={styles.card}>
            <Avatar name={o.name} size={54} />
            <View style={styles.flex}>
              <Text style={styles.name} numberOfLines={1}>{o.name}</Text>
              <Text style={styles.meta} numberOfLines={2}>
                {o.category}{o.averageRating != null ? ` · ★ ${o.averageRating}` : ""}{last ? ` · ${tr("last time")} ${last}` : ""}
              </Text>
            </View>
          </View>
          {!o.available && o.reason ? <Banner tone="warning" text={tr(o.reason)} /> : null}
          <View style={styles.how}>
            <Text style={styles.howTitle}>{tr("How it works")}</Text>
            {steps.map((t, i) => (
              <View key={i} style={styles.step}>
                <Text style={styles.stepNo}>{i + 1}</Text>
                <Text style={styles.stepText}>{t}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  foot: { gap: 8 },
  card: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  name: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text },
  meta: { fontFamily: fonts.regular, fontSize: 12.5, color: c.muted },
  how: { gap: 6, padding: 12, borderRadius: 16, backgroundColor: c.surfaceAlt },
  howTitle: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  step: { flexDirection: "row", gap: 8 },
  stepNo: { fontFamily: fonts.extrabold, fontSize: 12.5, color: c.link },
  stepText: { flex: 1, fontFamily: fonts.regular, fontSize: 12.5, color: c.text }
}));
