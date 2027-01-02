import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from "react-native";

import type { ApiError } from "../api/client";
import { getScheduleMessages, sendScheduleMessage, type ChatRole, type ScheduleMessage, type ScheduleMessages } from "../api/scheduleMessages";
import { Banner, Loading } from "../components/ui";
import { tr } from "../i18n";
import { fonts, makeStyles, useTheme } from "../theme";

const BLUE = "#2F80ED";
const QUICK = ["Okay 👍", "I’ll be on time", "In 5 minutes", "Thank you 🙏"];

const timeText = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dayText = (s: string) => new Date(`${s}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/**
 * 📅 Private chat: the customer and the chosen worker only (the server refuses anyone else). Text only; phone
 * numbers, UPI ids and addresses are hidden by the server, and the sender sees the hidden text too.
 * Refreshes every 10 seconds while open, and at once when a message push arrives.
 */
export function ScheduleChatScreen({ route }: { route: { params: { seriesId: number; role: ChatRole } } }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { seriesId, role } = route.params;
  const queryClient = useQueryClient();
  const key = ["chat", role, seriesId];
  const q = useQuery<ScheduleMessages, ApiError>({ queryKey: key, queryFn: () => getScheduleMessages(role, seriesId), refetchInterval: 10_000 });
  const [text, setText] = useState("");
  const scroll = useRef<ScrollViewInstance>(null);

  const send = useMutation<ScheduleMessage, ApiError, string>({
    mutationFn: (body) => sendScheduleMessage(role, seriesId, body),
    onSuccess: (m) => {
      setText("");
      queryClient.setQueryData<ScheduleMessages>(key, (old) =>
        old && !old.messages.some((x) => x.messageId === m.messageId) ? { ...old, messages: [...old.messages, m] } : old);
      void queryClient.invalidateQueries({ queryKey: ["inbox"] });
    }
  });

  const count = q.data?.messages.length ?? 0;
  useEffect(() => {
    if (count) setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
  }, [count]);

  if (q.isPending) return <Loading text={tr("Loading…")} />;
  if (q.error || !q.data) return <View style={styles.pad}><Banner tone="error" text={q.error?.message ?? tr("Not found.")} /></View>;
  const d = q.data;
  const max = d.maxLetters;
  const body = text.trim();
  const canSend = d.canSend && body.length > 0 && body.length <= max && !send.isPending;
  const post = (t: string) => { if (d.canSend && !send.isPending) send.mutate(t); };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
      <ScrollView ref={scroll} contentContainerStyle={styles.list}>
        <Text style={styles.lock}>🔒 {tr("Only you and {name}. Admin can see it for safety.", { name: d.otherName })}</Text>
        <Text style={styles.hide}>📵 {tr("Phone numbers, addresses and UPI ids are hidden")}</Text>
        {d.messages.length === 0 ? <Text style={styles.empty}>{tr("No messages yet. Say hello 👋")}</Text> : null}
        {d.messages.map((m) => (
          <View key={m.messageId} style={[styles.row, m.mine ? styles.right : styles.left]}>
            <View style={[styles.bubble, m.mine ? styles.mine : { backgroundColor: colors.surfaceAlt }]}>
              <Text style={[styles.msg, m.mine ? styles.mineText : null]}>{m.body}</Text>
              <Text style={[styles.meta, m.mine ? styles.mineMeta : null]}>
                {m.hidden ? "📵 " : ""}{timeText(m.sentAt)}{m.mine ? (m.read ? " ✓✓" : " ✓") : ""}
              </Text>
            </View>
          </View>
        ))}
        {d.readableUntil ? <Text style={styles.empty}>{tr("You can read this until {date}", { date: dayText(d.readableUntil) })}</Text> : null}
      </ScrollView>

      <View style={styles.foot}>
        {send.error ? <Banner tone="error" text={send.error.message} /> : null}
        {d.canSend ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick}>
              {QUICK.map((x) => (
                <Pressable key={x} accessibilityRole="button" onPress={() => post(tr(x))} style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
                  <Text style={styles.chipText}>{tr(x)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.inputRow}>
              <View style={[styles.inputBox, { backgroundColor: colors.surfaceAlt }]}>
                <TextInput value={text} onChangeText={setText} placeholder={tr("Write a message…")} placeholderTextColor={colors.muted}
                  multiline maxLength={max} style={[styles.input, { color: colors.text }]} accessibilityLabel={tr("Write a message…")} />
                <Text style={styles.count}>{text.length}/{max}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Send")} disabled={!canSend} onPress={() => post(body)}
                style={({ pressed }) => [styles.send, !canSend && styles.dim, pressed && styles.pressed]}>
                <Text style={styles.sendText}>➤</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Text style={styles.closed}>{tr(d.closedNote ?? "You can’t send messages now.")}</Text>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c) => ({
  root: { flex: 1, backgroundColor: c.background },
  pad: { padding: 16 },
  list: { padding: 14, gap: 8 },
  lock: { fontFamily: fonts.medium, fontSize: 12, color: c.muted, textAlign: "center", backgroundColor: c.surfaceAlt, borderRadius: 12, padding: 8, overflow: "hidden" },
  hide: { alignSelf: "center", fontFamily: fonts.bold, fontSize: 11.5, color: "#C62828", backgroundColor: "#FDECEA", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, overflow: "hidden" },
  empty: { fontFamily: fonts.medium, fontSize: 12.5, color: c.muted, textAlign: "center", marginTop: 8 },
  row: { flexDirection: "row" },
  left: { justifyContent: "flex-start" },
  right: { justifyContent: "flex-end" },
  bubble: { maxWidth: "80%", borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { backgroundColor: BLUE },
  msg: { fontFamily: fonts.medium, fontSize: 14, color: c.text },
  mineText: { color: "#FFFFFF" },
  meta: { fontFamily: fonts.medium, fontSize: 10.5, color: c.muted, textAlign: "right", marginTop: 2 },
  mineMeta: { color: "#E3EEFF" },
  foot: { padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, backgroundColor: c.surface },
  quick: { gap: 6 },
  chip: { backgroundColor: "#E8F0FE", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontFamily: fonts.bold, fontSize: 12.5, color: "#1B4F80" },
  inputRow: { flexDirection: "row", gap: 8, alignItems: "flex-end" },
  inputBox: { flex: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
  input: { fontFamily: fonts.medium, fontSize: 14, maxHeight: 110, paddingVertical: 4 },
  count: { fontFamily: fonts.medium, fontSize: 10.5, color: c.muted, textAlign: "right" },
  send: { width: 50, height: 46, borderRadius: 14, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  sendText: { color: "#FFFFFF", fontSize: 18 },
  dim: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  closed: { fontFamily: fonts.medium, fontSize: 13, color: c.muted, textAlign: "center" }
}));
