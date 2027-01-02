import { DarkTheme, DefaultTheme, NavigationContainer, type NavigationState, type Theme } from "@react-navigation/native";
import { tr } from "../i18n";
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
import { AdminTrackBookingScreen } from "../screens/admin/AdminTrackBookingScreen";
import { AdminTrackReportScreen } from "../screens/admin/AdminTrackReportScreen";
import { AdminErrorScreen } from "../screens/admin/AdminErrorScreen";
import { AdminErrorsScreen } from "../screens/admin/AdminErrorsScreen";
import { AdminPerformanceScreen } from "../screens/admin/AdminPerformanceScreen";
import { AdminBookingsScreen } from "../screens/admin/AdminBookingsScreen";
import { AdminCustomerScreen } from "../screens/admin/AdminCustomerScreen";
import { AdminCustomersScreen } from "../screens/admin/AdminCustomersScreen";
import { AdminDashScreen } from "../screens/admin/AdminDashScreen";
import { AdminDispatchScreen } from "../screens/admin/AdminDispatchScreen";
import { AdminMoneyScreen } from "../screens/admin/AdminMoneyScreen";
import { AdminReportScreen } from "../screens/admin/AdminReportScreen";
import { AdminReportsScreen } from "../screens/admin/AdminReportsScreen";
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
import { AdminChangeLogScreen } from "../screens/admin/AdminChangeLogScreen";
import { AdminDailyScreen } from "../screens/admin/AdminDailyScreen";
import { AdminScheduleSettingsScreen } from "../screens/admin/AdminScheduleSettingsScreen";
import { AdminIncomeScreen, AdminPlanFunnelScreen, AdminPlanUpcomingScreen } from "../screens/admin/AdminPlanScreens";
import { AdminScheduleDetailScreen, AdminSchedulesScreen } from "../screens/admin/AdminSchedulesScreen";
import { WorkerEarningsScreen } from "../screens/worker/WorkerEarningsScreen";
import { WorkerAlertsScreen } from "../screens/worker/WorkerAlertsScreen";
import { AdminPaymentsScreen } from "../screens/admin/AdminPaymentsScreen";
import { WorkerPaymentsScreen } from "../screens/worker/WorkerPaymentsScreen";
import { AdminStrikesScreen } from "../screens/admin/AdminStrikesScreen";
import { WorkerProfileScreen } from "../screens/worker/WorkerProfileScreen";
import { MyPricesScreen } from "../screens/worker/MyPricesScreen";
import { MyServicesScreen } from "../screens/worker/MyServicesScreen";
import { JobHistoryScreen } from "../screens/worker/JobHistoryScreen";
import { MyBookingsScreen } from "../screens/customer/MyBookingsScreen";
import { SameWorkerScreen } from "../screens/customer/SameWorkerScreen";
import { MySchedulesScreen, ScheduleDetailScreen, ScheduleRequestScreen } from "../screens/customer/ScheduleScreens";
import { WorkerScheduleDetailScreen, WorkerSchedulesScreen } from "../screens/worker/WorkerScheduleScreens";
import { InboxScreen } from "../screens/InboxScreen";
import { ScheduleChatScreen } from "../screens/ScheduleChatScreen";
import { WorkerPlansScreen } from "../screens/worker/WorkerPlansScreen";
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
/** Where the person was, so a language change (which re-draws every screen) keeps the place. */
let savedNavState: NavigationState | undefined;

export function RootNavigator() {
  const hydrated = useAuthStore((s) => s.hydrated);
  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const session = useAuthStore((s) => s.session);
  const onNavigationReady = usePushNotifications(session?.role ?? null, session?.userId ?? null);
  const { colors, dark } = useTheme();
  // A new language re-draws every screen (remount), keeping where the person was.
  const language = useSettingsStore((s) => s.language);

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
    <NavigationContainer key={language} ref={navigationRef} theme={theme} initialState={savedNavState}
      onStateChange={(st) => { savedNavState = st; }} onReady={() => onNavigationReady()}>
      {!session ? (
        <AuthStack.Navigator screenOptions={headerOptions}>
          <AuthStack.Screen name="RoleSelect" component={RoleSelectScreen} options={{ title: "MaasilV", ...noHeader }} />
          <AuthStack.Screen name="Mobile" component={MobileScreen} options={{ title: tr("Login"), ...noHeader }} />
          <AuthStack.Screen name="Otp" component={OtpScreen} options={{ title: tr("Verify OTP"), ...noHeader }} />
          <AuthStack.Screen name="WorkerRegister" component={WorkerRegisterScreen} options={{ title: tr("Worker registration") }} />
          <AuthStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: tr("Server settings") }} />
        </AuthStack.Navigator>
      ) : session.role === "CUSTOMER" ? (
        <CustomerStack.Navigator screenOptions={headerOptions}>
          <CustomerStack.Screen name="CustomerHome" component={CustomerHomeScreen} options={{ title: "MaasilV", ...noHeader }} />
          <CustomerStack.Screen name="MyBookings" component={MyBookingsScreen} options={{ title: tr("My bookings") }} />
          <CustomerStack.Screen name="SameWorker" component={SameWorkerScreen} options={{ title: tr("Same worker again") }} />
          <CustomerStack.Screen name="ScheduleRequest" component={ScheduleRequestScreen} options={{ title: tr("Book for later") }} />
          <CustomerStack.Screen name="MySchedules" component={MySchedulesScreen} options={{ title: tr("Scheduled jobs") }} />
          <CustomerStack.Screen name="ScheduleDetail" component={ScheduleDetailScreen} options={{ title: tr("Scheduled job") }} />
          <CustomerStack.Screen name="Inbox" component={InboxScreen} options={{ title: tr("Inbox") }} />
          <CustomerStack.Screen name="ScheduleChat" component={ScheduleChatScreen} options={{ title: `💬 ${tr("Messages")}` }} />
          <CustomerStack.Screen name="SelectCategory" component={SelectCategoryScreen} options={{ title: tr("Choose a service") }} />
          <CustomerStack.Screen name="ConfirmLocation" component={ConfirmLocationScreen} options={{ title: tr("Service location") }} />
          {mapsEnabled ? (
            <CustomerStack.Screen name="MapPicker" component={MapPickerScreen} options={{ title: tr("Choose on map") }} />
          ) : null}
          <CustomerStack.Screen
            name="BookingProgress"
            component={BookingProgressScreen}
            // Leaving with the back gesture is fine: the search continues on the server and Home shows it again.
            options={{ title: tr("Your booking") }}
          />
          <CustomerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: tr("Server settings") }} />
        </CustomerStack.Navigator>
      ) : session.role === "ADMIN" ? (
        <AdminStack.Navigator screenOptions={headerOptions} initialRouteName="AdminDash">
          {/* Phase 15: the six tab screens replace each other without animation (AdminTabBar). */}
          <AdminStack.Screen name="AdminDash" component={AdminDashScreen} options={{ title: tr("Dashboard"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminHome" component={AdminHomeScreen} options={{ title: tr("Workers"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminCustomers" component={AdminCustomersScreen} options={{ title: tr("Customers"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminMoney" component={AdminMoneyScreen} options={{ title: tr("Money"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminReports" component={AdminReportsScreen} options={{ title: tr("Reports"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminReport" component={AdminReportScreen} options={{ title: tr("Report") }} />
          <AdminStack.Screen name="AdminMore" component={AdminMoreScreen} options={{ title: tr("More"), ...noHeader, animation: "none" }} />
          <AdminStack.Screen name="AdminWorker" component={AdminWorkerScreen} options={{ title: tr("Worker") }} />
          <AdminStack.Screen name="AdminCustomer" component={AdminCustomerScreen} options={{ title: tr("Customer") }} />
          <AdminStack.Screen name="AdminDispatch" component={AdminDispatchScreen} options={({ route }) => ({ title: `Booking #${route.params.bookingId}` })} />
          <AdminStack.Screen name="AdminBookings" component={AdminBookingsScreen} options={{ title: tr("All bookings") }} />
          <AdminStack.Screen name="AdminRatings" component={AdminRatingsScreen} options={{ title: tr("Ratings & reviews") }} />
          <AdminStack.Screen name="AdminActivity" component={AdminActivityScreen} options={{ title: tr("Tracking details") }} />
          <AdminStack.Screen name="AdminTrackBooking" component={AdminTrackBookingScreen} options={({ route }) => ({ title: `${tr("Booking")} #${route.params.bookingId} – ${tr("full tracking")}` })} />
          <AdminStack.Screen name="AdminTrackReport" component={AdminTrackReportScreen} options={{ title: tr("Problems report") }} />
          <AdminStack.Screen name="AdminErrors" component={AdminErrorsScreen} options={{ title: tr("Error log") }} />
          <AdminStack.Screen name="AdminPerformance" component={AdminPerformanceScreen} options={{ title: tr("API speed") }} />
          <AdminStack.Screen name="AdminError" component={AdminErrorScreen} options={{ title: tr("Error") }} />
          <AdminStack.Screen name="AdminSafety" component={AdminSafetyScreen} options={{ title: tr("SOS alerts") }} />
          <AdminStack.Screen name="AdminSos" component={AdminSosScreen} options={({ route }) => ({ title: `SOS #${route.params.incidentId}` })} />
          <AdminStack.Screen name="AdminDispatchSettings" component={AdminDispatchSettingsScreen} options={{ title: tr("Dispatch settings") }} />
          <AdminStack.Screen name="AdminJobPricing" component={AdminJobPricingScreen} options={{ title: tr("Job details & pricing") }} />
          <AdminStack.Screen name="AdminCategories" component={AdminCategoriesScreen} options={{ title: tr("Service categories") }} />
          <AdminStack.Screen name="AdminFees" component={AdminFeesScreen} options={{ title: tr("Fees") }} />
          <AdminStack.Screen name="AdminAdmins" component={AdminUsersScreen} options={{ title: tr("Admin users") }} />
          <AdminStack.Screen name="AdminPayments" component={AdminPaymentsScreen} options={{ title: tr("Job payments") }} />
          <AdminStack.Screen name="AdminAreas" component={AdminAreasScreen} options={{ title: tr("Launch areas") }} />
          <AdminStack.Screen name="AdminLiveMap" component={AdminLiveMapScreen} options={{ title: tr("Live map") }} />
          <AdminStack.Screen name="AdminChangeLog" component={AdminChangeLogScreen} options={{ title: tr("Settings change log") }} />
          <AdminStack.Screen name="AdminDaily" component={AdminDailyScreen} options={{ title: tr("Day summary") }} />
          <AdminStack.Screen name="AdminScheduleSettings" component={AdminScheduleSettingsScreen} options={{ title: tr("Scheduled jobs – settings") }} />
          <AdminStack.Screen name="AdminSchedules" component={AdminSchedulesScreen} options={{ title: tr("Scheduled jobs") }} />
          <AdminStack.Screen name="AdminPlanFunnel" component={AdminPlanFunnelScreen} options={{ title: `📉 ${tr("Where do we lose them?")}` }} />
          <AdminStack.Screen name="AdminPlanUpcoming" component={AdminPlanUpcomingScreen} options={{ title: `🔭 ${tr("Coming up")}` }} />
          <AdminStack.Screen name="AdminIncome" component={AdminIncomeScreen} options={{ title: `💰 ${tr("Income ⚡ / 📅")}` }} />
          <AdminStack.Screen name="AdminScheduleDetail" component={AdminScheduleDetailScreen} options={{ title: tr("Scheduled job") }} />
          <AdminStack.Screen name="AdminStrikes" component={AdminStrikesScreen} options={{ title: tr("Strikes & reports") }} />
          <AdminStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: tr("Server settings") }} />
        </AdminStack.Navigator>
      ) : (
        <WorkerStack.Navigator screenOptions={headerOptions}>
          <WorkerStack.Screen name="WorkerHome" component={WorkerHomeScreen} options={{ title: tr("MaasilV – Worker"), ...noHeader }} />
          <WorkerStack.Screen name="MyServices" component={MyServicesScreen} options={{ title: tr("My services") }} />
          <WorkerStack.Screen name="WorkerAlerts" component={WorkerAlertsScreen} options={{ title: tr("Job alert check") }} />
          <WorkerStack.Screen name="MyPrices" component={MyPricesScreen} options={{ title: tr("My prices") }} />
          <WorkerStack.Screen name="JobHistory" component={JobHistoryScreen} options={{ title: tr("Job history") }} />
          <WorkerStack.Screen name="WorkerProfile" component={WorkerProfileScreen} options={{ title: tr("My profile") }} />
          <WorkerStack.Screen name="WorkerPayments" component={WorkerPaymentsScreen} options={{ title: tr("Payments & UPI") }} />
          <WorkerStack.Screen name="WorkerEarnings" component={WorkerEarningsScreen} options={{ title: tr("My earnings") }} />
          <WorkerStack.Screen name="WorkerSchedules" component={WorkerSchedulesScreen} options={{ title: tr("Scheduled jobs") }} />
          <WorkerStack.Screen name="WorkerScheduleDetail" component={WorkerScheduleDetailScreen} options={{ title: tr("Scheduled job") }} />
          <WorkerStack.Screen name="Inbox" component={InboxScreen} options={{ title: tr("Inbox") }} />
          <WorkerStack.Screen name="ScheduleChat" component={ScheduleChatScreen} options={{ title: `💬 ${tr("Messages")}` }} />
          <WorkerStack.Screen name="WorkerPlans" component={WorkerPlansScreen} options={{ title: tr("My plans") }} />
          <WorkerStack.Screen name="ServerSettings" component={ServerSettingsScreen} options={{ title: tr("Server settings") }} />
        </WorkerStack.Navigator>
      )}
    </NavigationContainer>
  );
}
