import { Pressable, Text, View } from "react-native";

import type { Category } from "../api/types";
import { fonts, makeStyles, useTheme } from "../theme";
import { Icon } from "./brand";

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
  const styles = useStyles();
  const { colors } = useTheme();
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
              <View style={[styles.box, checked && styles.boxChecked]}>
                {checked ? <Icon name="check" size={15} color={colors.onAccent} strokeWidth={3.4} /> : null}
              </View>
              <Text style={styles.name}>{busyId === c.categoryId ? `${c.categoryName}…` : c.categoryName}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  group: {
    marginTop: 14,
    marginBottom: 8,
    fontFamily: fonts.extrabold,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: c.muted
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 16,
    backgroundColor: c.surface,
    marginBottom: 8
  },
  rowChecked: { borderWidth: 1.5, borderColor: c.text },
  rowDisabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: c.border,
    alignItems: "center",
    justifyContent: "center"
  },
  boxChecked: { borderColor: c.accent, backgroundColor: c.accent },
  name: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: c.text }
}));
