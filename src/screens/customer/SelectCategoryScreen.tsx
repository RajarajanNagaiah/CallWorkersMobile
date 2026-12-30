import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { getCategories } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import type { Category } from "../../api/types";
import { Icon, IconTile, serviceIcon } from "../../components/brand";
import { Banner, Button, Loading } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { CustomerStackParamList } from "../../navigation/types";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { tr } from "../../i18n";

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
  const styles = useStyles();
  const { colors } = useTheme();
  const setCategory = useBookingDraft((s) => s.setCategory);
  const [filter, setFilter] = useState("");
  const categories = useQuery<Category[], ApiError>({
    queryKey: ["categories"],
    queryFn: getCategories,
    staleTime: 10 * 60_000
  });

  const groups = useMemo(() => buildGroups(categories.data ?? [], filter), [categories.data, filter]);

  if (categories.isPending) return <Loading text={tr("Loading services…")} />;

  const choose = (c: Category) => {
    setCategory({ categoryId: c.categoryId, categoryName: c.categoryName });
    navigation.navigate("ConfirmLocation");
  };

  return (
    <Screen refreshing={categories.isRefetching} onRefresh={() => categories.refetch()}>
      {categories.error ? (
        <>
          <Banner tone="error" text={categories.error.message} />
          <Button title={tr("Try again")} variant="secondary" onPress={() => categories.refetch()} />
        </>
      ) : null}

      <View style={styles.search}>
        <Icon name="search" size={20} color={colors.muted} />
        <TextInput
          accessibilityLabel={tr("Search services")}
          style={styles.searchInput}
          placeholder={tr("Search e.g. plumber, electrician")}
          placeholderTextColor={colors.muted}
          value={filter}
          onChangeText={setFilter}
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>

      {categories.data && groups.length === 0 ? (
        <Banner text={filter ? tr("No service matches your search.") : tr("No services are available right now.")} />
      ) : null}

      {groups.map((g) => (
        <View key={g.title} style={styles.group}>
          <Text style={styles.groupTitle} accessibilityRole="header">{g.title}</Text>
          {g.items.map((c) => (
            <Pressable
              key={c.categoryId}
              accessibilityRole="button"
              accessibilityLabel={c.description ? `${c.categoryName}. ${c.description}` : c.categoryName}
              onPress={() => choose(c)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <IconTile name={serviceIcon(c.categoryName)} />
              <View style={styles.itemText}>
                <Text style={styles.itemName}>{c.categoryName}</Text>
                {c.description ? <Text style={styles.itemDesc} numberOfLines={1}>{c.description}</Text> : null}
              </View>
              <Icon name="chevronRight" size={20} color={colors.muted} strokeWidth={2.2} />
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

const useStyles = makeStyles((c) => ({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 54,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1.5,
    borderColor: c.border,
    marginBottom: 18
  },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: c.text, paddingVertical: 0 },
  group: { gap: 10, marginBottom: 18 },
  groupTitle: { fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 0.8, color: c.muted, textTransform: "uppercase" },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border
  },
  pressed: { backgroundColor: c.surfaceAlt },
  itemText: { flex: 1, minWidth: 0, gap: 2 },
  itemName: { fontFamily: fonts.bold, fontSize: 16, color: c.text },
  itemDesc: { fontFamily: fonts.regular, fontSize: 13, color: c.muted }
}));
