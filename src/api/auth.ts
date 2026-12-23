import { api } from "./client";
import type {
  AuthResponse,
  CategoryPricing,
  CompleteWorkerRegistrationRequest,
  OtpSentResponse,
  Role,
  WorkerNewUserResponse
} from "./types";

const base = (role: Role) =>
  role === "CUSTOMER" ? "/api/customers/auth" : role === "ADMIN" ? "/api/admin/auth" : "/api/workers/auth";

/**
 * Any mobile number gets an OTP (OTP-first registration). Worker: 409 OTHER_ACCOUNT_TYPE when the number is a
 * customer's.
 */
export const sendOtp = async (role: Role, mobileNumber: string) =>
  (await api.post<OtpSentResponse & { isNewUser?: boolean }>(`${base(role)}/send-otp`, { mobileNumber })).data;

/**
 * Worker: a new number answers { isNewUser: true, registrationToken } → show the registration form.
 * 403 { code: ACCOUNT_SUSPENDED, reason } for a suspended account.
 */
export const verifyOtp = async (role: Role, mobileNumber: string, otp: string) =>
  (await api.post<AuthResponse | WorkerNewUserResponse>(`${base(role)}/verify-otp`, { mobileNumber, otp })).data;

/** The registration form after the OTP: creates the worker with the chosen services and signs in. */
export const completeWorkerRegistration = async (request: CompleteWorkerRegistrationRequest) =>
  (await api.post<AuthResponse>("/api/workers/auth/complete-registration", request)).data;

/** Monthly fee rules (₹500 includes 1 service, +₹100 per extra, max 5 – admin settings). */
export const getPricing = async () => (await api.get<CategoryPricing>("/api/subscription/pricing")).data;
