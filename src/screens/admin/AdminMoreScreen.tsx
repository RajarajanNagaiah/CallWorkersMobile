import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { getErrorSummary } from "../../api/admin";
import { adminStrikeAlerts } from "../../api/priceLock";
import { adminPaymentCounts } from "../../api/jobPayments";
import { adminScheduleCounts } from "../../api/adminSchedules";
import { Icon, type IconName } from "../../components/brand";
import { HomeLayout, LogoutButton } from "../../components/HomeLayout";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Button } from "../../components/ui";
import { isProductionBuild } from "../../config/env";
import type { AdminStackParamList } from "../../navigation/types";
import { unregisterForPush } from "../../notifications/push";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { Chip } from "./adminUi";
import { AdminTabBar } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminMore">;

/** Records and settings. */
export function AdminMoreScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const session = useAuthStore((s) => s.session);
  const signOut = useAuthStore((s) => s.signOut);
  const errors = useQuery({ queryKey: ["admin", "errors", "summary"], queryFn: getErrorSummary, staleTime: 60_000 });
  const openErrors = errors.data?.newErrors ?? 0;
  const strikeAlerts = useQuery({ queryKey: ["admin", "strikes", "alerts"], queryFn: adminStrikeAlerts, staleTime: 60_000 });
  const warned = strikeAlerts.data?.length ?? 0;
  const payCounts = useQuery({ queryKey: ["admin", "job-payments", "counts"], queryFn: adminPaymentCounts, staleTime: 60_000 });
  const disputed = payCounts.data?.disputed ?? 0;
  const scheduleCounts = useQuery({ queryKey: ["admin", "schedules", "counts"], queryFn: adminScheduleCounts, staleTime: 60_000 });
  const scheduleIssues = scheduleCounts.data?.openIssues ?? 0;

  const logout = () => {
    void unregisterForPush();
    queryClient.clear();
    signOut();
  };

  return (
    <HomeLayout
      title={tr("More")}
      subtitle={session?.mobileNumber ? `Admin · +91 ${session.mobileNumber}` : tr("Records and settings")}
      avatarIcon={<Icon name="shield" size={22} color={colors.onInverse} />}
      tabs={<AdminTabBar active="AdminMore" />}
      footer={
        <>
          {!isProductionBuild ? (
            <Button title={tr("Server settings (development)")} variant="link" onPress={() => navigation.navigate("ServerSettings")} />
          ) : null}
          <LogoutButton onPress={logout} />
        </>
      }
    >
      <View style={styles.box}>
        <Text style={styles.group}>{tr("RECORDS")}</Text>
        <MenuRow icon="chart" title={tr("Day summary")} sub={tr("Yesterday's numbers and where workers were short")} onPress={() => navigation.navigate("AdminDaily")} />
        <MenuRow icon="calendar" title={tr("Scheduled jobs")} sub={tr("Booked for later: prices, visits, late / missed, worker cancels")}
          badge={scheduleIssues > 0 ? tr("{n} to handle", { n: scheduleIssues }) : undefined}
          onPress={() => navigation.navigate("AdminSchedules")} />
        <MenuRow icon="alert" title={tr("SOS alerts")} sub={tr("Customer and worker emergencies")} onPress={() => navigation.navigate("AdminSafety")} />
        <MenuRow icon="list" title={tr("All bookings")} sub={tr("Status, dispatch rings, who was invited")} onPress={() => navigation.navigate("AdminBookings")} />
        <MenuRow icon="rupee" title={tr("Job payments")} sub={tr("Paid directly to workers – both answers, disputes")}
          badge={disputed > 0 ? `${disputed} disputed` : undefined}
          onPress={() => navigation.navigate("AdminPayments")} />
        <MenuRow icon="hourglass" title={tr("Strikes & reports")} sub={tr("Late starts, “Job is different” reports")}
          badge={warned > 0 ? `${warned} warning${warned === 1 ? "" : "s"}` : undefined}
          onPress={() => navigation.navigate("AdminStrikes")} />
        <MenuRow icon="star" title={tr("Ratings & reviews")} sub={tr("Low ratings first with the filter")} onPress={() => navigation.navigate("AdminRatings")} />
        <MenuRow icon="log" title={tr("Tracking details")} sub={tr("Every action by booking, worker or mobile – with filters and a problems report")} onPress={() => navigation.navigate("AdminActivity")} />
        <MenuRow icon="bolt" title={tr("Error log")} sub={tr("API, background and app errors – where and why")}
          badge={openErrors > 0 ? `${openErrors > 99 ? "99+" : openErrors} open` : undefined}
          onPress={() => navigation.navigate("AdminErrors")} />
        <MenuRow icon="clock" title={tr("API speed")} sub={tr("How fast each API answers – find what is slow")}
          onPress={() => navigation.navigate("AdminPerformance")} />
      </View>

      <View style={styles.box}>
        <Text style={styles.group}>{tr("SETTINGS")}</Text>
        <MenuRow icon="calendar" title={tr("Scheduled jobs – settings")} sub={tr("Master switch, quote times, repeat types, late and cancel rules")} onPress={() => navigation.navigate("AdminScheduleSettings")} />
        <MenuRow icon="pin" title={tr("Live map")} sub={tr("Workers online, live bookings, searches and “No worker” by area")} onPress={() => navigation.navigate("AdminLiveMap")} />
        <MenuRow icon="pin" title={tr("Launch areas")} sub={tr("Poonamallee areas – Live / Recruiting / Paused, map")} onPress={() => navigation.navigate("AdminAreas")} />
        <MenuRow icon="clock" title={tr("Dispatch settings")} sub={tr("Tier time, rings, location rules")} onPress={() => navigation.navigate("AdminDispatchSettings")} />
        <MenuRow icon="wrench" title={tr("Job details & pricing")} sub={tr("Photos, voice, price modes, travel, price lock")} onPress={() => navigation.navigate("AdminJobPricing")} />
        <MenuRow icon="dashboard" title={tr("Service categories")} sub={tr("Add, rename, turn off / on")} onPress={() => navigation.navigate("AdminCategories")} />
        <MenuRow icon="rupee" title={tr("Fees")} sub={tr("Monthly fee and service pricing")} onPress={() => navigation.navigate("AdminFees")} />
        <MenuRow icon="shieldCheck" title={tr("Admin users")} sub={tr("Add, turn on / off, Main admin")} onPress={() => navigation.navigate("AdminAdmins")} />
        <MenuRow icon="log" title={tr("Settings change log")} sub={tr("Who changed what, old → new, why, from which phone")} onPress={() => navigation.navigate("AdminChangeLog")} />
      </View>

      <PushStatusBanner />
    </HomeLayout>
  );
}

function MenuRow({ icon, title, sub, onPress, soon, badge }: { icon: IconName; title: string; sub: string; onPress?: () => void; soon?: boolean; badge?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!soon }}
      disabled={soon}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, soon && styles.dim]}
    >
      <View style={styles.icon}><Icon name={icon} size={20} color={colors.text} /></View>
      <View style={styles.main}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{sub}</Text>
      </View>
      {badge ? <Chip text={badge} tone="error" /> : null}
      {soon ? <Chip text={tr("Next update")} tone="muted" /> : <Icon name="chevronRight" size={18} color={colors.muted} />}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  box: { borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: "hidden" },
  group: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 0.4, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border },
  pressed: { backgroundColor: c.surfaceAlt },
  dim: { opacity: 0.6 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt },
  main: { flex: 1, minWidth: 0 },
  title: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: c.muted }
}));
