import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text, TextInput, View } from "react-native";

import { sendOtp } from "../../api/auth";
import type { ApiError } from "../../api/client";
import { Icon, StepBars, type IconName } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import type { AuthStackParamList } from "../../navigation/types";
import { fonts, makeStyles, useTheme } from "../../theme";
import { mobileFormSchema, type MobileForm } from "../../utils/validation";
import { AuthLayout } from "./AuthLayout";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AuthStackParamList, "Mobile">;

const ROLE_CHIP: Record<"CUSTOMER" | "WORKER" | "ADMIN", { label: string; icon: IconName }> = {
  CUSTOMER: { label: "Customer", icon: "home" },
  WORKER: { label: "Worker", icon: "wrench" },
  ADMIN: { label: "Admin", icon: "shield" }
};

export function MobileScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { role } = route.params;
  const isWorker = role === "WORKER";
  const chip = ROLE_CHIP[role];
  const [focused, setFocused] = useState(true);
  const { control, handleSubmit, formState } = useForm<MobileForm>({
    resolver: zodResolver(mobileFormSchema),
    defaultValues: { mobileNumber: "" }
  });

  const send = useMutation<Awaited<ReturnType<typeof sendOtp>>, ApiError, string>({
    mutationFn: (mobile) => sendOtp(role, mobile),
    onSuccess: (res, mobile) =>
      navigation.navigate("Otp", { role, mobileNumber: mobile, developmentOtp: res.developmentOtp ?? null })
  });
  const submit = handleSubmit((v) => send.mutate(v.mobileNumber));
  const fieldError = formState.errors.mobileNumber?.message;

  return (
    <AuthLayout
      rings
      onBack={() => navigation.goBack()}
      footer={
        <>
          {send.error ? <Banner text={send.error.message} tone="error" /> : null}
          <Button title={tr("Send OTP")} loading={send.isPending} onPress={() => void submit()} />
          <Text style={styles.terms}>{tr("By continuing, you agree to MaasilV’s")}{"\n"}{tr("Terms and Privacy Policy.")}</Text>
        </>
      }
    >
      <View style={styles.intro}>
        <StepBars step={1} total={2} />
        <View style={styles.chip}>
          <Icon name={chip.icon} size={14} color={colors.chipInk} strokeWidth={2.2} />
          <Text style={styles.chipText}>{chip.label}</Text>
        </View>
        <Text style={styles.h1} accessibilityRole="header">
          {role === "ADMIN" ? tr("Admin login") : tr("What’s your\nmobile number?")}
        </Text>
        <Text style={styles.lead}>
          {tr("We’ll send a 6-digit OTP to check it’s you.")}{isWorker ? tr(" New worker? After the OTP you fill in your details and choose your services.") : ""}
          {role === "ADMIN" ? tr(" Admin accounts only. Ask an existing admin to add your number.") : ""}
        </Text>
      </View>

      <Controller
        control={control}
        name="mobileNumber"
        render={({ field }) => (
          <View style={styles.field}>
            <Text style={styles.label} nativeID="mobileLabel">{tr("Mobile number")}</Text>
            <View style={[styles.inputRow, focused && styles.inputRowFocused, !!fieldError && styles.inputRowError]}>
              <View style={styles.prefix} accessibilityLabel={tr("India, plus 91")}>
                <View style={styles.flag} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <View style={[styles.flagBand, { backgroundColor: "#FF9933" }]} />
                  <View style={[styles.flagBand, { backgroundColor: "#FFFFFF" }]} />
                  <View style={[styles.flagBand, { backgroundColor: "#138808" }]} />
                </View>
                <Text style={styles.prefixText}>+91</Text>
              </View>
              <TextInput
                accessibilityLabelledBy="mobileLabel"
                accessibilityLabel={tr("Mobile number")}
                style={styles.input}
                placeholder="98765 43210"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                maxLength={10}
                autoFocus
                textContentType="telephoneNumber"
                autoComplete="tel"
                value={field.value}
                onChangeText={(t) => field.onChange(t.replace(/\D/g, ""))}
                onFocus={() => setFocused(true)}
                onBlur={() => { setFocused(false); field.onBlur(); }}
                onSubmitEditing={() => void submit()}
              />
            </View>
            <Text style={[styles.hint, !!fieldError && styles.error]}>{fieldError ?? tr("10-digit Indian mobile number")}</Text>
          </View>
        )}
      />
    </AuthLayout>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { gap: 14 },
  chip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: c.chipBg
  },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: c.chipInk },
  h1: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: c.text },
  lead: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: c.muted },
  field: { gap: 8 },
  label: { fontFamily: fonts.bold, fontSize: 13, color: c.text },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 60,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: c.surface,
    borderWidth: 2,
    borderColor: c.border
  },
  inputRowFocused: { borderColor: c.accent },
  inputRowError: { borderColor: c.danger },
  prefix: {
    height: "100%",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRightWidth: 1,
    borderRightColor: c.border
  },
  flag: { width: 22, height: 15, borderRadius: 3, overflow: "hidden" },
  flagBand: { flex: 1 },
  prefixText: { fontFamily: fonts.bold, fontSize: 17, color: c.text },
  input: {
    flex: 1,
    height: "100%",
    paddingHorizontal: 14,
    fontFamily: fonts.semibold,
    fontSize: 19,
    letterSpacing: 0.6,
    color: c.text
  },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: c.muted },
  error: { fontFamily: fonts.semibold, color: c.danger },
  terms: { textAlign: "center", fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: c.muted }
}));
