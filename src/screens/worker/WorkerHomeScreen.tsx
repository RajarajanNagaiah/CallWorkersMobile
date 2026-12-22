import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

import type { ApiError } from "../../api/client";
import { devMockPay, getWorkerAccess, getWorkerProfile } from "../../api/profile";
import type { WorkerAccess, WorkerProfile } from "../../api/types";
import { Banner, Button, Card, Loading, Subtitle, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { isProductionBuild } from "../../config/env";
import type { WorkerStackParamList } from "../../navigation/types";
import { useAuthStore } from "../../store/authStore";

type Props = NativeStackScreenProps<WorkerStackParamList, "WorkerHome">;

/**
 * Worker start screen: what the worker may do now (GET /api/workers/subscription/access – the same rules the API
 * enforces). Online/Offline and invitations arrive in Module 3, real payment in Module 6.
 */
export function WorkerHomeScreen(_: Props) {
  const queryClient = useQueryClient();
  const signOut = useAuthStore((s) => s.signOut);
  const setWorkerAccess = useAuthStore((s) => s.setWorkerAccess);

  const access = useQuery<WorkerAccess, ApiError>({ queryKey: ["worker", "access"], queryFn: getWorkerAccess });
  const profile = useQuery<WorkerProfile, ApiError>({ queryKey: ["worker", "profile"], queryFn: getWorkerProfile });

  useEffect(() => {
    if (access.data) setWorkerAccess(access.data);
  }, [access.data, setWorkerAccess]);

  const pay = useMutation<unknown, ApiError>({
    mutationFn: devMockPay,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["worker"] })
  });

  if (access.isPending) return <Loading text="Checking your account…" />;
  const a = access.data;
  const refreshing = access.isRefetching || profile.isRefetching;

  return (
    <Screen refreshing={refreshing} onRefresh={() => { access.refetch(); profile.refetch(); }}>
      <Title>Hello{profile.data?.fullName ? `, ${profile.data.fullName}` : ""}</Title>
      <Subtitle>+91 {profile.data?.mobileNumber ?? useAuthStore.getState().session?.mobileNumber}</Subtitle>

      {access.error ? <Banner tone="error" text={access.error.message} /> : null}

      {a ? (
        <Card>
          <Title>{stepTitle(a.nextStep)}</Title>
          <Subtitle>{a.message}</Subtitle>
          <Banner
            tone={a.paymentRequired ? "warning" : "success"}
            text={
              a.paymentRequired
                ? `Subscription ${a.subscriptionStatus.toLowerCase()}: pay ₹${a.amount} to continue.`
                : `Subscription active until ${a.expiryDate ?? "—"}.`
            }
          />
          <Banner
            tone={a.isApproved ? "success" : a.verificationStatus === "REJECTED" ? "error" : "info"}
            text={
              a.isApproved
                ? "Profile verified by admin."
                : a.verificationStatus === "REJECTED"
                  ? `Profile rejected${a.rejectionReason ? `: ${a.rejectionReason}` : ""}.`
                  : "Waiting for admin verification."
            }
          />

          {a.paymentRequired ? (
            isProductionBuild ? (
              <Button title={`Pay ₹${a.amount} (Module 6)`} disabled onPress={() => undefined} />
            ) : (
              <>
                <Button title={`Pay ₹${a.amount} – development (simulated)`} loading={pay.isPending} onPress={() => pay.mutate()} />
                {pay.error ? <Banner tone="error" text={pay.error.message} /> : null}
              </>
            )
          ) : null}

          {a.nextStep === "READY" ? (
            <Button title="Go online (Module 3)" disabled onPress={() => undefined} />
          ) : null}
        </Card>
      ) : null}

      <Button title="Log out" variant="secondary" onPress={() => signOut()} />
    </Screen>
  );
}

function stepTitle(step: string) {
  switch (step) {
    case "PAY_SUBSCRIPTION":
      return "Pay your subscription";
    case "AWAIT_APPROVAL":
      return "Waiting for approval";
    case "READY":
      return "You are ready for jobs";
    default:
      return "Your account";
  }
}
