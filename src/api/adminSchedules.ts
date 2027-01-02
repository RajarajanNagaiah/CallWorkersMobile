import { api } from "./client";
import type { AdminScheduleCounts, AdminScheduleDetail, AdminScheduleEvent, AdminScheduleRow } from "./types";

/* Admin: scheduled jobs monitor (step 7, 2027-01-01). */

export const adminScheduleCounts = async () => (await api.get<AdminScheduleCounts>("/api/admin/schedules/counts")).data;

/** status: ALL | OPEN | ISSUES | QUOTING | NO_QUOTES | CONFIRMED | COMPLETED | CANCELLED | EXPIRED. */
export const adminSchedules = async (status: string, search?: string) =>
  (await api.get<AdminScheduleRow[]>("/api/admin/schedules", { params: { status, ...(search ? { search } : {}) } })).data;

export const adminScheduleIssues = async () => (await api.get<AdminScheduleEvent[]>("/api/admin/schedules/issues")).data;

export const adminSchedule = async (seriesId: number) => (await api.get<AdminScheduleDetail>(`/api/admin/schedules/${seriesId}`)).data;

export const adminResolveScheduleIssue = async (eventId: number, note?: string) => {
  await api.post(`/api/admin/schedules/issues/${eventId}/resolve`, note ? { note } : {});
};

/** Reason is shown to the customer and the worker. */
export const adminCancelSchedule = async (seriesId: number, note: string) => {
  await api.post(`/api/admin/schedules/${seriesId}/cancel`, { note });
};

/* 📅 Where customers can book plan ahead (ScheduleAreaMode 1 = only ticked areas). Workers get requests anywhere. */
export interface PlanAheadArea { localityId: number; name: string; nameTamil: string | null; status: string; open: boolean }
export interface PlanAheadAreas { mode: number; ready: boolean; areas: PlanAheadArea[] }

export const getPlanAheadAreas = async () => (await api.get<PlanAheadAreas>("/api/admin/schedules/areas")).data;

export const setPlanAheadArea = async (localityId: number, open: boolean) =>
  (await api.put<{ localityId: number; open: boolean; message: string }>(`/api/admin/schedules/areas/${localityId}`, { open })).data;
