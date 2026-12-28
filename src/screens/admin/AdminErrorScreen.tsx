import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Platform, Pressable, Share, Text, View } from "react-native";

import { getError, parseServerTime, setErrorStatus } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminErrorGroupDetail, AdminErrorOccurrence, ErrorStatus } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { errorChip, sourceLabel } from "./AdminErrorsScreen";
import { fmtTime, ListBox, ListRow, SectionTitle, Sheet } from "./adminKit";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminError">;

/** One error: where it happened, how often, who hit it, the stack trace, and "Mark as fixed". */
export function AdminErrorScreen({ route }: Props) {
  const styles = useStyles();
  const { errorGroupId } = route.params;
  const queryClient = useQueryClient();
  const key = ["admin", "errors", "detail", errorGroupId] as const;
  const [sheet, setSheet] = useState<ErrorStatus | null>(null);
  const [note, setNote] = useState("");
  const [fullStack, setFullStack] = useState(false);
  const [occurrence, setOccurrence] = useState<AdminErrorOccurrence | null>(null);

  const detail = useQuery<AdminErrorGroupDetail, ApiError>({ queryKey: key, queryFn: () => getError(errorGroupId) });
  const change = useMutation<AdminErrorGroupDetail, ApiError, { status: ErrorStatus; note?: string }>({
    mutationFn: (v) => setErrorStatus(errorGroupId, v.status, v.note),
    onSuccess: (d) => {
      queryClient.setQueryData(key, d);
      void queryClient.invalidateQueries({ queryKey: ["admin", "errors", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "errors", "summary"] });
      setSheet(null);
      setNote("");
    }
  });

  if (detail.isPending) return <Loading text="Loading error…" />;
  if (!detail.data) return <Screen><Banner tone="error" text={detail.error?.message ?? "Error not found."} /></Screen>;
  const e = detail.data;
  const stack = e.lastStackTrace ?? "";
  const share = (o?: AdminErrorOccurrence) =>
    void Share.share({ message: describe(e, o) }).catch(() => undefined);

  return (
    <Screen refreshing={detail.isRefetching} onRefresh={() => void detail.refetch()}>
      <View style={styles.head}>
        <View style={styles.headRow}>
          {errorChip(e)}
          <Text style={styles.meta}>{sourceLabel(e.source)}{e.exceptionType ? ` · ${shortType(e.exceptionType)}` : ""}</Text>
        </View>
        <Text style={styles.message} selectable>{e.message}</Text>
      </View>

      <SectionTitle title="Where" />
      <ListBox>
        <ListRow first title={e.location ?? "Unknown code location"} sub={e.source === "MOBILE" ? "Screen in the app" : "Code (class.method, file:line)"} />
        {e.endpoint ? <ListRow title={e.endpoint} sub="API endpoint" /> : null}
        {e.category ? <ListRow title={e.category} sub={e.source === "MOBILE" ? "Platform" : "Logged by"} /> : null}
      </ListBox>

      <SectionTitle title="How often" />
      <ListBox>
        <ListRow first title={`${e.occurrenceCount} times · ${e.affectedUsers} ${e.affectedUsers === 1 ? "user" : "users"}`}
          sub={`First ${fmtTime(parseServerTime(e.firstSeenAt))} · last ${fmtTime(parseServerTime(e.lastSeenAt))}`} />
        {e.reopenedCount > 0 ? <ListRow title={`Came back ${e.reopenedCount}× after being marked fixed`} sub="The earlier fix did not stop it" /> : null}
        {e.lastAppVersion ? <ListRow title={`App ${e.lastAppVersion}`} sub="Latest app version that hit it" /> : null}
        {e.statusChangedAt ? (
          <ListRow
            title={`${e.status === "RESOLVED" ? "Marked fixed" : e.status === "IGNORED" ? "Ignored" : "Opened again"}${e.statusChangedBy ? ` by ${e.statusChangedBy}` : ""}`}
            sub={[fmtTime(parseServerTime(e.statusChangedAt)), e.resolutionNote].filter(Boolean).join(" · ")}
          />
        ) : null}
      </ListBox>

      {change.error ? <Banner tone="error" text={change.error.message} /> : null}
      {e.status === "NEW" ? (
        <View style={styles.actions}>
          <Button title="Mark as fixed" onPress={() => setSheet("RESOLVED")} style={styles.action} />
          <Button title="Ignore" variant="secondary" onPress={() => setSheet("IGNORED")} style={styles.action} />
        </View>
      ) : (
        <Button title="Open again" variant="secondary" loading={change.isPending} onPress={() => change.mutate({ status: "NEW" })} />
      )}

      {stack ? (
        <>
          <SectionTitle title="Stack trace (latest)" right={<Pressable onPress={() => share()} hitSlop={10}><Text style={styles.link}>Share</Text></Pressable>} />
          <View style={styles.code}>
            <Text style={styles.codeText} selectable numberOfLines={fullStack ? undefined : 14}>{stack}</Text>
          </View>
          <Button title={fullStack ? "Show less" : "Show the whole trace"} variant="link" onPress={() => setFullStack(!fullStack)} />
        </>
      ) : null}

      <SectionTitle title={`Latest ${e.occurrences.length} times`} />
      {e.occurrences.length ? (
        <ListBox>
          {e.occurrences.map((o, i) => (
            <ListRow
              key={o.occurrenceId}
              first={i === 0}
              title={`${fmtTime(parseServerTime(o.occurredAt))} · ${who(o)}`}
              sub={[o.screen ?? (o.httpMethod && o.path ? `${o.httpMethod} ${o.path}` : null), device(o), o.traceId ? `trace ${o.traceId}` : null]
                .filter(Boolean).join(" · ")}
              onPress={() => setOccurrence(o)}
            />
          ))}
        </ListBox>
      ) : <Banner tone="info" text="Older occurrences have been cleaned up; the count above is complete." />}

      <Sheet
        visible={sheet !== null}
        title={sheet === "RESOLVED" ? "Mark as fixed" : "Ignore this error"}
        sub={sheet === "RESOLVED"
          ? "Do this after the fix is live. If the error happens again it comes back as open and is marked “Came back”."
          : "For errors that are not a real problem. It is still counted, but stays out of the open list."}
        onClose={() => setSheet(null)}
      >
        <TextField label="Note (optional)" placeholder={sheet === "RESOLVED" ? "What was fixed, which version" : "Why it is not a problem"}
          value={note} onChangeText={setNote} maxLength={500} multiline />
        <Button title={sheet === "RESOLVED" ? "Mark as fixed" : "Ignore"} loading={change.isPending}
          onPress={() => sheet && change.mutate({ status: sheet, note: note.trim() || undefined })} />
      </Sheet>

      <Sheet visible={occurrence !== null} title={occurrence ? fmtTime(parseServerTime(occurrence.occurredAt)) : ""}
        sub={occurrence ? [who(occurrence), device(occurrence), occurrence.machineName ? `server ${occurrence.machineName}` : null].filter(Boolean).join(" · ") : undefined}
        onClose={() => setOccurrence(null)}>
        {occurrence ? (
          <>
            {occurrence.traceId ? <Text style={styles.meta} selectable>Trace id: {occurrence.traceId}</Text> : null}
            {occurrence.httpMethod && occurrence.path ? <Text style={styles.meta} selectable>{occurrence.httpMethod} {occurrence.path}</Text> : null}
            <Text style={styles.message} selectable>{occurrence.message}</Text>
            {occurrence.stackTrace ? (
              <View style={styles.code}><Text style={styles.codeText} selectable>{occurrence.stackTrace}</Text></View>
            ) : null}
            <Button title="Share" variant="secondary" onPress={() => share(occurrence)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const shortType = (t: string) => t.split(".").pop() ?? t;

const who = (o: AdminErrorOccurrence) =>
  o.actorRole ? `${o.actorRole.toLowerCase()}${o.actorName ? ` ${o.actorName}` : o.actorUserId ? ` #${o.actorUserId}` : ""}` : "no user";

const device = (o: AdminErrorOccurrence) =>
  [o.deviceModel, o.platform ? `${o.platform}${o.osVersion ? ` ${o.osVersion}` : ""}` : null, o.appVersion ? `app ${o.appVersion}` : null]
    .filter(Boolean).join(", ") || null;

function describe(e: AdminErrorGroupDetail, o?: AdminErrorOccurrence) {
  return [
    `MaasilV error #${e.errorGroupId} (${sourceLabel(e.source)})`,
    o?.message ?? e.message,
    e.location ? `Where: ${e.location}` : null,
    e.endpoint ? `Endpoint: ${e.endpoint}` : null,
    o?.traceId ? `Trace id: ${o.traceId}` : null,
    `Count: ${e.occurrenceCount}, last ${e.lastSeenAt}`,
    "",
    o?.stackTrace ?? e.lastStackTrace ?? ""
  ].filter((x) => x !== null).join("\n");
}

const useStyles = makeStyles((c) => ({
  head: { gap: 8, padding: 14, borderRadius: 18, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border },
  headRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  meta: { fontFamily: fonts.medium, fontSize: 12, color: c.muted },
  message: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21, color: c.text },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1 },
  link: { fontFamily: fonts.bold, fontSize: 13, color: c.link },
  code: { padding: 12, borderRadius: 14, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border },
  codeText: { fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace", fontSize: 11, lineHeight: 16, color: c.text }
}));
