import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, StyleSheet, Text } from "react-native";

import { sendOtp, verifyOtp } from "../../api/auth";
import type { ApiError } from "../../api/client";
import { isNewWorker, type AuthResponse, type WorkerNewUserResponse } from "../../api/types";
import { Banner, Button, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { isProductionBuild } from "../../config/env";
import type { AuthStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { colors, spacing } from "../../theme";
import { otpFormSchema, type OtpForm } from "../../utils/validation";

type Props = NativeStackScreenProps<AuthStackParamList, "Otp">;

const RESEND_SECONDS = 30;

export function OtpScreen({ navigation, route }: Props) {
  const { role, mobileNumber } = route.params;
  const [devOtp, setDevOtp] = useState(route.params.developmentOtp ?? null);
  const [secondsLeft, setSecondsLeft] = useState(RESEND_SECONDS);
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

  const suspended = verify.error?.code === "ACCOUNT_SUSPENDED";
  const suspendReason = (verify.error?.data as { reason?: string } | null)?.reason;

  return (
    <Screen>
      <Title>Enter OTP</Title>
      <Subtitle>Sent to +91 {mobileNumber}. It is valid for a few minutes.</Subtitle>

      {devOtp && !isProductionBuild ? (
        <Pressable accessibilityRole="button" onPress={() => setValue("otp", devOtp, { shouldValidate: true })}>
          <Banner text={`Development OTP: ${devOtp} (tap to fill)`} tone="info" />
        </Pressable>
      ) : null}

      <Controller
        control={control}
        name="otp"
        render={({ field }) => (
          <TextField
            label="6-digit OTP"
            placeholder="••••••"
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
            textContentType="oneTimeCode"
            autoComplete="sms-otp"
            style={styles.otp}
            value={field.value}
            onChangeText={(t) => field.onChange(t.replace(/\D/g, ""))}
            onBlur={field.onBlur}
            error={formState.errors.otp?.message}
            onSubmitEditing={() => void handleSubmit((v) => verify.mutate(v.otp))()}
          />
        )}
      />

      {verify.error ? (
        <Banner
          tone="error"
          text={suspended ? `Your account is suspended.${suspendReason ? ` Reason: ${suspendReason}` : ""}` : verify.error.message}
        />
      ) : null}
      {resend.error ? <Banner text={resend.error.message} tone="error" /> : null}

      <Button title="Verify and continue" loading={verify.isPending} onPress={handleSubmit((v) => verify.mutate(v.otp))} />

      <Text style={styles.resendText}>
        {secondsLeft > 0 ? `Resend OTP in ${secondsLeft} s` : "Didn't get the OTP?"}
      </Text>
      <Button
        title="Resend OTP"
        variant="link"
        disabled={secondsLeft > 0}
        loading={resend.isPending}
        onPress={() => resend.mutate()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  otp: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
  resendText: { textAlign: "center", color: colors.muted, marginTop: spacing.lg }
});
