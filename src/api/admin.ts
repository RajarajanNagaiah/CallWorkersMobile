import { api } from "./client";
import type { AdminWorkerDetail, AdminWorkerListItem, Paged } from "./types";

/** Newest first. verificationStatus: PENDING / VERIFIED / REJECTED; search: name or mobile (part). */
export const listWorkers = async (q: { verificationStatus?: string; isSuspended?: boolean; search?: string; page?: number }) =>
  (
    await api.get<Paged<AdminWorkerListItem>>("/api/admin/workers", {
      params: { ...q, search: q.search?.trim() || undefined, pageSize: 30 }
    })
  ).data;

export const getAdminWorker = async (workerId: number) =>
  (await api.get<AdminWorkerDetail>(`/api/admin/workers/${workerId}`)).data;

export const approveWorker = async (workerId: number, remarks?: string) =>
  (await api.post(`/api/admin/workers/${workerId}/approve`, { remarks: remarks?.trim() || null })).data;

/** Reason 5–500 characters; the worker sees it. */
export const rejectWorker = async (workerId: number, reason: string) =>
  (await api.post(`/api/admin/workers/${workerId}/reject`, { reason: reason.trim() })).data;

export const suspendWorker = async (workerId: number, reason: string) =>
  (await api.post(`/api/admin/workers/${workerId}/suspend`, { reason: reason.trim() })).data;

export const unsuspendWorker = async (workerId: number) =>
  (await api.post(`/api/admin/workers/${workerId}/unsuspend`, { remarks: null })).data;
