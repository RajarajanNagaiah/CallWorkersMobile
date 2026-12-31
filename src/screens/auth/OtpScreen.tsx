import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text, TextInput, View, type TextInputInstance } from "react-native";

import { sendOtp, verifyOtp } from "../../api/auth";
import type { ApiError } from "../../api/client";
import { isNewWorker, type AuthResponse, type WorkerNewUserResponse } from "../../api/types";
import { Icon, StepBars } from "../../components/brand";
import { Banner, Button } from "../../components/ui";
import { isProductionBuild } from "../../config/env";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { fonts, makeStyles, useTheme } from "../../theme";
import { otpFormSchema, type OtpForm } from "../../utils/validation";
import { AuthLayout } from "./AuthLayout";
import { tr } from "../../i18n";

type Props = NativeStackScreenProps<AuthStackParamList, "Otp">;

const RESEND_SECONDS = 30;
const OTP_LENGTH = 6;

const formatMobile = (m: string) => (m.length === 10 ? `${m.slice(0, 5)} ${m.slice(5)}` : m);
const formatSeconds = (s: number) => `0:${String(s).padStart(2, "0")}`;

export function OtpScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { role, mobileNumber } = route.params;
  const [devOtp, setDevOtp] = useState(route.params.developmentOtp ?? null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
  const [focused, setFocused] = useState(true);
  const inputRef = useRef<TextInputInstance>(null);
  const signIn = useAuthStore((s) => s.signIn);
  const { control, handleSubmit, setValue, formState } = useForm<OtpForm>({
    resolver: zodResolver(otpFormSchema),
    defaultValues: { otp: "" }
  });

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  const verify = useMutation<AuthResponse | WorkerNewUserResponse, ApiError, string>({
    mutationFn: (otp) => verifyOtp(role, mobileNumber, otp),
    onSuccess: (res) => {
      // New worker number: show the registration form (OTP-first registration).
      if (isNewWorker(res)) {
        navigation.replace("WorkerRegister", { mobileNumber: res.mobileNumber, registrationToken: res.registrationToken });
        return;
      }
      // The navigator switches to the customer / worker app as soon as the session is stored.
      signIn(res, role);
    }
  });

  const resend = useMutation<Awaited<ReturnType<typeof sendOtp>>, ApiError>({
    mutationFn: () => sendOtp(role, mobileNumber),
    onSuccess: (res) => {
      setSecondsLeft(RESEND_SECONDS);
      setDevOtp(res.developmentOtp ?? null);
      setValue("otp", "");
    }
  });

  const submit = handleSubmit((v) => verify.mutate(v.otp));
  const suspended = verify.error?.code === "ACCOUNT_SUSPENDED";
  const suspendReason = (verify.error?.data as { reason?: string } | null)?.reason;

  return (
    <AuthLayout
      rings
      onBack={() => navigation.goBack()}
      footer={
        <>
          {verify.error ? (
            <Banner
              tone="error"
              text={suspended ? `Your account is suspended.${suspendReason ? ` Reason: ${suspendReason}` : ""}` : verify.error.message}
            />
          ) : null}
          {resend.error ? <Banner text={resend.error.message} tone="error" /> : null}
          <Button title={tr("Verify & continue")} loading={verify.isPending} onPress={() => void submit()} />
        </>
      }
    >
      <View style={styles.intro}>
        <StepBars step={2} total={2} />
        <Text style={styles.h1} accessibilityRole="header">{tr("Enter the")}{"\n"}{tr("6-digit OTP")}</Text>
        <View style={styles.sentRow}>
          <Text style={styles.lead}>
            {tr("Sent to")}{" "}<Text style={styles.strong}>+91 {formatMobile(mobileNumber)}</Text>
          </Text>
          <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} hitSlop={8} style={styles.changeBtn}>
            <Text style={styles.change}>{tr("Change")}</Text>
          </Pressable>
        </View>
      </View>

      {devOtp && !isProductionBuild ? (
        <Pressable accessibilityRole="button" onPress={() => setValue("otp", devOtp, { shouldValidate: true })}>
          <Banner text={`Development OTP: ${devOtp} (tap to fill)`} tone="info" />
        </Pressable>
      ) : null}

      <Controller
        control={control}
        name="otp"
        render={({ field }) => {
          const digits = field.value.split("");
          const activeIndex = Math.min(digits.length, OTP_LENGTH - 1);
          return (
            <View>
              {/* One real input (keeps SMS autofill and paste); the six boxes only show its digits. */}
              <Pressable style={styles.boxes} onPress={() => inputRef.current?.focus()} accessible={false}>
                {Array.from({ length: OTP_LENGTH }, (_, i) => {
                  const filled = i < digits.length;
                  const active = focused && i === activeIndex && digits.length < OTP_LENGTH;
                  return (
                    <View key={i} style={[styles.box, filled && styles.boxFilled, active && styles.boxActive]}>
                      <Text style={styles.boxText}>{digits[i] ?? ""}</Text>
                    </View>
                  );
                })}
              </Pressable>
              <TextInput
                ref={inputRef}
                accessibilityLabel={tr("6-digit OTP")}
                style={styles.hiddenInput}
                keyboardType="number-pad"
                maxLength={OTP_LENGTH}
                autoFocus
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                caretHidden
                value={field.value}
                onChangeText={(t) => {
                  const code = t.replace(/\D/g, "");
                  field.onChange(code);
                  // All six digits (typed, pasted or filled from the SMS): check at once, no extra tap.
                  if (code.length === OTP_LENGTH && code !== field.value && !verify.isPending) setTimeout(() => void submit(), 0);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => { setFocused(false); field.onBlur(); }}
                onSubmitEditing={() => void submit()}
              />
              {formState.errors.otp ? <Text style={styles.error}>{formState.errors.otp.message}</Text> : null}
            </View>
          );
        }}
      />

      <View style={styles.resendRow}>
        <Icon name="clock" size={20} color={colors.muted} />
        {secondsLeft > 0 ? (
          <Text style={styles.resendText}>
            {tr("Didn’t get it? Resend in")}{" "}<Text style={styles.strong}>{formatSeconds(secondsLeft)}</Text>
          </Text>
        ) : (
          <View style={styles.resendNow}>
            <Text style={styles.resendText}>{tr("Didn’t get it?")}</Text>
            <Button title={tr("Resend OTP")} variant="link" loading={resend.isPending} onPress={() => resend.mutate()} style={styles.resendBtn} />
          </View>
        )}
      </View>
    </AuthLayout>
  );
}

const useStyles = makeStyles((c) => ({
  intro: { gap: 14 },
  h1: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 34, letterSpacing: -0.8, color: c.text },
  sentRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 8 },
  lead: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22, color: c.muted },
  strong: { fontFamily: fonts.bold, color: c.text },
  changeBtn: { minHeight: 32, justifyContent: "center" },
  change: { fontFamily: fonts.bold, fontSize: 15, color: c.link },
  boxes: { flexDirection: "row", gap: 8 },
  box: {
    flex: 1,
    height: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.surface,
    alignItems: "center",
    justifyContent: "center"
  },
  boxFilled: { borderWidth: 2, borderColor: c.text },
  boxActive: { borderWidth: 2, borderColor: c.accent },
  boxText: { fontFamily: fonts.extrabold, fontSize: 24, color: c.text },
  hiddenInput: { position: "absolute", left: 0, right: 0, top: 0, height: 60, opacity: 0.02, color: "transparent" },
  error: { fontFamily: fonts.semibold, fontSize: 13, color: c.danger, marginTop: 8 },
  resendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: c.surfaceAlt,
    borderWidth: 1,
    borderColor: c.border
  },
  resendNow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  resendText: { fontFamily: fonts.regular, fontSize: 14, color: c.muted },
  resendBtn: { minHeight: 36, paddingVertical: 0 }
}));
