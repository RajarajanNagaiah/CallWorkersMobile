import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Category } from "../api/types";
import { colors, radius, spacing } from "../theme";

/** Only categories without sub-categories can be chosen (a worker offers "Fan repair", not all of "Electrical"). */
export function leafCategories(all: Category[]) {
  const parents = new Set(all.map((c) => c.parentCategoryId).filter((id): id is number => id !== null));
  return all
    .filter((c) => !parents.has(c.categoryId))
    .sort((a, b) =>
      (a.parentCategoryName ?? a.categoryName).localeCompare(b.parentCategoryName ?? b.categoryName) ||
      a.displayOrder - b.displayOrder ||
      a.categoryName.localeCompare(b.categoryName)
    );
}

/** Checkbox list grouped by main category. `disabledIds` cannot be ticked (e.g. maximum reached). */
export function CategoryChecklist({
  categories,
  selected,
  onToggle,
  disabledIds,
  busyId
}: {
  categories: Category[];
  selected: Set<number>;
  onToggle: (category: Category) => void;
  disabledIds?: Set<number>;
  busyId?: number | null;
}) {
  const groupOf = (c: Category) => c.parentCategoryName ?? "Other services";
  return (
    <View>
      {categories.map((c, i) => {
        const group = groupOf(c);
        const header = i === 0 || groupOf(categories[i - 1]) !== group ? group : null;
        const checked = selected.has(c.categoryId);
        const disabled = !checked && !!disabledIds?.has(c.categoryId);
        return (
          <View key={c.categoryId}>
            {header ? <Text style={styles.group}>{header}</Text> : null}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled, busy: busyId === c.categoryId }}
              disabled={disabled || busyId != null}
              onPress={() => onToggle(c)}
              style={({ pressed }) => [styles.row, checked && styles.rowChecked, disabled && styles.rowDisabled, pressed && styles.pressed]}
            >
              <View style={[styles.box, checked && styles.boxChecked]}>{checked ? <Text style={styles.tick}>✓</Text> : null}</View>
              <Text style={styles.name}>{busyId === c.categoryId ? `${c.categoryName}…` : c.categoryName}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { marginTop: spacing.md, marginBottom: spacing.xs, fontWeight: "700", color: colors.muted, fontSize: 13 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    marginBottom: spacing.xs
  },
  rowChecked: { borderColor: colors.primary, backgroundColor: colors.infoBg },
  rowDisabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: colors.border,
    marginRight: spacing.md,
    alignItems: "center",
    justifyContent: "center"
  },
  boxChecked: { borderColor: colors.primary, backgroundColor: colors.primary },
  tick: { color: "#fff", fontWeight: "700", fontSize: 14 },
  name: { fontSize: 16, color: colors.text, flex: 1 }
});
