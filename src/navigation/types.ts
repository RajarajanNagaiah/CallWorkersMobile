import type { Role } from "../api/types";

export type AuthStackParamList = {
  RoleSelect: undefined;
  Mobile: { role: Role };
  Otp: { role: Role; mobileNumber: string; developmentOtp?: string | null };
  /** Opened after verify-otp answered isNewUser (OTP-first registration). */
  WorkerRegister: { mobileNumber: string; registrationToken: string };
  ServerSettings: undefined;
};

export type CustomerStackParamList = {
  CustomerHome: undefined;
  SelectCategory: undefined;
  ConfirmLocation: undefined;
  MapPicker: undefined;
  BookingProgress: { bookingId: number };
  MyBookings: undefined;
  /** "Same worker again" from a finished booking. */
  SameWorker: { bookingId: number };
  /** Scheduled jobs (2027-01-01): day, time, repeat and details for the service/place in the booking draft. */
  ScheduleRequest: { notes?: string } | undefined;
  MySchedules: undefined;
  ScheduleDetail: { seriesId: number };
  /** 📅 Private messages with the chosen worker. */
  ScheduleChat: { seriesId: number; role: "customer" | "worker" };
  /** 🔔 inbox, ⚡ Now / 📅 Plan ahead (2027-01-01). */
  Inbox: undefined;
  ServerSettings: undefined;
};

export type WorkerStackParamList = {
  /** show: a popup to open (from a push): "demand" = work is waiting near you, "phone" = phone setup guide. */
  WorkerHome: { show?: "demand" | "phone" } | undefined;
  WorkerEarnings: undefined;
  /** Scheduled jobs (2027-01-01): requests asking for my price. */
  WorkerSchedules: undefined;
  /** My plans: ⚡ Now (₹500) and 📅 Plan ahead (2027-01-01). */
  WorkerPlans: undefined;
  WorkerScheduleDetail: { seriesId: number };
  ScheduleChat: { seriesId: number; role: "customer" | "worker" };
  Inbox: undefined;
  WorkerAlerts: undefined;
  MyServices: undefined;
  MyPrices: undefined;
  JobHistory: undefined;
  WorkerProfile: undefined;
  WorkerPayments: undefined;
  ServerSettings: undefined;
};

export type AdminStackParamList = {
  AdminDash: undefined;
  AdminHome: undefined;
  AdminWorker: { workerId: number };
  AdminCustomers: undefined;
  AdminCustomer: { customerId: number };
  AdminMoney: undefined;
  AdminReports: undefined;
  AdminReport: { report: string };
  AdminMore: undefined;
  AdminDispatch: { bookingId: number };
  AdminBookings: undefined;
  AdminRatings: undefined;
  /** Tracking details; params pre-fill the filters (e.g. from the report or a booking). */
  AdminActivity: {
    bookingId?: number;
    workerId?: number;
    mobileNumber?: string;
    action?: string;
    onlyFailures?: boolean;
    range?: "1h" | "today" | "7d" | "30d" | "all" | "dates";
  } | undefined;
  AdminTrackBooking: { bookingId: number };
  AdminTrackReport: undefined;
  AdminErrors: undefined;
  AdminPerformance: undefined;
  AdminError: { errorGroupId: number };
  AdminSafety: undefined;
  AdminSos: { incidentId: number };
  AdminDispatchSettings: undefined;
  AdminJobPricing: undefined;
  AdminCategories: undefined;
  AdminFees: undefined;
  AdminAdmins: undefined;
  AdminAreas: undefined;
  AdminLiveMap: undefined;
  AdminChangeLog: undefined;
  /** Scheduled jobs settings and master switch. */
  AdminScheduleSettings: undefined;
  /** Scheduled jobs monitor (2027-01-01). */
  AdminSchedules: { tab?: "ISSUES" | "OPEN" | "ALL" } | undefined;
  /** Step 5 (2027-01-02): 📅 funnel, coming up, ⚡/📅 income (Main admin). */
  AdminPlanFunnel: undefined;
  AdminPlanUpcoming: undefined;
  AdminIncome: undefined;
  AdminScheduleDetail: { seriesId: number };
  /** Morning summary of one day (default yesterday). */
  AdminDaily: { date?: string } | undefined;
  AdminPayments: undefined;
  AdminStrikes: undefined;
  ServerSettings: undefined;
};
