import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { Pressable, Text, View } from "react-native";

import { listReports } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminReportInfo } from "../../api/types";
import { Icon } from "../../components/brand";
import { HomeLayout } from "../../components/HomeLayout";
import { Banner, Loading } from "../../components/ui";
import { tr } from "../../i18n";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { AdminTabBar } from "./adminKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminReports">;

const EMOJI: Record<string, string> = {
  bookings: "📋", noworker: "😔", workers: "🧰", customers: "👥", subscriptions: "₹", jobpayments: "🤝", ratings: "★", tracking: "🛰", strikes: "⚠", onlinetime: "⏱"
};

/** Reports tab: pick a report, set the criteria on the next screen, download Excel or PDF. */
export function AdminReportsScreen({ navigation }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const reports = useQuery<AdminReportInfo[], ApiError>({ queryKey: ["admin", "reports"], queryFn: listReports, staleTime: 10 * 60_000 });

  return (
    <HomeLayout
      title={tr("Reports")}
      subtitle={tr("Pick a report, set the criteria, download as Excel or PDF.")}
      avatarIcon={<Icon name="chart" size={22} color={colors.onInverse} />}
      refreshing={reports.isRefetching}
      onRefresh={() => void reports.refetch()}
      tabs={<AdminTabBar active="AdminReports" />}
    >
      {reports.error ? <Banner tone="error" text={reports.error.message} /> : null}
      {reports.isPending ? <Loading text={tr("Loading…")} /> : null}
      <View style={styles.grid}>
        {(reports.data ?? []).map((r) => (
          <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={`${tr(r.title)}. ${tr(r.description)}`}
            onPress={() => navigation.navigate("AdminReport", { report: r.key })}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <Text style={styles.emoji}>{EMOJI[r.key] ?? "📄"}</Text>
            <Text style={styles.title}>{tr(r.title)}</Text>
            <Text style={styles.desc}>{tr(r.description)}</Text>
          </Pressable>
        ))}
      </View>
    </HomeLayout>
  );
}

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
  card: { flexBasis: "47%", flexGrow: 1, gap: 3, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface },
  pressed: { opacity: 0.75 },
  emoji: { fontSize: 20, color: c.text },
  title: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  desc: { fontFamily: fonts.regular, fontSize: 11.5, color: c.muted }
}));
