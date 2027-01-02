import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { Icon } from "../components/brand";
import { Button } from "../components/ui";
import { Sheet } from "../screens/admin/adminKit";
import { fonts, makeStyles, useTheme } from "../theme";
import { tr } from "../i18n";

export interface TipText {
  title: string;
  what: string;
  when?: string;
  effect?: string;
  example?: string;
  facts?: { k: string; v: string }[];
}

/** ⓘ next to a setting: what it does, when to change it, what people see, an example and its limits. */
export function InfoTip({ tip, onChange }: { tip: TipText; onChange?: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("What is {name}?", { name: tr(tip.title) })} hitSlop={8} onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.btn, pressed && styles.pressed]}>
        <Icon name="info" size={16} color={colors.link} />
      </Pressable>
      <Sheet visible={open} title={tr(tip.title)} onClose={() => setOpen(false)}>
        <Part head={tr("WHAT IT DOES")} text={tr(tip.what)} />
        {tip.when ? <Part head={tr("WHEN TO CHANGE")} text={tr(tip.when)} /> : null}
        {tip.effect ? <Part head={tr("WHAT PEOPLE SEE")} text={tr(tip.effect)} /> : null}
        {tip.example ? <Part head={tr("EXAMPLE")} text={tr(tip.example)} /> : null}
        {tip.facts?.length ? (
          <View style={styles.facts}>
            {tip.facts.map((f) => (
              <View key={f.k} style={styles.fact}>
                <Text style={styles.factValue} numberOfLines={2}>{tr(f.v)}</Text>
                <Text style={styles.factKey}>{tr(f.k)}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={styles.buttons}>
          <Button title={tr("Close")} variant="secondary" onPress={() => setOpen(false)} style={styles.flex} />
          {onChange ? <Button title={tr("Change this")} onPress={() => { setOpen(false); onChange(); }} style={styles.flex} /> : null}
        </View>
      </Sheet>
    </>
  );
}

function Part({ head, text }: { head: string; text: string }) {
  const styles = useStyles();
  return (
    <View style={styles.part}>
      <Text style={styles.head}>{head}</Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  btn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.6 },
  part: { gap: 3 },
  head: { fontFamily: fonts.extrabold, fontSize: 11.5, letterSpacing: 0.4, color: c.muted },
  text: { fontFamily: fonts.regular, fontSize: 14.5, lineHeight: 21, color: c.text },
  facts: { flexDirection: "row", gap: 8 },
  fact: { flex: 1, padding: 8, borderRadius: 12, alignItems: "center", backgroundColor: c.surfaceAlt },
  factValue: { fontFamily: fonts.extrabold, fontSize: 14.5, color: c.text, textAlign: "center" },
  factKey: { fontFamily: fonts.medium, fontSize: 11, color: c.muted },
  buttons: { flexDirection: "row", gap: 10 },
  flex: { flex: 1 }
}));
