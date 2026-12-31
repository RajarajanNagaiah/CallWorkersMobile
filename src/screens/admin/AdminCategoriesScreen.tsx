import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { createCategory, deactivateCategory, listAdminCategories, updateCategory } from "../../api/admin";
import type { ApiError } from "../../api/client";
import { adminSetFixedPrice } from "../../api/priceLock";
import type { AdminCategory, CategoryInput } from "../../api/types";
import { Screen } from "../../components/Screen";
import { Banner, Button, Loading, TextField } from "../../components/ui";
import { fonts, makeStyles, useTheme } from "../../theme";
import { describeNextChange, isCancelledChange } from "../../admin/changeGuard";
import { Chip } from "./adminUi";
import { FilterTabs, ListBox, ListRow, Sheet } from "./adminKit";
import { tr } from "../../i18n";

type Filter = "ALL" | "ACTIVE" | "OFF";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "ACTIVE", label: "Active" },
  { key: "OFF", label: "Off" }
];

type Draft = { id: number | null; name: string; parentId: number | null; description: string; order: string; slug: string; isActive: boolean; fixedPrice: string; savedFixed: number | null };
const empty: Draft = { id: null, name: "", parentId: null, description: "", order: "0", slug: "", isActive: true, fixedPrice: "", savedFixed: null };

/** "Ac Service / Repair" → "ac-service-repair" (the server checks it is unique). */
const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 150);

/** Service categories: tree of parents and subcategories; add, edit, turn off / on. */
export function AdminCategoriesScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const list = useQuery<AdminCategory[], ApiError>({ queryKey: ["admin", "categories"], queryFn: listAdminCategories });

  const done = (text: string) => {
    setNotice(text);
    setDraft(null);
    void queryClient.invalidateQueries({ queryKey: ["admin", "categories"] });
    void queryClient.invalidateQueries({ queryKey: ["categories"] });
  };

  const toInput = (d: Draft, isActive = d.isActive): CategoryInput => ({
    parentCategoryId: d.parentId,
    categoryName: d.name.trim(),
    categorySlug: d.slug || slugify(d.name),
    description: d.description.trim() || null,
    displayOrder: Math.max(0, parseInt(d.order, 10) || 0),
    isActive
  });

  const save = useMutation<unknown, ApiError, Draft>({
    mutationFn: (d) => {
      // The "Are you sure?" box (with a reason) comes from the change guard and goes into the Settings change log.
      describeNextChange({ setting: d.id ? `${tr("Category")} ${d.name.trim()}` : `${tr("New category")} ${d.name.trim()}`, screen: tr("Categories") });
      return d.id ? updateCategory(d.id, toInput(d)) : createCategory(toInput(d));
    },
    onSuccess: (_r, d) => done(d.id ? `“${d.name.trim()}” saved.` : `“${d.name.trim()}” added.`)
  });
  const toggle = useMutation<unknown, ApiError, Draft>({
    mutationFn: async (d) => {
      if (d.isActive) {
        describeNextChange({ setting: `${tr("Turn off")} “${d.name}”`, screen: tr("Categories"), from: tr("On"), to: tr("Off"),
          impact: tr("Customers will not see it. Workers keep it on their profile."), destructive: true });
        return deactivateCategory(d.id!);
      }
      describeNextChange({ setting: `${tr("Turn on")} “${d.name}”`, screen: tr("Categories"), from: tr("Off"), to: tr("On") });
      return updateCategory(d.id!, toInput(d, true));
    },
    onSuccess: (_r, d) => done(d.isActive ? `“${d.name}” turned off.` : `“${d.name}” turned on.`)
  });

  // Fixed price (price lock): workers do not send a price; the first to accept gets the job at this labour + travel.
  const fixed = useMutation<void, ApiError, { id: number; name: string; price: number | null }>({
    mutationFn: (v) => adminSetFixedPrice(v.id, v.price),
    onSuccess: (_r, v) => done(v.price != null ? `“${v.name}” fixed price ₹${v.price} saved.` : `“${v.name}” fixed price removed.`)
  });

  if (list.isPending) return <Loading text={tr("Loading categories…")} />;
  const all = list.data ?? [];
  const parents = all.filter((c) => c.parentCategoryId == null).sort((a, b) => a.displayOrder - b.displayOrder || a.categoryName.localeCompare(b.categoryName));
  const children = (id: number) => all.filter((c) => c.parentCategoryId === id).sort((a, b) => a.displayOrder - b.displayOrder || a.categoryName.localeCompare(b.categoryName));
  const keep = (c: AdminCategory) => filter === "ALL" || (filter === "ACTIVE" ? c.isActive : !c.isActive);
  const rows: { c: AdminCategory; child: boolean }[] = [];
  for (const p of parents) {
    const kids = children(p.categoryId).filter(keep);
    if (keep(p) || kids.length) rows.push({ c: p, child: false });
    kids.forEach((k) => rows.push({ c: k, child: true }));
  }
  // Subcategories whose parent is missing from the list.
  all.filter((c) => c.parentCategoryId != null && !all.some((p) => p.categoryId === c.parentCategoryId) && keep(c))
    .forEach((c) => rows.push({ c, child: true }));

  const edit = (c: AdminCategory) => {
    save.reset();
    toggle.reset();
    setDraft({ id: c.categoryId, name: c.categoryName, parentId: c.parentCategoryId, description: c.description ?? "",
      order: String(c.displayOrder), slug: c.categorySlug, isActive: c.isActive,
      fixedPrice: c.fixedPrice != null ? String(c.fixedPrice) : "", savedFixed: c.fixedPrice ?? null });
    fixed.reset();
  };
  const shown = (e: ApiError | null) => (e && !isCancelledChange(e) ? e.message : undefined);
  const err = shown(save.error) ?? shown(fixed.error) ?? shown(toggle.error);
  const fixedValue = draft && draft.fixedPrice.trim() ? Number(draft.fixedPrice) : null;
  const fixedChanged = !!draft?.id && fixedValue !== draft.savedFixed;

  return (
    <Screen refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      <FilterTabs items={FILTERS} value={filter} onChange={setFilter} />
      {list.error ? <Banner tone="error" text={list.error.message} /> : null}
      {notice ? <Banner tone="success" text={notice} /> : null}

      {rows.length ? (
        <ListBox>
          {rows.map(({ c, child }, i) => (
            <ListRow
              key={c.categoryId}
              first={i === 0}
              title={`${child ? "↳ " : ""}${c.categoryName}`}
              sub={`${child ? tr("Subcategory") : tr("Parent")} · order ${c.displayOrder}${c.fixedPrice != null ? ` · fixed ₹${c.fixedPrice}` : ""}${c.description ? ` · ${c.description}` : ""}`}
              right={c.isActive ? <Chip text={tr("Active")} tone="success" /> : <Chip text={tr("Off")} tone="muted" />}
              onPress={() => edit(c)}
            />
          ))}
        </ListBox>
      ) : <Banner tone="info" text={tr("No categories here.")} />}
      <Text style={styles.note}>{tr("Turning a category off hides it from customers. Its workers keep it on their profile.")}</Text>
      <Button title={tr("+ Add category")} onPress={() => { save.reset(); setDraft({ ...empty }); }} />

      <Sheet visible={!!draft} onClose={() => setDraft(null)} title={draft?.id ? tr("Edit category") : tr("Add category")}>
        {err ? <Banner tone="error" text={err} /> : null}
        {draft ? (
          <>
            <TextField label={tr("Name")} value={draft.name} maxLength={150}
              onChangeText={(name) => setDraft({ ...draft, name, slug: draft.id ? draft.slug : "" })} />
            <Text style={styles.label}>{tr("Parent")}</Text>
            <View style={styles.parents}>
              {[{ categoryId: 0, categoryName: "None (top level)" }, ...parents.filter((p) => p.isActive && p.categoryId !== draft.id)].map((p) => {
                const on = (draft.parentId ?? 0) === p.categoryId;
                return (
                  <Pressable key={p.categoryId} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    onPress={() => setDraft({ ...draft, parentId: p.categoryId || null })}
                    style={[styles.parent, on && { backgroundColor: colors.inverse, borderColor: colors.inverse }]}>
                    <Text style={[styles.parentText, on && { color: colors.onInverse }]}>{p.categoryName}</Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField label={tr("Description")} value={draft.description} onChangeText={(description) => setDraft({ ...draft, description })} multiline maxLength={500} />
            <TextField label={tr("Order in the list")} value={draft.order} onChangeText={(order) => setDraft({ ...draft, order: order.replace(/\D/g, "") })}
              keyboardType="number-pad" hint={tr("Smaller numbers show first.")} maxLength={4} />
            <Button title={tr("Save")} loading={save.isPending} disabled={draft.name.trim().length < 2 || save.isPending} onPress={() => save.mutate(draft)} />
            {draft.id ? (
              <>
                <TextField label={tr("Fixed labour price (₹) – empty = workers send their price")} value={draft.fixedPrice}
                  onChangeText={(t) => setDraft({ ...draft, fixedPrice: t.replace(/\D/g, "") })} keyboardType="number-pad" maxLength={6}
                  hint={tr("Used when “Fixed-price services” is on in Job details & pricing. The customer pays this + travel; locked when a worker accepts.")} />
                {fixedChanged ? (
                  <Button title={fixedValue != null ? `Save fixed price ₹${fixedValue}` : tr("Remove fixed price")} variant="secondary"
                    loading={fixed.isPending} disabled={fixedValue != null && (fixedValue < 1 || fixedValue > 100000)}
                    onPress={() => fixed.mutate({ id: draft.id!, name: draft.name, price: fixedValue })} />
                ) : null}
              </>
            ) : null}
            {draft.id ? (
              <Button title={draft.isActive ? tr("Turn off this category") : tr("Turn on this category")} variant={draft.isActive ? "danger" : "secondary"}
                loading={toggle.isPending} onPress={() => toggle.mutate(draft)} />
            ) : null}
            <Button title={tr("Cancel")} variant="link" onPress={() => setDraft(null)} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  note: { fontFamily: fonts.regular, fontSize: 12, color: c.muted },
  label: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  parents: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  parent: { paddingHorizontal: 14, height: 38, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: c.border },
  parentText: { fontFamily: fonts.bold, fontSize: 13, color: c.text }
}));
