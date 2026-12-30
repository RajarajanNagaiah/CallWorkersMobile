import { useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { saveLanguageOnServer } from "../api/profile";
import { useT } from "../i18n";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { ACCENTS, FONT_STYLES, fonts, makeStyles, useTheme, type AccentName, type FontStyleName, type TextSize } from "../theme";
import { Icon } from "./brand";

/**
 * ⚙ at the top of every screen: language (த / EN), Day / Night, 5 colours, text size and font.
 * Changes at once and is saved on the phone – no confirmation. New choices join here later as rows.
 */
export function SettingsMenuButton() {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const s = useSettingsStore();
  const signedIn = useAuthStore((a) => !!a.session);

  const setLang = (l: "en" | "ta") => {
    s.setLanguage(l);
    if (signedIn) void saveLanguageOnServer(l).catch(() => undefined);   // for notifications; the phone keeps it anyway
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Look & language")} accessibilityState={{ expanded: open }} hitSlop={6}
        onPress={() => setOpen(true)} style={({ pressed }) => [styles.gear, open && styles.gearOn, pressed && styles.pressed]}>
        <Icon name="gear" size={20} color={open ? colors.onInverse : colors.text} />
        <Text style={[styles.badge, open && styles.badgeOn]}>{s.language === "ta" ? "த" : "EN"}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <Pressable style={styles.scrim} accessibilityLabel={t("Close")} onPress={() => setOpen(false)} />
        <View style={[styles.menu, { top: insets.top + 58 }]} accessibilityViewIsModal>
          <ScrollView contentContainerStyle={styles.menuBody}>
            <Text style={styles.head}>{t("Look & language")}</Text>

            <Row label={t("Language")}>
              <Seg items={[{ key: "ta", label: "த" }, { key: "en", label: "EN" }]} value={s.language} onChange={(k) => setLang(k as "en" | "ta")} />
            </Row>
            <Row label={t("Day / Night")}>
              <Seg items={[{ key: "light", icon: "sun" }, { key: "dark", icon: "moon" }]} value={s.themeName} onChange={(k) => s.setThemeName(k as "light" | "dark")} />
            </Row>

            <View style={styles.block}>
              <View style={styles.blockHead}>
                <Text style={styles.rowLabel}>{t("Colour")}</Text>
                <Text style={styles.small}>{s.language === "ta" ? ACCENTS[s.accent].labelTa : ACCENTS[s.accent].label}</Text>
              </View>
              <View style={styles.swatches} accessibilityRole="radiogroup">
                {(Object.keys(ACCENTS) as AccentName[]).map((a) => {
                  const on = s.accent === a;
                  return (
                    <Pressable key={a} accessibilityRole="radio" accessibilityState={{ checked: on }}
                      accessibilityLabel={s.language === "ta" ? ACCENTS[a].labelTa : ACCENTS[a].label}
                      onPress={() => s.setAccent(a)} style={[styles.swatch, on && { borderColor: colors.text }]}>
                      <View style={styles.swatchInner}>
                        <View style={[styles.half, { backgroundColor: ACCENTS[a].swatch[0] }]} />
                        <View style={[styles.half, { backgroundColor: ACCENTS[a].swatch[1] }]} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Row label={t("Text size")}>
              <Seg items={[{ key: "s", label: "அ", size: 12 }, { key: "m", label: "அ", size: 15 }, { key: "l", label: "அ", size: 19 }]}
                value={s.textSize} onChange={(k) => s.setTextSize(k as TextSize)} />
            </Row>

            <View style={styles.block}>
              <Text style={styles.rowLabel}>{t("Font")}</Text>
              <View style={styles.fonts}>
                {(Object.keys(FONT_STYLES) as FontStyleName[]).map((f) => {
                  const on = s.fontStyle === f;
                  return (
                    <Pressable key={f} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={FONT_STYLES[f].label}
                      onPress={() => s.setFontStyle(f)} style={[styles.fontCard, on && { borderColor: colors.accent }]}>
                      <Text style={[styles.fontSample, { fontFamily: FONT_STYLES[f].map.bold }]}>அஆ Aa</Text>
                      <Text style={styles.fontName} numberOfLines={1}>{FONT_STYLES[f].label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Text style={styles.small}>{t("Changes at once · saved on this phone · no confirmation")}</Text>
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, styles.flex]}>{label}</Text>
      {children}
    </View>
  );
}

function Seg({ items, value, onChange }: { items: { key: string; label?: string; icon?: "sun" | "moon"; size?: number }[]; value: string; onChange: (k: string) => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <View style={styles.seg} accessibilityRole="radiogroup">
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={it.label ?? it.key}
            onPress={() => onChange(it.key)} style={[styles.segBtn, on && styles.segOn]}>
            {it.icon ? <Icon name={it.icon} size={18} color={on ? colors.link : colors.muted} /> : (
              <Text style={[styles.segText, { color: on ? colors.link : colors.muted }, it.size ? { fontSize: it.size } : null]}>{it.label}</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  gear: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  gearOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  pressed: { opacity: 0.75 },
  badge: { position: "absolute", right: -4, bottom: -4, minWidth: 20, paddingHorizontal: 4, height: 18, borderRadius: 9, overflow: "hidden", textAlign: "center",
    fontFamily: fonts.extrabold, fontSize: 10, lineHeight: 18, color: c.onAccent, backgroundColor: c.accent },
  badgeOn: { color: c.onAccent },
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(16,42,67,0.4)" },
  menu: { position: "absolute", right: 12, width: 300, maxHeight: "80%", borderRadius: 22, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border,
    shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 16, elevation: 10 },
  menuBody: { padding: 10, gap: 6 },
  head: { paddingHorizontal: 8, paddingVertical: 4, fontFamily: fonts.extrabold, fontSize: 12, color: c.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, paddingLeft: 10, paddingRight: 6, borderRadius: 14, backgroundColor: c.surfaceAlt },
  rowLabel: { fontFamily: fonts.extrabold, fontSize: 14.5, color: c.text },
  flex: { flex: 1 },
  seg: { flexDirection: "row", padding: 3, gap: 2, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  segBtn: { width: 40, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: c.surfaceAlt, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 2, elevation: 1 },
  segText: { fontFamily: fonts.extrabold, fontSize: 14 },
  block: { gap: 8, padding: 10, borderRadius: 14, backgroundColor: c.surfaceAlt },
  blockHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  small: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 16, color: c.muted, paddingHorizontal: 4 },
  swatches: { flexDirection: "row", justifyContent: "space-between" },
  swatch: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 2, borderColor: c.border },
  swatchInner: { width: 30, height: 30, borderRadius: 15, overflow: "hidden", flexDirection: "row", transform: [{ rotate: "45deg" }] },
  half: { flex: 1 },
  fonts: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  fontCard: { width: "48%", minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 2, borderColor: c.border },
  fontSample: { fontSize: 17, color: c.text },
  fontName: { fontFamily: fonts.medium, fontSize: 10.5, color: c.muted }
}));
