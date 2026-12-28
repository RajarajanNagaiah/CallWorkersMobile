// One import per weight: only these five font files go into the app (not all 14 of the family).
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "./api/client";
import { AnimatedSplash } from "./components/AnimatedSplash";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { RootNavigator } from "./navigation/RootNavigator";
import { useAuthStore } from "./store/authStore";
import { useSettingsStore } from "./store/settingsStore";
import { useTheme } from "./theme";
import { installErrorReporting } from "./utils/errorReporting";

// Uncaught errors and crashes go to the admin Error log (installed before anything else runs).
installErrorReporting();

export default function App() {
  // The brand intro stays until the saved session and settings are loaded.
  const authReady = useAuthStore((s) => s.hydrated);
  const settingsReady = useSettingsStore((s) => s.hydrated);
  // A font that fails to load falls back to the system font: never block the app on it.
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold
  });
  const ready = authReady && settingsReady && (fontsLoaded || !!fontError);
  const { colors, dark } = useTheme();

  // Window background behind the screens (no white flash in the dark theme while screens change).
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);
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
        <StatusBar style={dark ? "light" : "dark"} />
        <ErrorBoundary>
          <RootNavigator />
        </ErrorBoundary>
        <AnimatedSplash ready={ready} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
