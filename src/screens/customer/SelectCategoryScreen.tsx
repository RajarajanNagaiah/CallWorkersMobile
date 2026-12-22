import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getCategories } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Category } from "../../api/types";
import { Banner, Button, Loading, Subtitle, TextField } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { colors, radius, spacing } from "../../theme";

type Props = NativeStackScreenProps<CustomerStackParamList, "SelectCategory">;

interface Group {
  title: string;
  items: Category[];
}

/**
 * Step 1 of "Find Worker": the customer chooses WHAT they need – never WHO. A parent category with sub-categories
 * is shown as a heading; only categories without sub-categories can be chosen (workers register for those).
 */
export function SelectCategoryScreen({ navigation }: Props) {
  const setCategory = useBookingDraft((s) => s.setCategory);
  const [filter, setFilter] = useState("");
  const categories = useQuery<Category[], ApiError>({
    queryKey: ["categories"],
    queryFn: getCategories,
    staleTime: 10 * 60_000
  });

  const groups = useMemo(() => buildGroups(categories.data ?? [], filter), [categories.data, filter]);

  if (categories.isPending) return <Loading text="Loading services…" />;

  const choose = (c: Category) => {
    setCategory({ categoryId: c.categoryId, categoryName: c.categoryName });
    navigation.navigate("ConfirmLocation");
  };

  return (
    <Screen refreshing={categories.isRefetching} onRefresh={() => categories.refetch()}>
      <Subtitle>What do you need help with?</Subtitle>
      {categories.error ? (
        <>
          <Banner tone="error" text={categories.error.message} />
          <Button title="Try again" variant="secondary" onPress={() => categories.refetch()} />
        </>
      ) : null}

      {categories.data && categories.data.length > 6 ? (
        <TextField label="Search" placeholder="e.g. plumber, electrician" value={filter} onChangeText={setFilter} autoCorrect={false} />
      ) : null}

      {categories.data && groups.length === 0 ? (
        <Banner text={filter ? "No service matches your search." : "No services are available right now."} />
      ) : null}

      {groups.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle}>{g.title}</Text>
          {g.items.map((c) => (
            <Pressable
              key={c.categoryId}
              accessibilityRole="button"
              onPress={() => choose(c)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <Text style={styles.itemName}>{c.categoryName}</Text>
              {c.description ? <Text style={styles.itemDesc} numberOfLines={2}>{c.description}</Text> : null}
            </Pressable>
          ))}
        </View>
      ))}
    </Screen>
  );
}

function buildGroups(all: Category[], filter: string): Group[] {
  const parentIds = new Set(all.map((c) => c.parentCategoryId).filter((id): id is number => id !== null));
  const byId = new Map(all.map((c) => [c.categoryId, c]));
  const text = filter.trim().toLowerCase();

  const selectable = all.filter(
    (c) =>
      !parentIds.has(c.categoryId) &&
      (!text ||
        c.categoryName.toLowerCase().includes(text) ||
        (c.parentCategoryName ?? "").toLowerCase().includes(text) ||
        (c.description ?? "").toLowerCase().includes(text))
  );

  // Keep the API order (displayOrder). Children of an inactive / missing parent go under "Services".
  const groups = new Map<string, Category[]>();
  for (const c of selectable) {
    const parent = c.parentCategoryId !== null ? byId.get(c.parentCategoryId) : undefined;
    const title = parent?.categoryName ?? "Services";
    groups.set(title, [...(groups.get(title) ?? []), c]);
  }
  return [...groups.entries()].map(([title, items]) => ({ title, items }));
}

const styles = StyleSheet.create({
  group: { marginBottom: spacing.md },
  groupTitle: { fontSize: 13, fontWeight: "700", color: colors.muted, textTransform: "uppercase", marginBottom: spacing.sm },
  item: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm
  },
  pressed: { backgroundColor: colors.infoBg },
  itemName: { fontSize: 16, fontWeight: "600", color: colors.text },
  itemDesc: { fontSize: 13, color: colors.muted, marginTop: spacing.xs }
});
