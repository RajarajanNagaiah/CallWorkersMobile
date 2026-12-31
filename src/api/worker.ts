import { ApiError, api } from "./client";
import type {
  AcceptInvitationResponse,
  DemandNearby,
  WorkerEarnings,
  QuoteActionResponse,
  SendQuoteRequest,
  WorkerQuote,
  WorkerAvailability,
  WorkerInvitation,
  WorkerJob,
  WorkerJobAction,
  WorkerLocationRequest
} from "./types";

export const getAvailability = async () => (await api.get<WorkerAvailability>("/api/workers/availability")).data;

/** AVAILABLE_NOW = online for jobs; OFFLINE = no jobs. (BUSY is set by the server while a job runs.) */
export const setAvailabilityStatus = async (status: "AVAILABLE_NOW" | "OFFLINE") =>
  (await api.put<WorkerAvailability>("/api/workers/availability/status", { status })).data;

export const updateWorkerLocation = async (request: WorkerLocationRequest) =>
  (await api.put("/api/workers/location", request)).data;

/** Going offline: remove the stored position (the worker is not searchable until the next update). 404 = none. */
export async function clearWorkerLocation() {
  try {
    await api.delete("/api/workers/location");
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
}

/** Open invitations: category, note, distance, seconds left – no customer details. */
export const getOpenInvitations = async () =>
  (await api.get<WorkerInvitation[]>("/api/workers/dispatch/invitations")).data;

/**
 * First valid acceptance wins (server transaction). Repeating it is safe (replay: true).
 * 409 codes: ASSIGNED_TO_ANOTHER_WORKER, INVITATION_EXPIRED, BOOKING_CANCELLED, SEARCH_ENDED, NOT_ELIGIBLE, ACTIVE_JOB, RETRY.
 */
export const acceptInvitation = async (invitationId: number) =>
  (await api.post<AcceptInvitationResponse>(`/api/workers/dispatch/invitations/${invitationId}/accept`)).data;

export const declineInvitation = async (invitationId: number) =>
  (await api.post<WorkerInvitation>(`/api/workers/dispatch/invitations/${invitationId}/decline`)).data;

/** My jobs, newest first (customer details only on the active one), with the customer's rating. */
export const listJobs = async (take = 50) =>
  (await api.get<WorkerJob[]>("/api/workers/jobs", { params: { take } })).data;

/** The current job, or null (204). */
export async function getActiveJob(): Promise<WorkerJob | null> {
  const res = await api.get<WorkerJob | "">("/api/workers/jobs/active");
  return res.status === 204 || !res.data ? null : res.data;
}

const STEP_PATH: Record<WorkerJobAction, string> = {
  ON_THE_WAY: "on-the-way",
  ARRIVED: "arrived",
  START: "start",
  COMPLETE: "complete"
};

/**
 * Job step: ON_THE_WAY (only after the customer shared the location) → ARRIVED → START → COMPLETE.
 * Repeating a step is safe (replay: true). 409 LOCATION_NOT_SHARED / INVALID_TRANSITION / JOB_CHANGED.
 */
export const jobStep = async (requestId: number, action: WorkerJobAction) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/${STEP_PATH[action]}`)).data;

/** Drop the job before the work starts (reason 5–300 characters); the customer's booking is searched again. */
export const cancelJob = async (requestId: number, reason: string) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/cancel`, { reason })).data;

// ───────────── Price modes A / B
export const sendQuote = async (invitationId: number, request: SendQuoteRequest) =>
  (await api.post<WorkerQuote>(`/api/workers/dispatch/invitations/${invitationId}/quote`, request)).data;

export const getMyQuotes = async () => (await api.get<WorkerQuote[]>("/api/workers/dispatch/quotes")).data;

export const answerCounter = async (quoteId: number, accept: boolean) =>
  (await api.post<QuoteActionResponse>(`/api/workers/dispatch/quotes/${quoteId}/counter/${accept ? "accept" : "reject"}`)).data;

// ───────────── Price change at the place (Step 5)
export const requestPriceChange = async (requestId: number, newAmount: number, reason: string) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/price-change`, { newAmount, reason })).data;

export const cancelPriceChange = async (requestId: number) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/price-change/cancel`)).data;

/** My earnings in a month (yyyy-MM, default this month). */
export const getMyEarnings = async (month?: string) =>
  (await api.get<WorkerEarnings>("/api/workers/earnings", { params: month ? { month } : undefined })).data;

/** People near me searching for my services now. */
export const getDemandNearby = async () => (await api.get<DemandNearby>("/api/workers/demand-nearby")).data;
