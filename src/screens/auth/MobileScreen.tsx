import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";

import { sendOtp } from "../../api/auth";
import type { ApiError } from "../../api/client";
import { Banner, Button, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { AuthStackParamList } from "../../navigation/types";
import { mobileFormSchema, type MobileForm } from "../../utils/validation";

type Props = NativeStackScreenProps<AuthStackParamList, "Mobile">;

export function MobileScreen({ navigation, route }: Props) {
  const { role } = route.params;
  const isWorker = role === "WORKER";
  const { control, handleSubmit, formState } = useForm<MobileForm>({
    resolver: zodResolver(mobileFormSchema),
    defaultValues: { mobileNumber: "" }
  });

  const send = useMutation<Awaited<ReturnType<typeof sendOtp>>, ApiError, string>({
    mutationFn: (mobile) => sendOtp(role, mobile),
    onSuccess: (res, mobile) =>
      navigation.navigate("Otp", { role, mobileNumber: mobile, developmentOtp: res.developmentOtp ?? null })
  });

  return (
    <Screen>
      <Title>{isWorker ? "Worker login" : role === "ADMIN" ? "Admin login" : "Customer login"}</Title>
      <Subtitle>
        We will send a 6-digit OTP to your mobile number.
        {isWorker ? " New worker? Enter your number – after the OTP you fill in your details and choose your services." : ""}
        {role === "ADMIN" ? " Admin accounts only. Ask an existing admin to add your number." : ""}
      </Subtitle>

      <Controller
        control={control}
        name="mobileNumber"
        render={({ field }) => (
          <TextField
            label="Mobile number"
            placeholder="10-digit mobile number"
            keyboardType="number-pad"
            maxLength={10}
            autoFocus
            textContentType="telephoneNumber"
            autoComplete="tel"
            value={field.value}
            onChangeText={(t) => field.onChange(t.replace(/\D/g, ""))}
            onBlur={field.onBlur}
            error={formState.errors.mobileNumber?.message}
            onSubmitEditing={() => void handleSubmit((v) => send.mutate(v.mobileNumber))()}
          />
        )}
      />

      {send.error ? <Banner text={send.error.message} tone="error" /> : null}

      <Button title="Send OTP" loading={send.isPending} onPress={handleSubmit((v) => send.mutate(v.mobileNumber))} />
    </Screen>
  );
}
