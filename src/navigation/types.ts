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
  ServerSettings: undefined;
};

export type WorkerStackParamList = {
  WorkerHome: undefined;
  MyServices: undefined;
  ServerSettings: undefined;
};

export type AdminStackParamList = {
  AdminHome: undefined;
  AdminWorker: { workerId: number };
  ServerSettings: undefined;
};
