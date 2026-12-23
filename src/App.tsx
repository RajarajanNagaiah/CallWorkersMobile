import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "./api/client";
import { AnimatedSplash } from "./components/AnimatedSplash";
import { RootNavigator } from "./navigation/RootNavigator";
import { useAuthStore } from "./store/authStore";
import { useSettingsStore } from "./store/settingsStore";

export default function App() {
  // The brand intro stays until the saved session and settings are loaded.
  const authReady = useAuthStore((s) => s.hydrated);
  const settingsReady = useSettingsStore((s) => s.hydrated);
  const ready = authReady && settingsReady;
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
        <AnimatedSplash ready={ready} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
