import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQueryClient } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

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

type Props = NativeStackScreenProps<AdminStackParamList, "AdminMore">;

/** Records and settings. Dispatch settings, categories and admin users are already in the API; their screens come next. */
export function AdminMoreScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const session = useAuthStore((s) => s.session);
  const signOut = useAuthStore((s) => s.signOut);

  const logout = () => {
    void unregisterForPush();
    queryClient.clear();
    signOut();
  };

  return (
    <HomeLayout
      title="More"
      subtitle={session?.mobileNumber ? `Admin · +91 ${session.mobileNumber}` : "Records and settings"}
      avatarIcon={<Icon name="shield" size={22} color={colors.onInverse} />}
      tabs={<AdminTabBar active="AdminMore" />}
      footer={
        <>
          {!isProductionBuild ? (
            <Button title="Server settings (development)" variant="link" onPress={() => navigation.navigate("ServerSettings")} />
          ) : null}
          <LogoutButton onPress={logout} />
        </>
      }
    >
      <View style={styles.box}>
        <Text style={styles.group}>RECORDS</Text>
        <MenuRow icon="alert" title="SOS alerts" sub="Customer and worker emergencies" onPress={() => navigation.navigate("AdminSafety")} />
        <MenuRow icon="list" title="All bookings" sub="Status, dispatch rings, who was invited" onPress={() => navigation.navigate("AdminBookings")} />
        <MenuRow icon="star" title="Ratings & reviews" sub="Low ratings first with the filter" onPress={() => navigation.navigate("AdminRatings")} />
        <MenuRow icon="log" title="Activity log" sub="Every admin, worker, customer and system action" onPress={() => navigation.navigate("AdminActivity")} />
      </View>

      <View style={styles.box}>
        <Text style={styles.group}>SETTINGS</Text>
        <MenuRow icon="clock" title="Dispatch settings" sub="Tier time and rings" soon />
        <MenuRow icon="dashboard" title="Service categories" sub="Add, rename, turn off" soon />
        <MenuRow icon="shieldCheck" title="Admin users" sub="Add or deactivate admins" soon />
      </View>

      <PushStatusBanner />
    </HomeLayout>
  );
}

function MenuRow({ icon, title, sub, onPress, soon }: { icon: IconName; title: string; sub: string; onPress?: () => void; soon?: boolean }) {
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
      {soon ? <Chip text="Next update" tone="muted" /> : <Icon name="chevronRight" size={18} color={colors.muted} />}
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
