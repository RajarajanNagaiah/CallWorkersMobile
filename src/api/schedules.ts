import { api } from "./client";
import type { CreateScheduleRequest, ScheduleDetail, ScheduleQuotes, ScheduleSummary, WorkerScheduleDetail, WorkerScheduleItem } from "./types";

/** Book a job for later (once or repeating); nearby workers are asked for a price. Same idempotencyKey = same request. */
export const createSchedule = async (request: CreateScheduleRequest) =>
  (await api.post<ScheduleDetail>("/api/customers/schedules", request)).data;

export const getSchedules = async () => (await api.get<ScheduleSummary[]>("/api/customers/schedules")).data;

export const getSchedule = async (seriesId: number) => (await api.get<ScheduleDetail>(`/api/customers/schedules/${seriesId}`)).data;

/** Only while waiting for prices (or after none came). */
export const cancelSchedule = async (seriesId: number, reason?: string) =>
  (await api.post<ScheduleDetail>(`/api/customers/schedules/${seriesId}/cancel`, reason ? { reason } : {})).data;

/** Prices to compare, best first (step 4). */
export const getScheduleQuotes = async (seriesId: number) =>
  (await api.get<ScheduleQuotes>(`/api/customers/schedules/${seriesId}/quotes`)).data;

/** Choose one worker's price. The first choice wins; a repeat is safe. */
export const chooseScheduleQuote = async (seriesId: number, quoteId: number) =>
  (await api.post<ScheduleDetail>(`/api/customers/schedules/${seriesId}/choose`, { quoteId })).data;

// ---------------------------------------------------------------- worker (step 3)

export type WorkerScheduleTab = "new" | "sent" | "closed";

/** Requests I was asked for: "new" (open, no price yet), "sent" (my price is waiting), "closed". */
export const getWorkerSchedules = async (tab: WorkerScheduleTab) =>
  (await api.get<WorkerScheduleItem[]>("/api/workers/schedules", { params: { tab } })).data;

export const getWorkerScheduleNewCount = async () => (await api.get<{ count: number }>("/api/workers/schedules/new-count")).data.count;

export const getWorkerSchedule = async (seriesId: number) => (await api.get<WorkerScheduleDetail>(`/api/workers/schedules/${seriesId}`)).data;

/** Send or change my price per visit (only while prices are open). */
export const sendScheduleQuote = async (seriesId: number, pricePerVisit: number, message?: string) =>
  (await api.post<WorkerScheduleDetail>(`/api/workers/schedules/${seriesId}/quote`, { pricePerVisit, ...(message ? { message } : {}) })).data;

export const withdrawScheduleQuote = async (seriesId: number) =>
  (await api.post<WorkerScheduleDetail>(`/api/workers/schedules/${seriesId}/withdraw`)).data;

/** "Not for me". */
export const declineSchedule = async (seriesId: number) =>
  (await api.post<WorkerScheduleDetail>(`/api/workers/schedules/${seriesId}/decline`)).data;

/** Start today's visit (from 2 h before the slot until it ends): it becomes a normal job on the worker home. Safe to repeat. */
export const startScheduleVisit = async (visitId: number) =>
  (await api.post<{ bookingId: number }>(`/api/workers/schedules/visits/${visitId}/start`)).data;

// ---------------------------------------------------------------- managing a confirmed job (step 6)

export type ScheduleRole = "customer" | "worker";
const base = (role: ScheduleRole) => (role === "customer" ? "/api/customers/schedules" : "/api/workers/schedules");

/** Ask the other side to move one visit (HH:mm times, yyyy-MM-dd date). */
export const askMoveVisit = async (role: ScheduleRole, visitId: number, newDate: string, newSlotStart: string, newSlotEnd: string, message?: string) => {
  await api.post(`${base(role)}/visits/${visitId}/move`, { newDate, newSlotStart, newSlotEnd, ...(message ? { message } : {}) });
};

export const answerScheduleChange = async (role: ScheduleRole, changeId: number, accept: boolean) => {
  await api.post(`${base(role)}/changes/${changeId}/answer`, { accept });
};

export const withdrawScheduleChange = async (role: ScheduleRole, changeId: number) => {
  await api.post(`${base(role)}/changes/${changeId}/withdraw`);
};

/** Customer: skip one visit. */
export const skipScheduleVisit = async (visitId: number, reason?: string) => {
  await api.post(`/api/customers/schedules/visits/${visitId}/skip`, reason ? { reason } : {});
};

/** Worker: can't come to one visit (reason required). */
export const cancelScheduleVisit = async (visitId: number, reason: string) => {
  await api.post(`/api/workers/schedules/visits/${visitId}/cancel`, { reason });
};

/** Worker: stop the whole job (reason required). */
export const stopScheduleSeries = async (seriesId: number, reason: string) => {
  await api.post(`/api/workers/schedules/${seriesId}/stop`, { reason });
};
