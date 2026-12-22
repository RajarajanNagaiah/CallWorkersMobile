import type { Role } from "../api/types";

export type AuthStackParamList = {
  RoleSelect: undefined;
  Mobile: { role: Role };
  Otp: { role: Role; mobileNumber: string; developmentOtp?: string | null };
  WorkerRegister: { mobileNumber?: string } | undefined;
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
  ServerSettings: undefined;
};
