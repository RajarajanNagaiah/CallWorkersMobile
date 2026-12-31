import { ApiError, api } from "./client";
import type {
  Booking,
  BookingListResponse,
  BookingWorkerLocation,
  Category,
  CreateBookingRequest,
  CustomerQuotes,
  LocationConsentRequest,
  QuoteActionResponse, CustomerWorkerProfile, SameWorkerOffer } from "./types";

/** Active service categories (anonymous API). */
export const getCategories = async () => (await api.get<Category[]>("/api/categories")).data;

/** "Find Worker": 201 new booking, 200 the same idempotencyKey again (isReplay). 409 BOOKING_IN_PROGRESS has bookingId. */
export const createBooking = async (request: CreateBookingRequest) =>
  (await api.post<Booking>("/api/customers/bookings", request)).data;

/** "Search again" with the same service, place and job details (no worker found / cancelled before one came, within 24 h). */
export const retryBooking = async (bookingId: number, idempotencyKey: string) =>
  (await api.post<Booking>(`/api/customers/bookings/${bookingId}/retry`, { idempotencyKey })).data;

/** The newest booking that can be searched again, or null. */
export async function getRetryableBooking(): Promise<Booking | null> {
  try {
    return (await api.get<Booking>("/api/customers/bookings/retryable")).data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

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

/**
 * Customer consent (Phase 11). consent true: the assigned worker may see the exact point (BOOKING = the search point,
 * or a fresh GPS fix / map pin within 2 km of it; may be corrected a few times). consent false: the booking is cancelled.
 */
export const shareLocation = async (bookingId: number, request: LocationConsentRequest) =>
  (await api.post<Booking>(`/api/customers/bookings/${bookingId}/location-consent`, request)).data;

/** The assigned worker's latest position, distance and ETA estimate; null when not available (404). */
export async function getWorkerLocation(bookingId: number): Promise<BookingWorkerLocation | null> {
  try {
    return (await api.get<BookingWorkerLocation>(`/api/customers/bookings/${bookingId}/worker-location`)).data;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/** My bookings, newest first. status: ACTIVE, HISTORY or one status (none = all). pageSize up to 50. */
export const listBookings = async (page = 1, pageSize = 20, status?: string) =>
  (await api.get<BookingListResponse>("/api/customers/bookings", { params: { page, pageSize, ...(status ? { status } : {}) } })).data;

/** Rate the worker once the job is COMPLETED (1–5 stars, comment up to 500). 409 NOT_COMPLETED / ALREADY_RATED. */
export const rateBooking = async (bookingId: number, stars: number, comment: string | null, tags: string[] = []) =>
  (await api.post<Booking>(`/api/customers/bookings/${bookingId}/rating`, { stars, comment, tags })).data;

// ───────────── Price modes A / B (customer)
export const getQuotes = async (bookingId: number) =>
  (await api.get<CustomerQuotes>(`/api/customers/bookings/${bookingId}/quotes`)).data;

export const acceptQuote = async (bookingId: number, quoteId: number) =>
  (await api.post<QuoteActionResponse>(`/api/customers/bookings/${bookingId}/quotes/${quoteId}/accept`)).data;

export const rejectQuote = async (bookingId: number, quoteId: number) =>
  (await api.post<QuoteActionResponse>(`/api/customers/bookings/${bookingId}/quotes/${quoteId}/reject`)).data;

export const counterQuote = async (bookingId: number, quoteId: number, amount: number) =>
  (await api.post<QuoteActionResponse>(`/api/customers/bookings/${bookingId}/quotes/${quoteId}/counter`, { amount })).data;

/** "₹350", "See first · visit ₹150" or "—". */
export function priceLabel(p: { quoteType?: string; amount: number | null; visitCharge: number | null }): string {
  const r = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  if (p.amount != null) return r(p.amount);
  if (p.visitCharge != null) return `See first · visit ${r(p.visitCharge)}`;
  return "—";
}

// ───────────── Price change at the place (Step 5, customer answers)
export const answerPriceChange = async (bookingId: number, changeId: number, approve: boolean) => {
  await api.post(`/api/customers/bookings/${bookingId}/price-change/${changeId}/${approve ? "approve" : "refuse"}`);
};

/** The assigned worker's profile (experience, jobs done, reviews). 404 when the booking has no worker. */
export const getBookingWorker = async (bookingId: number) =>
  (await api.get<CustomerWorkerProfile>(`/api/customers/bookings/${bookingId}/worker`)).data;

/** "Same worker again": the worker of my finished booking, and whether I can ask him first. */
export const getSameWorker = async (bookingId: number) =>
  (await api.get<SameWorkerOffer>(`/api/customers/bookings/${bookingId}/same-worker`)).data;
