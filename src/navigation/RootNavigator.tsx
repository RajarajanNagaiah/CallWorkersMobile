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
import { AdminActivityScreen } from "../screens/admin/AdminActivityScreen";
import { AdminErrorScreen } from "../screens/admin/AdminErrorScreen";
import { AdminErrorsScreen } from "../screens/admin/AdminErrorsScreen";
import { AdminPerformanceScreen } from "../screens/admin/AdminPerformanceScreen";
import { AdminBookingsScreen } from "../screens/admin/AdminBookingsScreen";
import { AdminCustomerScreen } from "../screens/admin/AdminCustomerScreen";
import { AdminCustomersScreen } from "../screens/admin/AdminCustomersScreen";
import { AdminDashScreen } from "../screens/admin/AdminDashScreen";
import { AdminDispatchScreen } from "../screens/admin/AdminDispatchScreen";
import { AdminMoneyScreen } from "../screens/admin/AdminMoneyScreen";
import { AdminMoreScreen } from "../screens/admin/AdminMoreScreen";
import { AdminRatingsScreen } from "../screens/admin/AdminRatingsScreen";
import { AdminSafetyScreen } from "../screens/admin/AdminSafetyScreen";
import { AdminSosScreen } from "../screens/admin/AdminSosScreen";
import { AdminCategoriesScreen } from "../screens/admin/AdminCategoriesScreen";
import { AdminDispatchSettingsScreen } from "../screens/admin/AdminDispatchSettingsScreen";
import { AdminJobPricingScreen } from "../screens/admin/AdminJobPricingScreen";
import { AdminFeesScreen } from "../screens/admin/AdminFeesScreen";
import { AdminUsersScreen } from "../screens/admin/AdminUsersScreen";
import { AdminAreasScreen } from "../screens/admin/AdminAreasScreen";
import { AdminLiveMapScreen } from "../screens/admin/AdminLiveMapScreen";
import { AdminPaymentsScreen } from "../screens/admin/AdminPaymentsScreen";
import { WorkerPaymentsScreen } from "../screens/worker/WorkerPaymentsScreen";
import { AdminStrikesScreen } from "../screens/admin/AdminStrikesScreen";
import { WorkerProfileScreen } from "../screens/worker/WorkerProfileScreen";
import { MyPricesScreen } from "../screens/worker/MyPricesScreen";
import { MyServicesScreen } from "../screens/worker/MyServicesScreen";
import { JobHistoryScreen } from "../screens/worker/JobHistoryScreen";
import { MyBookingsScreen } from "../screens/customer/MyBookingsScreen";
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
          <CustomerStack.Screen name="MyBookings" component={MyBookingsScreen} options={{ title: "My bookings" }} />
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
        <AdminStack.Navigator screenOptions={headerOptions} initialRouteName="AdminDash">
          {/* Phase 15: the five tab screens replace each other without animation (AdminTabBar). */}
          <AdminStack.Screen name="AdminDash" component={AdminDashScreen} options={{ title: "Dashboard", ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminHome" component={AdminHomeScreen} options={{ title: "Workers", ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminCustomers" component={AdminCustomersScreen} options={{ title: "Customers", ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminMoney" component={AdminMoneyScreen} options={{ title: "Money", ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminMore" component={AdminMoreScreen} options={{ title: "More", ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminWorker" component={AdminWorkerScreen} options={{ title: "Worker" }} />
          <AdminStack.Screen name="AdminCustomer" component={AdminCustomerScreen} options={{ title: "Customer" }} />
          <AdminStack.Screen name="AdminDispatch" component={AdminDispatchScreen} options={({ route }) => ({ title: `Booking #${route.params.bookingId}` })} />
          <AdminStack.Screen name="AdminBookings" component={AdminBookingsScreen} options={{ title: "All bookings" }} />
          <AdminStack.Screen name="AdminRatings" component={AdminRatingsScreen} options={{ title: "Ratings & reviews" }} />
          <AdminStack.Screen name="AdminActivity" component={AdminActivityScreen} options={{ title: "Activity log" }} />
          <AdminStack.Screen name="AdminErrors" component={AdminErrorsScreen} options={{ title: "Error log" }} />
          <AdminStack.Screen name="AdminPerformance" component={AdminPerformanceScreen} options={{ title: "API speed" }} />
          <AdminStack.Screen name="AdminError" component={AdminErrorScreen} options={{ title: "Error" }} />
          <AdminStack.Screen name="AdminSafety" component={AdminSafetyScreen} options={{ title: "SOS alerts" }} />
          <AdminStack.Screen name="AdminSos" component={AdminSosScreen} options={({ route }) => ({ title: `SOS #${route.params.incidentId}` })} />
          <AdminStack.Screen name="AdminDispatchSettings" component={AdminDispatchSettingsScreen} options={{ title: "Dispatch settings" }} />
          <AdminStack.Screen name="AdminJobPricing" component={AdminJobPricingScreen} options={{ title: "Job details & pricing" }} />
          <AdminStack.Screen name="AdminCategories" component={AdminCategoriesScreen} options={{ title: "Service categories" }} />
          <AdminStack.Screen name="AdminFees" component={AdminFeesScreen} options={{ title: "Fees" }} />
          <AdminStack.Screen name="AdminAdmins" component={AdminUsersScreen} options={{ title: "Admin users" }} />
          <AdminStack.Screen name="AdminPayments" component={AdminPaymentsScreen} options={{ title: "Job payments" }} />
          <AdminStack.Screen name="AdminAreas" component={AdminAreasScreen} options={{ title: "Launch areas" }} />
          <AdminStack.Screen name="AdminLiveMap" component={AdminLiveMapScreen} options={{ title: "Live map" }} />
          <AdminStack.Screen name="AdminStrikes" component={AdminStrikesScreen} options={{ title: "Strikes & reports" }} />
          <AdminStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </AdminStack.Navigator>
      ) : (
        <WorkerStack.Navigator screenOptions={headerOptions}>
          <WorkerStack.Screen name="WorkerHome" component={WorkerHomeScreen} options={{ title: "MaasilV – Worker", ...noHeader }} />
          <WorkerStack.Screen name="MyServices" component={MyServicesScreen} options={{ title: "My services" }} />
          <WorkerStack.Screen name="MyPrices" component={MyPricesScreen} options={{ title: "My prices" }} />
          <WorkerStack.Screen name="JobHistory" component={JobHistoryScreen} options={{ title: "Job history" }} />
          <WorkerStack.Screen name="WorkerProfile" component={WorkerProfileScreen} options={{ title: "My profile" }} />
          <WorkerStack.Screen name="WorkerPayments" component={WorkerPaymentsScreen} options={{ title: "Payments & UPI" }} />
          <WorkerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: "Server settings" }} />
        </WorkerStack.Navigator>
      )}
    </NavigationContainer>
  );
}
