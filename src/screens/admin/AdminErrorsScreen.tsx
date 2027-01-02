import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";

import { getErrorSummary, listErrors, parseServerTime } from "../../api/admin";
import type { ApiError } from "../../api/client";
import type { AdminErrorGroupItem, AdminErrorSummary, ErrorSource, ErrorStatus, Paged } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import type { AdminStackParamList } from "../../navigation/types";
import { fonts, makeStyles } from "../../theme";
import { Chip } from "./adminUi";
import { FilterTabs, fmtTime, ListBox, ListRow, StatTile } from "./adminKit";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AdminStackParamList, "AdminErrors">;
type StatusTab = ErrorStatus | "ALL";
type SourceTab = ErrorSource | "ANY";

export const sourceLabel = (s: ErrorSource) => (s === "API" ? "API" : s === "BACKGROUND" ? "Background job" : "Mobile app");

export function errorChip(e: Pick<AdminErrorGroupItem, "status" | "severity" | "reopenedCount">) {
  if (e.status === "RESOLVED") return <Chip text={tr("Fixed")} tone="success" />;
  if (e.status === "IGNORED") return <Chip text={tr("Ignored")} tone="muted" />;
  if (e.reopenedCount > 0) return <Chip text={tr("Came back")} tone="error" />;
  if (e.severity !== "ERROR") return <Chip text={e.severity === "FATAL" ? tr("Crash") : tr("Critical")} tone="error" />;
  return <Chip text={tr("New")} tone="warning" />;
}

/** Error log: every API, background-job and mobile-app error, grouped. Newest first. */
export function AdminErrorsScreen({ navigation }: Props) {
  const styles = useStyles();
  const [status, setStatus] = useState<StatusTab>("NEW");
  const [source, setSource] = useState<SourceTab>("ANY");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");

  const summary = useQuery<AdminErrorSummary, ApiError>({ queryKey: ["admin", "errors", "summary"], queryFn: getErrorSummary });
  const list = useInfiniteQuery<Paged<AdminErrorGroupItem>, ApiError>({
    queryKey: ["admin", "errors", "list", status, source, search],
    queryFn: ({ pageParam }) =>
      listErrors({ status, source: source === "ANY" ? undefined : source, search, page: pageParam as number }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined)
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];
  const s = summary.data;
  const pick = (next: SourceTab) => {
    setSource(next);
    if (status !== "NEW") setStatus("NEW");
  };

  return (
    <Screen
      refreshing={(list.isRefetching && !list.isFetchingNextPage) || summary.isRefetching}
      onRefresh={() => {
        void summary.refetch();
        void list.refetch();
      }}
    >
      {s ? (
        <>
          <View style={styles.tiles}>
            <StatTile value={String(s.newErrors)} label={tr("Open errors")} tone={s.newErrors ? "danger" : "success"}
              sub={s.reopened ? `${s.reopened} came back` : undefined} onPress={() => pick("ANY")} />
            <StatTile value={String(s.occurrencesLast24h)} label={tr("Last 24 hours")} sub={tr("times it happened")} />
          </View>
          <View style={styles.tiles}>
            <StatTile value={String(s.newApi)} label={tr("API")} tone={s.newApi ? "warning" : "text"} onPress={() => pick("API")} />
            <StatTile value={String(s.newBackground)} label={tr("Background")} tone={s.newBackground ? "warning" : "text"} onPress={() => pick("BACKGROUND")} />
            <StatTile value={String(s.newMobile)} label={tr("Mobile app")} tone={s.newMobile ? "warning" : "text"} onPress={() => pick("MOBILE")} />
          </View>
        </>
      ) : null}
      {summary.error ? <Banner tone="error" text={summary.error.message} /> : null}

      <FilterTabs<StatusTab>
        value={status}
        onChange={setStatus}
        items={[{ key: "NEW", label: "Open" }, { key: "RESOLVED", label: "Fixed" }, { key: "IGNORED", label: "Ignored" }, { key: "ALL", label: "All" }]}
      />
      <FilterTabs<SourceTab>
        value={source}
        onChange={setSource}
        items={[{ key: "ANY", label: "Everywhere" }, { key: "API", label: "API" }, { key: "BACKGROUND", label: "Background" }, { key: "MOBILE", label: "Mobile app" }]}
      />
      <TextField
        label={tr("Search")}
        placeholder={tr("Message, screen, API path or trace id")}
        value={text}
        onChangeText={(v) => {
          setText(v);
          if (!v) setSearch("");
        }}
        onSubmitEditing={() => setSearch(text.trim())}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
      />

      {list.isPending ? <Loading text={tr("Loading errors…")} /> : null}
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {!list.isPending && items.length === 0 && !list.error ? (
        <Banner tone={status === "NEW" ? "success" : "info"} text={status === "NEW" && !search ? tr("No open errors. Everything is working.") : tr("Nothing found.")} />
      ) : null}
      {items.length ? (
        <ListBox>
          {items.map((e, i) => (
            <ListRow
              key={e.errorGroupId}
              first={i === 0}
              title={e.message}
              sub={[
                `${sourceLabel(e.source)} · ${e.location ?? e.endpoint ?? "unknown place"}`,
                `${e.occurrenceCount}× · last ${fmtTime(parseServerTime(e.lastSeenAt))}`
              ].join("\n")}
              right={errorChip(e)}
              onPress={() => navigation.navigate("AdminError", { errorGroupId: e.errorGroupId })}
            />
          ))}
        </ListBox>
      ) : null}
      {list.hasNextPage ? (
        <Button title={tr("Show older")} variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : items.length ? <Text style={styles.end}>{tr("That’s all.")}</Text> : null}
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  tiles: { flexDirection: "row", gap: 10 },
  end: { fontFamily: fonts.regular, fontSize: 12, color: c.muted, textAlign: "center" }
}));
