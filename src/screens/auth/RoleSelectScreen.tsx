import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useEffect } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";

import { Icon, PulseRings, type IconName } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { isProductionBuild } from "../../config/env";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { AuthLayout } from "./AuthLayout";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AuthStackParamList, "RoleSelect">;

const HERO_HEIGHT = 252;

export function RoleSelectScreen({ navigation }: Props) {
  const styles = useStyles();
  const signOutReason = useAuthStore((s) => s.signOutReason);
  const clearSignOutReason = useAuthStore((s) => s.clearSignOutReason);
  const { width } = useWindowDimensions();
  const heroWidth = Math.min(width, 520) - 40;
  const s = Math.min(heroWidth / 350, HERO_HEIGHT / 252);
  const cx = heroWidth / 2;
  const cy = HERO_HEIGHT * 0.53;

  // Show the reason once, then forget it.
  useEffect(() => () => clearSignOutReason(), [clearSignOutReason]);

  return (
    <AuthLayout
      footer={
        <View style={styles.footerLinks}>
          <Button title={tr("Admin login")} variant="link" onPress={() => navigation.navigate("Mobile", { role: "ADMIN" })} />
          {!isProductionBuild ? (
            <Button title={tr("Server settings (development)")} variant="link" onPress={() => navigation.navigate("ServerSettings")} />
          ) : null}
        </View>
      }
    >
      {signOutReason ? <Banner text={signOutReason} tone="warning" /> : null}

      <View style={[styles.hero, { height: HERO_HEIGHT }]} accessible accessibilityLabel={tr("Nearest workers get your request first: 3, then 5, then 10 kilometres")}>
        <PulseRings width={heroWidth} height={HERO_HEIGHT} />
        <Text style={[styles.tier, styles.tierNear, { left: cx + 19 * s, top: cy - 60 * s }]}>{tr("3 km")}</Text>
        <Text style={[styles.tier, { left: cx + 71 * s, top: cy - 108 * s }]}>{tr("5 km")}</Text>
        <Text style={[styles.tier, { left: 16, top: 16 }]}>{tr("10 km")}</Text>
        <View style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <HeroIcon />
          </View>
          <View style={styles.flex}>
            <Text style={styles.heroTitle}>{tr("Nearest workers first")}</Text>
            <Text style={styles.heroText}>{tr("3 km, then 5 km, then 10 km")}</Text>
          </View>
        </View>
      </View>

      <View style={styles.headline}>
        <Text style={styles.h1} accessibilityRole="header">{tr("One tap.")}{"\n"}{tr("Right worker.")}</Text>
        <Text style={styles.lead}>{tr("Electricians, plumbers and more – matched from the nearest available people.")}</Text>
      </View>

      <View style={styles.cards}>
        <RoleCard
          primary
          icon="home"
          title={tr("I need a service")}
          text={tr("Free for customers")}
          onPress={() => navigation.navigate("Mobile", { role: "CUSTOMER" })}
        />
        <RoleCard
          icon="wrench"
          title={tr("I'm a worker")}
          text={tr("Get jobs near you · ₹500/month")}
          onPress={() => navigation.navigate("Mobile", { role: "WORKER" })}
        />
      </View>
    </AuthLayout>
  );
}

function HeroIcon() {
  const { colors } = useTheme();
  return <Icon name="bolt" size={18} color={colors.chipInk} />;
}

function RoleCard({
  title,
  text,
  icon,
  primary,
  onPress
}: {
  title: string;
  text: string;
  icon: IconName;
  primary?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const ink = primary ? colors.onInverse : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${text}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, primary && styles.cardPrimary, pressed && styles.pressed]}
    >
      <View style={[styles.cardIcon, primary && styles.cardIconPrimary]}>
        <Icon name={icon} size={24} color={primary ? colors.onAccent : colors.chipInk} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.cardTitle, { color: ink }]}>{title}</Text>
        <Text style={[styles.cardText, { color: primary ? ink : colors.muted }, primary && styles.cardTextPrimary]}>{text}</Text>
      </View>
      <Icon name="arrowRight" size={20} color={ink} strokeWidth={2.2} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  flex: { flex: 1, minWidth: 0 },
  hero: {
    borderRadius: 28,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border,
    overflow: "hidden"
  },
  tier: {
    position: "absolute",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
    fontFamily: fonts.bold,
    fontSize: 11,
    color: c.muted,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  tierNear: { color: c.chipInk, backgroundColor: c.chipBg, borderColor: c.chipBg },
  heroCard: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  heroIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: c.chipBg, alignItems: "center", justifyContent: "center" },
  heroTitle: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  heroText: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, marginTop: 1 },
  headline: { gap: 8 },
  h1: { fontFamily: fonts.extrabold, fontSize: 34, lineHeight: 37, letterSpacing: -1, color: c.text },
  lead: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: c.muted },
  cards: { gap: 12 },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 76,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 22,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  cardPrimary: { backgroundColor: c.inverse, borderColor: c.inverse },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  cardIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: c.chipBg, alignItems: "center", justifyContent: "center" },
  cardIconPrimary: { backgroundColor: c.accent },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17 },
  cardText: { fontFamily: fonts.medium, fontSize: 13, marginTop: 2 },
  cardTextPrimary: { opacity: 0.85 },
  footerLinks: { alignItems: "center" }
}));
