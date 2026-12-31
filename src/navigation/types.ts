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
  ServerSettings: undefined;
};

export type WorkerStackParamList = {
  /** show: a popup to open (from a push): "demand" = work is waiting near you, "phone" = phone setup guide. */
  WorkerHome: { show?: "demand" | "phone" } | undefined;
  WorkerEarnings: undefined;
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
  /** Morning summary of one day (default yesterday). */
  AdminDaily: { date?: string } | undefined;
  AdminPayments: undefined;
  AdminStrikes: undefined;
  ServerSettings: undefined;
};
