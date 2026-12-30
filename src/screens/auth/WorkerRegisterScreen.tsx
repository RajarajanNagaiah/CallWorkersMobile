import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, View } from "react-native";

import { completeWorkerRegistration, getPricing } from "../../api/auth";
import { getCategories } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import { monthlyFeeFor, type AuthResponse, type Category, type CategoryPricing } from "../../api/types";
import { CategoryChecklist, leafCategories } from "../../components/CategoryChecklist";
import { Banner, Button, Card, Loading, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { makeStyles, spacing } from "../../theme";
import { workerDetailsSchema, type WorkerDetailsForm } from "../../utils/validation";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AuthStackParamList, "WorkerRegister">;

/**
 * OTP-first registration: the number is already verified. The worker fills the details, ticks the services they
 * offer and sees the monthly fee change live. The server computes the real amount again.
 */
export function WorkerRegisterScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const { mobileNumber, registrationToken } = route.params;
  const signIn = useAuthStore((s) => s.signIn);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const categories = useQuery<Category[], ApiError>({ queryKey: ["categories"], queryFn: getCategories });
  const pricing = useQuery<CategoryPricing, ApiError>({ queryKey: ["pricing"], queryFn: getPricing });
  const leaves = useMemo(() => leafCategories(categories.data ?? []), [categories.data]);

  const { control, handleSubmit, formState } = useForm<WorkerDetailsForm>({
    resolver: zodResolver(workerDetailsSchema),
    defaultValues: { fullName: "", experienceYears: "", about: "" }
  });

  const register = useMutation<AuthResponse, ApiError, WorkerDetailsForm>({
    mutationFn: (v) =>
      completeWorkerRegistration({
        registrationToken,
        fullName: v.fullName.trim(),
        experienceYears: v.experienceYears ? Number(v.experienceYears) : null,
        about: v.about?.trim() ? v.about.trim() : null,
        categoryIds: [...selected]
      }),
    // The navigator switches to the worker app (payment card first) as soon as the session is stored.
    onSuccess: (auth) => signIn(auth, "WORKER")
  });

  if (categories.isPending || pricing.isPending) return <Loading text={tr("Loading services…")} />;
  const p = pricing.data;
  const max = p?.maxCategories ?? 5;
  const count = selected.size;
  const full = count >= max;
  const disabledIds = full ? new Set(leaves.map((c) => c.categoryId)) : undefined;

  const toggle = (c: Category) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(c.categoryId)) next.delete(c.categoryId);
      else if (next.size < max) next.add(c.categoryId);
      return next;
    });

  const expired = register.error?.code === "REGISTRATION_EXPIRED";
  const taken = register.error?.code === "ALREADY_REGISTERED";
  const fieldError = (name: keyof WorkerDetailsForm) =>
    formState.errors[name]?.message ?? register.error?.fieldErrors[name]?.[0];

  return (
    <Screen>
      <Title>{tr("Complete your registration")}</Title>
      <Subtitle>+91 {mobileNumber} {tr("is verified. Tell customers about your work and choose the services you offer.")}</Subtitle>

      <Controller
        control={control}
        name="fullName"
        render={({ field }) => (
          <TextField label={tr("Full name")} autoCapitalize="words" autoComplete="name" value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("fullName")} />
        )}
      />
      <Controller
        control={control}
        name="experienceYears"
        render={({ field }) => (
          <TextField label={tr("Years of experience (optional)")} keyboardType="decimal-pad" maxLength={4} value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("experienceYears")} />
        )}
      />
      <Controller
        control={control}
        name="about"
        render={({ field }) => (
          <TextField label={tr("About your work (optional)")} multiline tamil numberOfLines={3} maxLength={1000} value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("about")}
            style={{ minHeight: 80, textAlignVertical: "top" }} />
        )}
      />

      <Text style={styles.section}>{tr("Services you offer (up to")}{" "}{max})</Text>
      {p ? (
        <Text style={styles.small}>
          ₹{p.baseMonthlyFee}{tr("/month includes")}{" "}{p.includedCategories} {tr("service")}{p.includedCategories > 1 ? "s" : ""}{tr("; each extra service +₹")}{p.extraCategoryFee}{tr("/month.")}</Text>
      ) : null}
      {categories.error ? <Banner tone="error" text={categories.error.message} /> : null}
      {pricing.error ? <Banner tone="warning" text={pricing.error.message} /> : null}
      <CategoryChecklist categories={leaves} selected={selected} onToggle={toggle} disabledIds={disabledIds} />
      {full ? <Banner tone="info" text={`Maximum ${max} services reached. Untick one to choose another.`} /> : null}

      <Card style={styles.feeCard}>
        <View style={styles.feeRow}>
          <Text style={styles.feeLabel}>{count} {tr("service")}{count === 1 ? "" : "s"} {tr("selected")}</Text>
          <Text style={styles.fee}>{p && count > 0 ? `₹${monthlyFeeFor(p, count)}` : "—"}</Text>
        </View>
        <Text style={styles.small}>
          {count === 0 ? tr("Choose at least one service.") : tr("Monthly subscription. You pay it on the next screen; you can add or remove services later.")}
        </Text>
      </Card>

      {register.error && !expired && !taken ? <Banner tone="error" text={register.error.message} /> : null}
      {expired ? <Banner tone="warning" text={register.error!.message} /> : null}
      {taken ? <Banner tone="warning" text={register.error!.message} /> : null}

      {expired || taken ? (
        <Button title={tr("Back to login")} onPress={() => navigation.popTo("Mobile", { role: "WORKER" })} />
      ) : (
        <Button
          title={tr("Register")}
          disabled={count === 0}
          loading={register.isPending}
          onPress={handleSubmit((v) => register.mutate(v))}
        />
      )}
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { marginTop: spacing.lg, fontSize: 17, fontWeight: "700", color: colors.text },
  small: { color: colors.muted, fontSize: 13, marginTop: spacing.xs },
  feeCard: { marginTop: spacing.lg },
  feeRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  feeLabel: { fontSize: 16, color: colors.text },
  fee: { fontSize: 22, fontWeight: "700", color: colors.primaryDark }
}));
