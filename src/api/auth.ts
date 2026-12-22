import { api } from "./client";
import type { AuthResponse, OtpSentResponse, Role, WorkerRegisterRequest } from "./types";

const base = (role: Role) => (role === "CUSTOMER" ? "/api/customers/auth" : "/api/workers/auth");

/** Customer: any mobile (the account is created on first verify). Worker: 404 when not registered. */
export const sendOtp = async (role: Role, mobileNumber: string) =>
  (await api.post<OtpSentResponse>(`${base(role)}/send-otp`, { mobileNumber })).data;

/** Worker: 403 { code: ACCOUNT_SUSPENDED, reason } for a suspended account. */
export const verifyOtp = async (role: Role, mobileNumber: string, otp: string) =>
  (await api.post<AuthResponse>(`${base(role)}/verify-otp`, { mobileNumber, otp })).data;

/** 409 when the mobile number is already registered. Sends the OTP. */
export const registerWorker = async (request: WorkerRegisterRequest) =>
  (await api.post<OtpSentResponse>("/api/workers/auth/register", request)).data;
