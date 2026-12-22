import { NavigationContainer, DefaultTheme } from "@react-navigation/native";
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
import { WorkerHomeScreen } from "../screens/worker/WorkerHomeScreen";
import { useAuthStore } from "../store/authStore";
import { useSettingsStore } from "../store/settingsStore";
import { colors } from "../theme";
import { mapsEnabled } from "../config/env";
import type { AuthStackParamList, CustomerStackParamList, WorkerStackParamList } from "./types";

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const CustomerStack = createNativeStackNavigator<CustomerStackParamList>();
const WorkerStack = createNativeStackNavigator<WorkerStackParamList>();

const theme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, primary: colors.primary, background: colors.background } };
const headerOptions = { headerTintColor: colors.primaryDark, headerTitleStyle: { fontWeight: "600" as const } };

/** Role-based navigation: no session → login; CUSTOMER → customer app; WORKER → worker app. */
export function RootNavigator() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const session = useAuthStore((s) => s.session);

  if (!hydrated || !settingsHydrated) return <Loading />;

  return (
    <NavigationContainer theme={theme}>
      {!session ? (
        <AuthStack.Navigator screenOptions={headerOptions}>
          <AuthStack.Screen name="RoleSelect" component={RoleSelectScreen} options={{ title: "CallWorkers" }} />
          <AuthStack.Screen name="Mobile" component={MobileScreen} options={{ title: "Login" }} />
          <AuthStack.Screen name="Otp" component={OtpScreen} options={{ title: "Verify OTP" }} />
          <AuthStack.Screen name="WorkerRegister" component={WorkerRegisterScreen} options={{ title: "Worker registration" }} />
          <AuthStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </AuthStack.Navigator>
      ) : session.role === "CUSTOMER" ? (
        <CustomerStack.Navigator screenOptions={headerOptions}>
          <CustomerStack.Screen name="CustomerHome" component={CustomerHomeScreen} options={{ title: "CallWorkers" }} />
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
      ) : (
        <WorkerStack.Navigator screenOptions={headerOptions}>
          <WorkerStack.Screen name="WorkerHome" component={WorkerHomeScreen} options={{ title: "CallWorkers – Worker" }} />
          <WorkerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </WorkerStack.Navigator>
      )}
    </NavigationContainer>
  );
}
