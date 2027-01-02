import { zodResolver } from "@hookform/resolvers/zod";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { getActiveBooking, getCategories, getRetryableBooking } from "../../api/bookings";
import { ActivityCard } from "./ActivityCard";
import type { ApiError } from "../../api/client";
import { getCustomerOpenPayments } from "../../api/jobPayments";
import { getCustomerProfile, updateCustomerName } from "../../api/profile";
import type { Booking, Category, CustomerOpenPayments, CustomerProfile } from "../../api/types";
import { money } from "../../components/PriceLock";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { HomeLayout, LogoutButton } from "../../components/HomeLayout";
import { useJobSettings } from "../../components/JobDetails";
import { InboxBell } from "../InboxScreen";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import type { CustomerStackParamList } from "../../navigation/types";
import { unregisterForPush } from "../../notifications/push";
import { useAuthStore } from "../../store/authStore";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { nameFormSchema, type NameForm } from "../../utils/validation";
import { Panel } from "./customerUi";
import { RetryCard } from "./RetryCard";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<CustomerStackParamList, "CustomerHome">;

const HOW_IT_WORKS = [
  { title: "Choose a service", text: " and confirm where." },
  { title: "Nearest first:", text: " 3 km, 5 km, then 10 km." },
  { title: "One worker accepts", text: " and comes to you." }
];

export function CustomerHomeScreen({ navigation }: Props) {
  const styles = useStyles();
  const signOut = useAuthStore((s) => s.signOut);
  const jobSettings = useJobSettings();
  const profile = useQuery<CustomerProfile, ApiError>({ queryKey: ["customer", "profile"], queryFn: getCustomerProfile });
  // A search or job that is still running (app restart, came back from another screen).
  const active = useQuery<Booking | null, ApiError>({ queryKey: ["booking", "active"], queryFn: getActiveBooking });
  // A request that found no worker (last 24 h): shown with "Search again" so the details are not typed again.
  const retryable = useQuery<Booking | null, ApiError>({
    queryKey: ["booking", "retryable"],
    queryFn: getRetryableBooking,
    enabled: active.isSuccess && !active.data
  });
  // Shortcuts to the first few services (same cached list as the "Choose a service" screen).
  // Payment confirmation: a payment to confirm (money paid directly to the worker) is shown first.
  const payments = useQuery<CustomerOpenPayments, ApiError>({ queryKey: ["booking", "payments-open"], queryFn: getCustomerOpenPayments, retry: 1 });
  const toConfirm = payments.data?.blocking ?? payments.data?.items.find((x) => x.canAnswer && x.customerAnswer !== "PAID") ?? null;
  const categories = useQuery<Category[], ApiError>({ queryKey: ["categories"], queryFn: getCategories, staleTime: 10 * 60_000 });
  const popular = useMemo(() => {
    const all = categories.data ?? [];
    const parentIds = new Set(all.map((c) => c.parentCategoryId).filter((id): id is number => id !== null));
    return all.filter((c) => !parentIds.has(c.categoryId)).slice(0, 4);
  }, [categories.data]);

  const refetchActive = active.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchActive();
    }, [refetchActive])
  );

  const startFind = () => {
    useBookingDraft.getState().reset();
    navigation.navigate("SelectCategory");
  };
  // A service tile skips the list: the service is chosen, go straight to the location step.
  const startWith = (c: Category) => {
    const draft = useBookingDraft.getState();
    draft.reset();
    draft.setCategory({ categoryId: c.categoryId, categoryName: c.categoryName });
    navigation.navigate("ConfirmLocation");
  };

  if (profile.isPending) return <Loading text={tr("Loading your profile…")} />;

  const name = profile.data?.fullName;
  return (
    <HomeLayout
      title={name ? `Hello, ${name}` : tr("Hello")}
      subtitle={profile.data?.mobileNumber ? `+91 ${profile.data.mobileNumber}` : null}
      initial={name ?? "M"}
      headerRight={<InboxBell onPress={() => navigation.navigate("Inbox")} />}
      refreshing={profile.isRefetching}
      onRefresh={() => {
        void profile.refetch();
        void active.refetch();
        void retryable.refetch();
        void categories.refetch();
        void payments.refetch();
      }}
      footer={<LogoutButton onPress={() => void unregisterForPush().finally(() => signOut())} />}
    >
      {profile.error ? <Banner tone="error" text={profile.error.message} /> : null}
      {profile.data && !name ? <NameCard /> : null}

      {toConfirm ? (
        <Panel highlight>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {toConfirm.kind === "CANCEL_CHARGE" ? tr("Travel charge to pay") : tr("Confirm your payment")}
          </Text>
          <Text style={styles.pendingText}>
            {tr("Booking #")}{toConfirm.bookingId}{toConfirm.categoryName ? ` · ${toConfirm.categoryName}` : ""}
            {(toConfirm.amountDue ?? toConfirm.workerAmount) != null ? ` · ${money((toConfirm.amountDue ?? toConfirm.workerAmount)!)}` : ""}.
            {payments.data?.blocking ? tr(" Confirm it to book again.") : ""}
          </Text>
          <Button title={tr("Open and confirm")} onPress={() => navigation.navigate("BookingProgress", { bookingId: toConfirm.bookingId })} />
        </Panel>
      ) : null}

      {active.data ? (
        <ActivityCard booking={active.data} fetchedAt={active.dataUpdatedAt}
          onOpen={() => navigation.navigate("BookingProgress", { bookingId: active.data!.bookingId })} />
      ) : (
        <HeroCard
          eyebrow={tr("Nearby help")}
          title={tr("Need a worker\ntoday?")}
          text={tr("Pick a service. We ask the nearest available workers first.")}
          button={tr("Find a worker")}
          loading={active.isPending}
          onPress={startFind}
        />
      )}
      {active.error ? <Banner tone="warning" text={active.error.message} /> : null}
      {!active.data && retryable.data ? (
        <Panel>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {tr("Pending:")}{" "}{retryable.data.categoryName}
          </Text>
          <Text style={styles.pendingText}>
            {retryable.data.status === "NO_WORKER_AVAILABLE" ? tr("No worker was free last time.") : tr("You cancelled this search.")} {tr("Your details are saved.")}</Text>
          <RetryCard booking={retryable.data} />
        </Panel>
      ) : null}
      <Button title={tr("My bookings & ratings")} variant="secondary" onPress={() => navigation.navigate("MyBookings")} />
      {jobSettings.data?.scheduleEnabled ? (
        <Button title={`📅 ${tr("Scheduled jobs")}`} variant="secondary" onPress={() => navigation.navigate("MySchedules")} style={styles.scheduleBtn} />
      ) : null}

      {!active.data && popular.length > 0 ? (
        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{tr("Popular services")}</Text>
            <Button title={tr("See all")} variant="link" onPress={startFind} style={styles.seeAll} />
          </View>
          <View style={styles.tiles}>
            {popular.map((c) => (
              <Pressable
                key={c.categoryId}
                accessibilityRole="button"
                accessibilityLabel={`Find a worker: ${c.categoryName}`}
                onPress={() => startWith(c)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
              >
                <IconTile name={serviceIcon(c.categoryName)} size={44} />
                <Text style={styles.tileText} numberOfLines={2}>{c.categoryName}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.how}>
        <Text style={styles.howTitle} accessibilityRole="header">{tr("How MaasilV works")}</Text>
        {HOW_IT_WORKS.map((s, i) => (
          <View key={s.title} style={styles.howRow}>
            <View style={styles.howNum}><Text style={styles.howNumText}>{i + 1}</Text></View>
            <Text style={styles.howText}>
              <Text style={styles.howStrong}>{s.title}</Text>
              {s.text}
            </Text>
          </View>
        ))}
      </View>

      <PushStatusBanner />
    </HomeLayout>
  );
}

/** The navy "Need a worker?" card with pulse rings and the main button. */
function HeroCard({ eyebrow, title, text, button, loading, onPress }: {
  eyebrow: string; title: string; text: string; button: string; loading?: boolean; onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.hero}>
      <Svg width={220} height={220} style={styles.heroRings} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Circle cx={110} cy={110} r={104} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={1.5} strokeDasharray="3 7" />
        <Circle cx={110} cy={110} r={68} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={1.5} strokeDasharray="3 7" />
        <Circle cx={110} cy={110} r={34} fill="rgba(255,138,61,0.14)" stroke="rgba(255,255,255,0.2)" strokeWidth={1.5} />
        <Circle cx={110} cy={110} r={9} fill={colors.accent} stroke="#102A43" strokeWidth={3} />
        <Circle cx={140} cy={88} r={5} fill="#FFFFFF" />
        <Circle cx={70} cy={140} r={5} fill="#FFFFFF" />
      </Svg>
      <Text style={styles.heroEyebrow}>{eyebrow}</Text>
      <Text style={styles.heroTitle} accessibilityRole="header">{title}</Text>
      <Text style={styles.heroText}>{text}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        disabled={loading}
        style={({ pressed }) => [styles.heroButton, pressed && styles.pressed, loading && styles.dim]}
      >
        <Text style={styles.heroButtonText}>{button}</Text>
        <Icon name="arrowRight" size={20} color={colors.onAccent} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

function NameCard() {
  const styles = useStyles();
  const queryClient = useQueryClient();
  const { control, handleSubmit, formState } = useForm<NameForm>({ resolver: zodResolver(nameFormSchema), defaultValues: { fullName: "" } });
  const save = useMutation<CustomerProfile, ApiError, string>({
    mutationFn: updateCustomerName,
    onSuccess: (p) => queryClient.setQueryData(["customer", "profile"], p)
  });

  return (
    <View style={styles.nameCard}>
      <Text style={styles.nameTitle}>{tr("What should the worker call you?")}</Text>
      <Controller
        control={control}
        name="fullName"
        render={({ field }) => (
          <TextField label={tr("Your name")} autoCapitalize="words" value={field.value} onChangeText={field.onChange}
            onBlur={field.onBlur} error={formState.errors.fullName?.message ?? save.error?.message} />
        )}
      />
      <Button title={tr("Save name")} loading={save.isPending} onPress={handleSubmit((v) => save.mutate(v.fullName.trim()))} />
    </View>
  );
}

const useStyles = makeStyles((c, dark) => ({
  scheduleBtn: { marginTop: 10 },
  hero: {
    overflow: "hidden",
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 20,
    gap: 10,
    backgroundColor: dark ? c.surfaceAlt : "#102A43",
    borderWidth: 1,
    borderColor: dark ? c.border : "#102A43"
  },
  heroRings: { position: "absolute", right: -70, top: -60 },
  heroEyebrow: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6, textTransform: "uppercase", color: "#FFB27D" },
  heroTitle: { fontFamily: fonts.extrabold, fontSize: 25, lineHeight: 29, letterSpacing: -0.6, color: "#FFFFFF" },
  heroText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: "rgba(255,255,255,0.82)", maxWidth: 270 },
  heroButton: {
    marginTop: 6,
    height: 54,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: c.accent
  },
  heroButtonText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.onAccent },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  dim: { opacity: 0.6 },
  section: { gap: 8 },
  sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionTitle: { fontFamily: fonts.extrabold, fontSize: 17, color: c.text },
  pendingText: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18, color: c.muted, marginBottom: 4 },
  seeAll: { minHeight: 44, paddingHorizontal: 0 },
  tiles: { flexDirection: "row", gap: 10 },
  tile: {
    flex: 1,
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderRadius: 18,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  tileText: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, textAlign: "center", color: c.text },
  how: { gap: 12, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  howTitle: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  howRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  howNum: {
    width: 30,
    height: 30,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.background,
    borderWidth: 1.5,
    borderColor: c.border
  },
  howNumText: { fontFamily: fonts.extrabold, fontSize: 13, color: c.text },
  howText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: c.muted },
  howStrong: { fontFamily: fonts.bold, color: c.text },
  nameCard: { gap: 4, padding: 16, borderRadius: 22, backgroundColor: c.surface, borderWidth: 2, borderColor: c.accent },
  nameTitle: { fontFamily: fonts.extrabold, fontSize: 16, color: c.text, marginBottom: 8 }
}));
