// One import per weight: only these five font files go into the app (not all 14 of the family).
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
// Tamil fonts for the ⚙ menu "Font" choice (Tamil + Latin letters).
import { NotoSansTamil_400Regular } from "@expo-google-fonts/noto-sans-tamil/400Regular";
import { NotoSansTamil_500Medium } from "@expo-google-fonts/noto-sans-tamil/500Medium";
import { NotoSansTamil_600SemiBold } from "@expo-google-fonts/noto-sans-tamil/600SemiBold";
import { NotoSansTamil_700Bold } from "@expo-google-fonts/noto-sans-tamil/700Bold";
import { NotoSansTamil_800ExtraBold } from "@expo-google-fonts/noto-sans-tamil/800ExtraBold";
import { HindMadurai_400Regular } from "@expo-google-fonts/hind-madurai/400Regular";
import { HindMadurai_500Medium } from "@expo-google-fonts/hind-madurai/500Medium";
import { HindMadurai_600SemiBold } from "@expo-google-fonts/hind-madurai/600SemiBold";
import { HindMadurai_700Bold } from "@expo-google-fonts/hind-madurai/700Bold";
import { BalooThambi2_400Regular } from "@expo-google-fonts/baloo-thambi-2/400Regular";
import { BalooThambi2_500Medium } from "@expo-google-fonts/baloo-thambi-2/500Medium";
import { BalooThambi2_600SemiBold } from "@expo-google-fonts/baloo-thambi-2/600SemiBold";
import { BalooThambi2_700Bold } from "@expo-google-fonts/baloo-thambi-2/700Bold";
import { BalooThambi2_800ExtraBold } from "@expo-google-fonts/baloo-thambi-2/800ExtraBold";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "./api/client";
import { AnimatedSplash } from "./components/AnimatedSplash";
import { ChangeConfirmHost } from "./admin/ChangeConfirmHost";
import { FirstLanguage } from "./components/FirstLanguage";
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
  const languageChosen = useSettingsStore((s) => s.languageChosen);
  // A font that fails to load falls back to the system font: never block the app on it.
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    NotoSansTamil_400Regular,
    NotoSansTamil_500Medium,
    NotoSansTamil_600SemiBold,
    NotoSansTamil_700Bold,
    NotoSansTamil_800ExtraBold,
    HindMadurai_400Regular,
    HindMadurai_500Medium,
    HindMadurai_600SemiBold,
    HindMadurai_700Bold,
    BalooThambi2_400Regular,
    BalooThambi2_500Medium,
    BalooThambi2_600SemiBold,
    BalooThambi2_700Bold,
    BalooThambi2_800ExtraBold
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
          <ChangeConfirmHost />
          {settingsReady && !languageChosen ? <FirstLanguage /> : null}
        </ErrorBoundary>
        <AnimatedSplash ready={ready} />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
