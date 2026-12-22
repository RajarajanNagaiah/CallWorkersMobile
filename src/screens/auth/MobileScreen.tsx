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
  const { control, handleSubmit, getValues, formState } = useForm<MobileForm>({
    resolver: zodResolver(mobileFormSchema),
    defaultValues: { mobileNumber: "" }
  });

  const send = useMutation<Awaited<ReturnType<typeof sendOtp>>, ApiError, string>({
    mutationFn: (mobile) => sendOtp(role, mobile),
    onSuccess: (res, mobile) =>
      navigation.navigate("Otp", { role, mobileNumber: mobile, developmentOtp: res.developmentOtp ?? null })
  });

  const notRegistered = isWorker && send.error?.status === 404;

  return (
    <Screen>
      <Title>{isWorker ? "Worker login" : "Customer login"}</Title>
      <Subtitle>We will send a 6-digit OTP to your mobile number.</Subtitle>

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

      {send.error && !notRegistered ? <Banner text={send.error.message} tone="error" /> : null}
      {notRegistered ? <Banner text="No worker account with this number. Register first." tone="warning" /> : null}

      <Button title="Send OTP" loading={send.isPending} onPress={handleSubmit((v) => send.mutate(v.mobileNumber))} />

      {isWorker ? (
        <Button
          title={notRegistered ? "Register as a worker" : "New worker? Register"}
          variant={notRegistered ? "secondary" : "link"}
          style={{ marginTop: 12 }}
          onPress={() => navigation.navigate("WorkerRegister", { mobileNumber: getValues("mobileNumber") })}
        />
      ) : null}
    </Screen>
  );
}
