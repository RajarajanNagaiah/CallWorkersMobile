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
  ServerSettings: undefined;
};

export type WorkerStackParamList = {
  WorkerHome: undefined;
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
  AdminMore: undefined;
  AdminDispatch: { bookingId: number };
  AdminBookings: undefined;
  AdminRatings: undefined;
  AdminActivity: undefined;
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
  AdminPayments: undefined;
  AdminStrikes: undefined;
  ServerSettings: undefined;
};
