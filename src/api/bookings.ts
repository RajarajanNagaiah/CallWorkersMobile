import { ApiError, api } from "./client";
import type { Booking, Category, CreateBookingRequest } from "./types";

/** Active service categories (anonymous API). */
export const getCategories = async () => (await api.get<Category[]>("/api/categories")).data;

/** "Find Worker": 201 new booking, 200 the same idempotencyKey again (isReplay). 409 BOOKING_IN_PROGRESS has bookingId. */
export const createBooking = async (request: CreateBookingRequest) =>
  (await api.post<Booking>("/api/customers/bookings", request)).data;

/** The newest SEARCHING or ASSIGNED booking, or null (the API answers 404 when there is none). */
export async function getActiveBooking(): Promise<Booking | null> {
  try {
    return (await api.get<Booking>("/api/customers/bookings/active")).data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** One booking with dispatch progress and the timeline. */
export const getBooking = async (bookingId: number) =>
  (await api.get<Booking>(`/api/customers/bookings/${bookingId}`)).data;

/** Cancel (allowed until the work starts). 409 BOOKING_ALREADY_ASSIGNED / BOOKING_NOT_CANCELLABLE. */
export const cancelBooking = async (bookingId: number, reason?: string) =>
  (await api.post<Booking>(`/api/customers/bookings/${bookingId}/cancel`, { reason: reason || null })).data;

/** The bookingId the API returns with 409 BOOKING_IN_PROGRESS (the search already running). */
export function runningBookingId(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.code !== "BOOKING_IN_PROGRESS") return null;
  const data = error.data as { bookingId?: unknown } | null;
  return typeof data?.bookingId === "number" ? data.bookingId : null;
}

export const isFinalStatus = (status: string) =>
  status === "NO_WORKER_AVAILABLE" || status === "CANCELLED" || status === "COMPLETED";
