import { zodResolver } from "@hookform/resolvers/zod";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";

import { registerWorker } from "../../api/auth";
import type { ApiError } from "../../api/client";
import type { WorkerRegisterRequest } from "../../api/types";
import { Banner, Button, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import type { AuthStackParamList } from "../../navigation/types";
import { workerRegisterSchema, type WorkerRegisterForm } from "../../utils/validation";

type Props = NativeStackScreenProps<AuthStackParamList, "WorkerRegister">;

export function WorkerRegisterScreen({ navigation, route }: Props) {
  const { control, handleSubmit, formState } = useForm<WorkerRegisterForm>({
    resolver: zodResolver(workerRegisterSchema),
    defaultValues: { fullName: "", mobileNumber: route.params?.mobileNumber ?? "", experienceYears: "", about: "" }
  });

  const register = useMutation<Awaited<ReturnType<typeof registerWorker>>, ApiError, WorkerRegisterRequest>({
    mutationFn: registerWorker,
    onSuccess: (res, req) =>
      navigation.replace("Otp", { role: "WORKER", mobileNumber: req.mobileNumber, developmentOtp: res.developmentOtp ?? null })
  });

  const submit = handleSubmit((v) =>
    register.mutate({
      fullName: v.fullName.trim(),
      mobileNumber: v.mobileNumber.trim(),
      experienceYears: v.experienceYears ? Number(v.experienceYears) : null,
      about: v.about?.trim() ? v.about.trim() : null
    })
  );

  const alreadyRegistered = register.error?.status === 409;
  const fieldError = (name: keyof WorkerRegisterForm) =>
    formState.errors[name]?.message ?? register.error?.fieldErrors[name]?.[0];

  return (
    <Screen>
      <Title>Register as a worker</Title>
      <Subtitle>
        After the OTP you pay the monthly subscription and an admin verifies your profile. Then you can go online and
        receive jobs.
      </Subtitle>

      <Controller
        control={control}
        name="fullName"
        render={({ field }) => (
          <TextField label="Full name" autoCapitalize="words" autoComplete="name" value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("fullName")} />
        )}
      />
      <Controller
        control={control}
        name="mobileNumber"
        render={({ field }) => (
          <TextField label="Mobile number" keyboardType="number-pad" maxLength={10} value={field.value}
            onChangeText={(t) => field.onChange(t.replace(/\D/g, ""))} onBlur={field.onBlur} error={fieldError("mobileNumber")} />
        )}
      />
      <Controller
        control={control}
        name="experienceYears"
        render={({ field }) => (
          <TextField label="Years of experience (optional)" keyboardType="decimal-pad" maxLength={4} value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("experienceYears")} />
        )}
      />
      <Controller
        control={control}
        name="about"
        render={({ field }) => (
          <TextField label="About your work (optional)" multiline numberOfLines={3} maxLength={1000} value={field.value}
            onChangeText={field.onChange} onBlur={field.onBlur} error={fieldError("about")}
            style={{ minHeight: 80, textAlignVertical: "top" }} />
        )}
      />

      {register.error ? <Banner text={register.error.message} tone="error" /> : null}
      <Button title="Register and send OTP" loading={register.isPending} onPress={submit} />
      {alreadyRegistered ? (
        <Button title="Already registered? Log in" variant="secondary" style={{ marginTop: 12 }}
          onPress={() => navigation.replace("Mobile", { role: "WORKER" })} />
      ) : null}
      <Button title="Back to login" variant="link" style={{ marginTop: 8 }} onPress={() => navigation.goBack()} />
    </Screen>
  );
}
