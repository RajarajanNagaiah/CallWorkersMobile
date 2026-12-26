import { DarkTheme, DefaultTheme, NavigationContainer, type Theme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { Loading } from "../components/ui";
import { MobileScreen } from "../screens/auth/MobileScreen";
import { OtpScreen } from "../screens/auth/OtpScreen";
import { RoleSelectScreen } from "../screens/auth/RoleSelectScreen";
import { WorkerRegisterScreen } from "../screens/auth/WorkerRegisterScreen";
import { ServerSettingsScreen } from "../screens/common/ServerSettingsScreen";
import { BookingProgressScreen } from "../screens/customer/BookingProgressScreen";
import { ConfirmLocationScreen } from "../screens/customer/ConfirmLocationScreen";
import { CustomerHomeScreen } from "../screens/customer/CustomerHomeScreen";
import { MapPickerScreen } from "../screens/customer/MapPickerScreen";
import { SelectCategoryScreen } from "../screens/customer/SelectCategoryScreen";
import { AdminHomeScreen } from "../screens/admin/AdminHomeScreen";
import { AdminWorkerScreen } from "../screens/admin/AdminWorkerScreen";
import { MyServicesScreen } from "../screens/worker/MyServicesScreen";
import { WorkerHomeScreen } from "../screens/worker/WorkerHomeScreen";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { HeaderBackButton, ThemeToggle } from "../components/brand";
import { fonts, useTheme } from "../theme";
import { mapsEnabled } from "../config/env";
import { navigationRef, usePushNotifications } from "../notifications/usePushNotifications";
import type { AdminStackParamList, AuthStackParamList, CustomerStackParamList, WorkerStackParamList } from "./types";

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const CustomerStack = createNativeStackNavigator<CustomerStackParamList>();
const WorkerStack = createNativeStackNavigator<WorkerStackParamList>();
const AdminStack = createNativeStackNavigator<AdminStackParamList>();


/** Role-based navigation: no session → login; CUSTOMER → customer app; WORKER → worker app. */
export function RootNavigator() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const session = useAuthStore((s) => s.session);
  const onNavigationReady = usePushNotifications(session?.role ?? null, session?.userId ?? null);
  const { colors, dark } = useTheme();

  const base = dark ? DarkTheme : DefaultTheme;
  const theme: Theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.accent,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      notification: colors.accent
    }
  };
  // Every header: theme colours, the brand font, and the Light / Dark toggle on the right.
  const headerOptions = {
    headerTintColor: colors.text,
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
    headerTitleStyle: { fontFamily: fonts.bold, fontSize: 18, color: colors.text },
    headerRight: () => <ThemeToggle />,
    // A round back button on every screen that can go back (the default thin arrow was hard to see).
    headerLeft: ({ canGoBack }: { canGoBack?: boolean }) => (canGoBack ? <HeaderBackButton /> : null)
  };
  // The redesigned login steps draw their own top bar (back button + toggle).
  const noHeader = { headerShown: false };

  if (!hydrated || !settingsHydrated) return <Loading />;

  return (
    <NavigationContainer ref={navigationRef} theme={theme} onReady={() => onNavigationReady()}>
      {!session ? (
        <AuthStack.Navigator screenOptions={headerOptions}>
          <AuthStack.Screen name="RoleSelect" component={RoleSelectScreen} options={{ title: "MaasilV", ...noHeader }} />
          <AuthStack.Screen name="Mobile" component={MobileScreen} options={{ title: "Login", ...noHeader }} />
          <AuthStack.Screen name="Otp" component={OtpScreen} options={{ title: "Verify OTP", ...noHeader }} />
          <AuthStack.Screen name="WorkerRegister" component={WorkerRegisterScreen} options={{ title: "Worker registration" }} />
          <AuthStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </AuthStack.Navigator>
      ) : session.role === "CUSTOMER" ? (
        <CustomerStack.Navigator screenOptions={headerOptions}>
          <CustomerStack.Screen name="CustomerHome" component={CustomerHomeScreen} options={{ title: "MaasilV", ...noHeader }} />
          <CustomerStack.Screen name="SelectCategory" component={SelectCategoryScreen} options={{ title: "Choose a service" }} />
          <CustomerStack.Screen name="ConfirmLocation" component={ConfirmLocationScreen} options={{ title: "Service location" }} />
          {mapsEnabled ? (
            <CustomerStack.Screen name="MapPicker" component={MapPickerScreen} options={{ title: "Choose on map" }} />
          ) : null}
          <CustomerStack.Screen
            name="BookingProgress"
            component={BookingProgressScreen}
            // Leaving with the back gesture is fine: the search continues on the server and Home shows it again.
            options={{ title: "Your booking" }}
          />
          <CustomerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </CustomerStack.Navigator>
      ) : session.role === "ADMIN" ? (
        <AdminStack.Navigator screenOptions={headerOptions}>
          <AdminStack.Screen name="AdminHome" component={AdminHomeScreen} options={{ title: "MaasilV – Admin", ...noHeader }} />
          <AdminStack.Screen name="AdminWorker" component={AdminWorkerScreen} options={{ title: "Worker" }} />
          <AdminStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </AdminStack.Navigator>
      ) : (
        <WorkerStack.Navigator screenOptions={headerOptions}>
          <WorkerStack.Screen name="WorkerHome" component={WorkerHomeScreen} options={{ title: "MaasilV – Worker", ...noHeader }} />
          <WorkerStack.Screen name="MyServices" component={MyServicesScreen} options={{ title: "My services" }} />
          <WorkerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </WorkerStack.Navigator>
      )}
    </NavigationContainer>
  );
}
