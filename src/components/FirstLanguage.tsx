import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useSettingsStore } from "../store/settingsStore";
import { fonts, makeStyles, useTheme } from "../theme";
import { BrandLogo } from "./brand";

/** First open only: "Choose your language". Changed later with ⚙ at the top or in Profile. */
export function FirstLanguage() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const setLanguage = useSettingsStore((s) => s.setLanguage);
  const [pick, setPick] = useState<"ta" | "en">("ta");
  const ta = pick === "ta";

  const option = (id: "ta" | "en", mark: string, name: string, sub: string) => {
    const on = pick === id;
    return (
      <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setPick(id)}
        style={[styles.option, on && { borderColor: colors.accent, backgroundColor: colors.chipBg }]}>
        <View style={styles.mark}><Text style={styles.markText}>{mark}</Text></View>
        <View style={styles.flex}>
          <Text style={styles.name}>{name}</Text>
          <Text style={styles.sub}>{sub}</Text>
        </View>
        <View style={[styles.radio, on && { borderColor: colors.accent }]}>{on ? <View style={styles.dot} /> : null}</View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.top}>
        <BrandLogo />
        <Text style={styles.title} accessibilityRole="header">உங்கள் மொழியைத் தேர்ந்தெடுங்கள்</Text>
        <Text style={styles.subtitle}>Choose your language</Text>
      </View>
      <View style={styles.options} accessibilityRole="radiogroup">
        {option("ta", "த", "தமிழ்", "எல்லா திரைகளும் தமிழில். தங்கிலீஷில் டைப் செய்யலாம்.")}
        {option("en", "A", "English", "All screens in English.")}
      </View>
      <View style={styles.flex} />
      <Pressable accessibilityRole="button" onPress={() => setLanguage(pick)} style={({ pressed }) => [styles.go, pressed && styles.pressed]}>
        <Text style={styles.goText}>{ta ? "தொடரவும்" : "Continue"}</Text>
      </Pressable>
      <Text style={styles.later}>{ta ? "பின்னர் மேலே உள்ள ⚙ அல்லது சுயவிவரத்தில் மாற்றலாம்." : "Change it any time with ⚙ at the top, or in Profile."}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  root: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, paddingHorizontal: 22, gap: 18, backgroundColor: c.background },
  top: { alignItems: "center", gap: 10 },
  title: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 32, color: c.text, textAlign: "center", marginTop: 10 },
  subtitle: { fontFamily: fonts.medium, fontSize: 15, color: c.muted },
  options: { gap: 12 },
  option: { flexDirection: "row", alignItems: "center", gap: 14, padding: 18, borderRadius: 20, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface },
  mark: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.chipBg },
  markText: { fontFamily: fonts.extrabold, fontSize: 22, color: c.chipInk },
  flex: { flex: 1 },
  name: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text },
  sub: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, color: c.muted },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: c.border, alignItems: "center", justifyContent: "center" },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent },
  go: { height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: c.accent },
  goText: { fontFamily: fonts.extrabold, fontSize: 16, color: c.onAccent },
  pressed: { opacity: 0.8 },
  later: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: c.muted, textAlign: "center" }
}));
