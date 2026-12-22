import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "./api/client";
import { RootNavigator } from "./navigation/RootNavigator";

export default function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            // Retry only network / server errors, never 4xx (validation, 401, 403, 404, 409).
            retry: (count, error) =>
              count < 2 && !(error instanceof ApiError && error.status !== null && error.status < 500)
          },
          mutations: { retry: false }
        }
      })
  );

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        <RootNavigator />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
