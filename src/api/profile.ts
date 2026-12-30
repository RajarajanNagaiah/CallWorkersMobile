import { api } from "./client";
import type { CustomerProfile, WorkerAccess, WorkerProfile } from "./types";

export const getCustomerProfile = async () => (await api.get<CustomerProfile>("/api/customers/profile")).data;

export const updateCustomerName = async (fullName: string) =>
  (await api.put<CustomerProfile>("/api/customers/profile", { fullName })).data;

export const getWorkerProfile = async () => (await api.get<WorkerProfile>("/api/workers/profile")).data;

/** PUT /api/workers/profile – the mobile number cannot be changed here. */
export const updateWorkerProfile = async (p: { fullName: string; experienceYears: number | null; about: string | null; profileImageUrl: string | null }) =>
  (await api.put<WorkerProfile>("/api/workers/profile", p)).data;

export const getWorkerAccess = async () => (await api.get<WorkerAccess>("/api/workers/subscription/access")).data;

/** DEVELOPMENT API only (404 elsewhere): pays the subscription through the Simulated gateway. */
export const devMockPay = async () => (await api.post("/api/workers/subscription/mock-pay")).data;

/** Anonymous health check used by Server settings. */
export const pingApi = async (baseURL: string) =>
  (await api.get<{ status?: string; message?: string }>("/api/Health", { baseURL, timeout: 6_000 })).data;

/** The app language for push notifications (the phone keeps it too). */
export const saveLanguageOnServer = async (language: "en" | "ta") => {
  await api.put("/api/me/language", { language });
};
