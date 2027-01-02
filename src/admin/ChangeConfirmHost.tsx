import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { useAuthStore } from "../store/authStore";
import { fonts, makeStyles, useTheme } from "../theme";
import { MIN_REASON, useChangeConfirm } from "./changeGuard";
import { tr } from "../i18n";

const SAMPLES = [
  "Launch offer for new users", "Testing a new setting", "Customer feedback asked for it", "Worker feedback asked for it",
  "Many “No worker” searches in this area", "Asked by the team after review"
];

const mask = (m: string | undefined) => (!m ? "" : m.length >= 10 ? `+91 ${m.slice(0, 2)}••• ••${m.slice(-3)}` : m);

/**
 * The "Change this setting?" box (mounted once at the app root). Shows old → new, asks why (at least 10 letters)
 * and "I am sure". Nothing is sent until both are done.
 */
export function ChangeConfirmHost() {
  const styles = useStyles();
  const { colors } = useTheme();
  const pending = useChangeConfirm((s) => s.pending);
  const answer = useChangeConfirm((s) => s.answer);
  const mobile = useAuthStore((s) => s.session?.mobileNumber);
  const [reason, setReason] = useState("");
  const [sure, setSure] = useState(false);

  useEffect(() => {
    // A new question: start from its prefill (sync with the store's pending request, not derived state).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReason(pending?.info.reason ?? "");
    setSure(false);
  }, [pending]);

  if (!pending) return null;
  const { info } = pending;
  const okReason = reason.trim().length >= MIN_REASON;
  const ready = okReason && sure;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => answer(null)} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.backdrop}>
        <View style={styles.box} accessibilityViewIsModal accessibilityRole="alert">
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <Text style={styles.title} accessibilityRole="header">{tr("Change this setting?")}</Text>
            <Text style={styles.sub}>{info.setting} · {info.screen}</Text>

            {info.from || info.to ? (
              <View style={styles.compare}>
                <View style={styles.side}>
                  <Text style={styles.sideLabel}>NOW</Text>
                  <Text style={[styles.sideValue, styles.old]} numberOfLines={3}>{info.from ?? "—"}</Text>
                </View>
                <Text style={styles.arrow} accessibilityLabel={tr("changes to")}>→</Text>
                <View style={styles.side}>
                  <Text style={styles.sideLabel}>NEW</Text>
                  <Text style={styles.sideValue} numberOfLines={3}>{info.to ?? "—"}</Text>
                </View>
              </View>
            ) : null}

            {info.impact ? <Text style={[styles.impact, info.destructive && styles.impactBad]}>{info.impact}</Text> : null}

            <Text style={styles.label}>{tr("Why are you changing it?")}{" "}<Text style={{ color: colors.danger }}>*</Text></Text>
            {/* Tap a reason (no typing needed); write your own only if none fits. */}
            <View style={styles.samples}>
              {SAMPLES.map((x) => {
                const sel = reason === tr(x);
                return (
                  <Pressable key={x} accessibilityRole="radio" accessibilityState={{ selected: sel }} onPress={() => setReason(tr(x))}
                    style={({ pressed }) => [styles.sample, sel && styles.sampleOn, pressed && styles.pressed]}>
                    <Text style={[styles.sampleText, sel && styles.sampleTextOn]}>{sel ? "✓ " : ""}{tr(x)}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextInput
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={300}
              placeholder={tr("Or write your own reason…")}
              placeholderTextColor={colors.muted}
              accessibilityLabel={tr("Reason for the change")}
              style={[styles.input, reason ? (okReason ? styles.inputOk : styles.inputBad) : null]}
            />
            <View style={styles.row}>
              <Text style={styles.hint}>{okReason ? "OK" : `Needed – at least ${MIN_REASON} letters`}</Text>
              <Text style={styles.hint}>{reason.length} / 300</Text>
            </View>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: sure }} onPress={() => setSure((v) => !v)} style={styles.check}>
              <View style={[styles.tick, sure && styles.tickOn]}><Text style={styles.tickMark}>{sure ? "✓" : ""}</Text></View>
              <Text style={styles.checkText}>{tr("I am sure. This changes the app for everyone.")}</Text>
            </Pressable>
            <Text style={styles.hint}>{tr("Saved in the Change log with your name")}{mobile ? ` (${mask(mobile)})` : ""}{tr(", this phone and the time.")}</Text>

            <View style={styles.buttons}>
              <Pressable accessibilityRole="button" onPress={() => answer(null)} style={({ pressed }) => [styles.btn, styles.cancel, pressed && styles.pressed]}>
                <Text style={styles.cancelText}>{tr("Cancel")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ disabled: !ready }} disabled={!ready}
                onPress={() => answer(reason.trim())}
                style={({ pressed }) => [styles.btn, styles.save, !ready && styles.saveOff, pressed && ready && styles.pressed]}>
                <Text style={[styles.saveText, !ready && styles.saveTextOff]}>{tr("Yes, change")}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  backdrop: { flex: 1, justifyContent: "center", padding: 16, backgroundColor: "rgba(16,42,67,0.5)" },
  box: { maxHeight: "92%", borderRadius: 26, backgroundColor: c.surface, overflow: "hidden" },
  body: { padding: 20, gap: 12 },
  title: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  sub: { fontFamily: fonts.medium, fontSize: 13.5, color: c.muted },
  compare: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, backgroundColor: c.surfaceAlt },
  side: { flex: 1, alignItems: "center", gap: 2 },
  sideLabel: { fontFamily: fonts.extrabold, fontSize: 11, color: c.muted },
  sideValue: { fontFamily: fonts.extrabold, fontSize: 18, color: c.text, textAlign: "center" },
  old: { color: c.muted, textDecorationLine: "line-through" },
  arrow: { fontFamily: fonts.extrabold, fontSize: 20, color: c.text },
  impact: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 19, padding: 12, borderRadius: 12, backgroundColor: c.warningBg, color: c.warning },
  impactBad: { backgroundColor: c.errorBg, color: c.danger },
  label: { fontFamily: fonts.extrabold, fontSize: 14, color: c.text },
  input: { minHeight: 70, padding: 12, borderRadius: 14, borderWidth: 2, borderColor: c.border, fontFamily: fonts.regular, fontSize: 15, color: c.text, textAlignVertical: "top" },
  inputOk: { borderColor: c.success },
  inputBad: { borderColor: c.danger },
  row: { flexDirection: "row", justifyContent: "space-between" },
  hint: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  samples: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  sample: { minHeight: 36, paddingHorizontal: 10, justifyContent: "center", borderRadius: 10, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  sampleText: { fontFamily: fonts.bold, fontSize: 12.5, color: c.text },
  sampleOn: { backgroundColor: c.inverse, borderColor: c.inverse },
  sampleTextOn: { color: c.onInverse },
  check: { flexDirection: "row", alignItems: "flex-start", gap: 10, minHeight: 44, paddingTop: 4 },
  tick: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: c.muted, alignItems: "center", justifyContent: "center" },
  tickOn: { backgroundColor: c.success, borderColor: c.success },
  tickMark: { color: "#FFFFFF", fontFamily: fonts.extrabold, fontSize: 15 },
  checkText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: c.text },
  buttons: { flexDirection: "row", gap: 10, marginTop: 4 },
  btn: { height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cancel: { flex: 1, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  cancelText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.text },
  save: { flex: 1.3, backgroundColor: c.accent },
  saveOff: { backgroundColor: c.surfaceAlt },
  saveText: { fontFamily: fonts.extrabold, fontSize: 15, color: c.onAccent },
  saveTextOff: { color: c.muted },
  pressed: { opacity: 0.75 }
}));
