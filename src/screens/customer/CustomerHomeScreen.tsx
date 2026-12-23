import { zodResolver } from "@hookform/resolvers/zod";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { Controller, useForm } from "react-hook-form";

import { getActiveBooking } from "../../api/bookings";
import type { ApiError } from "../../api/client";
import { getCustomerProfile, updateCustomerName } from "../../api/profile";
import type { Booking, CustomerProfile } from "../../api/types";
import { PushStatusBanner } from "../../components/PushStatusBanner";
import { Banner, Button, Card, Loading, Subtitle, TextField, Title } from "../../components/ui";
import { unregisterForPush } from "../../notifications/push";
import { Screen } from "../../components/Screen";
import type { CustomerStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";
import { useBookingDraft } from "../../store/bookingDraftStore";
import { nameFormSchema, type NameForm } from "../../utils/validation";

type Props = NativeStackScreenProps<CustomerStackParamList, "CustomerHome">;

export function CustomerHomeScreen({ navigation }: Props) {
  const signOut = useAuthStore((s) => s.signOut);
  const profile = useQuery<CustomerProfile, ApiError>({ queryKey: ["customer", "profile"], queryFn: getCustomerProfile });
  // A search or job that is still running (app restart, came back from another screen).
  const active = useQuery<Booking | null, ApiError>({ queryKey: ["booking", "active"], queryFn: getActiveBooking });
  const refetchActive = active.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchActive();
    }, [refetchActive])
  );

  const startFind = () => {
    useBookingDraft.getState().reset();
    navigation.navigate("SelectCategory");
  };

  if (profile.isPending) return <Loading text="Loading your profile…" />;

  return (
    <Screen
      refreshing={profile.isRefetching}
      onRefresh={() => {
        void profile.refetch();
        void active.refetch();
      }}
    >
      <Title>Hello{profile.data?.fullName ? `, ${profile.data.fullName}` : ""}</Title>
      <Subtitle>+91 {profile.data?.mobileNumber}</Subtitle>

      {profile.error ? <Banner tone="error" text={profile.error.message} /> : null}
      {profile.data && !profile.data.fullName ? <NameCard /> : null}

      {active.data ? (
        <Card>
          <Title>{active.data.status === "SEARCHING" ? "Finding a worker…" : "Worker assigned"}</Title>
          <Subtitle>
            Booking #{active.data.bookingId} · {active.data.categoryName}
          </Subtitle>
          <Button
            title="Open booking"
            onPress={() => navigation.navigate("BookingProgress", { bookingId: active.data!.bookingId })}
          />
        </Card>
      ) : (
        <Card>
          <Title>Need a worker?</Title>
          <Subtitle>Choose a service and confirm your location – we find the nearest available worker.</Subtitle>
          <Button title="Find Worker" onPress={startFind} loading={active.isPending} />
        </Card>
      )}
      {active.error ? <Banner tone="warning" text={active.error.message} /> : null}

      <PushStatusBanner />
      <Button
        title="Log out"
        variant="secondary"
        onPress={() => void unregisterForPush().finally(() => signOut())}
      />
    </Screen>
  );
}

function NameCard() {
  const queryClient = useQueryClient();
  const { control, handleSubmit, formState } = useForm<NameForm>({ resolver: zodResolver(nameFormSchema), defaultValues: { fullName: "" } });
  const save = useMutation<CustomerProfile, ApiError, string>({
    mutationFn: updateCustomerName,
    onSuccess: (p) => queryClient.setQueryData(["customer", "profile"], p)
  });

  return (
    <Card>
      <Subtitle>What should the worker call you?</Subtitle>
      <Controller
        control={control}
        name="fullName"
        render={({ field }) => (
          <TextField label="Your name" autoCapitalize="words" value={field.value} onChangeText={field.onChange}
            onBlur={field.onBlur} error={formState.errors.fullName?.message ?? save.error?.message} />
        )}
      />
      <Button title="Save name" loading={save.isPending} onPress={handleSubmit((v) => save.mutate(v.fullName.trim()))} />
    </Card>
  );
}
