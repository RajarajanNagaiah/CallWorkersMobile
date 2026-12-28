import { api } from "./client";
import type {
  CategoryQuote,
  SaveWorkerRateRequest,
  WorkerRate,
  WorkerRateCardItem,
  WorkerServiceItem,
  WorkerSubscription
} from "./types";

export const getMyServices = async () => (await api.get<WorkerServiceItem[]>("/api/workers/services")).data;

/** What adding this service costs now. The server decides; the app only shows it. */
export const quoteService = async (categoryId: number) =>
  (await api.get<CategoryQuote>("/api/workers/services/quote", { params: { categoryId } })).data;

/** FREE / FREE_SWAP quotes. 409 PAYMENT_REQUIRED (body.quote) when a payment is needed first. */
export const addService = async (categoryId: number) =>
  (await api.post<WorkerServiceItem>("/api/workers/services", { categoryId })).data;

/** Stops at once, no refund; the next monthly fee goes down. */
export const removeService = async (workerServiceId: number) => {
  await api.delete(`/api/workers/services/${workerServiceId}`);
};

export const getSubscription = async () => (await api.get<WorkerSubscription>("/api/workers/subscription")).data;

/** DEVELOPMENT API only (404 elsewhere): pays an extra service through the Simulated gateway. */
export const devMockPayCategory = async (categoryId: number) =>
  (await api.post("/api/workers/subscription/mock-pay-category", { categoryId })).data;

// ───────────── My prices (rate cards)
export const getRateCards = async () => (await api.get<WorkerRateCardItem[]>("/api/workers/rate-cards")).data;

export const saveRateCard = async (categoryId: number, request: SaveWorkerRateRequest) =>
  (await api.put<WorkerRateCardItem>(`/api/workers/rate-cards/${categoryId}`, request)).data;

export const deleteRateCard = async (categoryId: number) => {
  await api.delete(`/api/workers/rate-cards/${categoryId}`);
};

/** "₹250–₹500", "₹400" or "See first". */
export function rateText(rate: WorkerRate | null): string {
  if (!rate) return "No price yet";
  const r = (n: number | null) => `₹${(n ?? 0).toLocaleString("en-IN")}`;
  if (rate.priceType === "FIXED") return r(rate.minAmount);
  if (rate.priceType === "RANGE") return `${r(rate.minAmount)}–${r(rate.maxAmount)}`;
  return "See first";
}
