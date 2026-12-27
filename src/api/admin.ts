import { api } from "./client";
import type {
  AdminActivityItem,
  AdminBookingLog,
  AdminBookingLogItem,
  AdminCustomerDetail,
  AdminCustomerListItem,
  AdminDashboard,
  AdminPaymentItem,
  AdminRatings,
  AdminWorkerDetail,
  AdminWorkerListItem,
  ExpiringWorker,
  FeePolicy,
  Paged,
  RevenueMonth,
  SubscriptionSummary
} from "./types";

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

// ───────────── Phase 15 admin dashboard

export const getDashboard = async () => (await api.get<AdminDashboard>("/api/admin/dashboard")).data;

/** status: SEARCHING / ASSIGNED / COMPLETED / CANCELLED / NO_WORKER_AVAILABLE (or all). */
export const listDispatchBookings = async (q: { status?: string; page?: number; pageSize?: number }) =>
  (await api.get<Paged<AdminBookingLogItem>>("/api/admin/dispatch/bookings", { params: { pageSize: 20, ...q } })).data;

export const getBookingLog = async (bookingId: number) =>
  (await api.get<AdminBookingLog>(`/api/admin/dispatch/bookings/${bookingId}/log`)).data;

/** filter: ALL / ACTIVE_BOOKING / BLOCKED; search: name or 4+ mobile digits. */
export const listCustomers = async (q: { search?: string; filter?: string; page?: number }) =>
  (
    await api.get<Paged<AdminCustomerListItem>>("/api/admin/customers", {
      params: { ...q, search: q.search?.trim() || undefined, pageSize: 30 }
    })
  ).data;

export const getAdminCustomer = async (customerId: number) =>
  (await api.get<AdminCustomerDetail>(`/api/admin/customers/${customerId}`)).data;

export const blockCustomer = async (customerId: number, reason: string) =>
  (await api.post(`/api/admin/customers/${customerId}/block`, { reason: reason.trim() })).data;

export const unblockCustomer = async (customerId: number) =>
  (await api.post(`/api/admin/customers/${customerId}/unblock`)).data;

export const listRatings = async (q: { minStars?: number; maxStars?: number; page?: number }) =>
  (await api.get<AdminRatings>("/api/admin/ratings", { params: { pageSize: 30, ...q } })).data;

export const getSubscriptionSummary = async () => (await api.get<SubscriptionSummary>("/api/admin/subscriptions/summary")).data;
export const getRevenue = async () => (await api.get<RevenueMonth[]>("/api/admin/subscriptions/revenue")).data;
export const listPayments = async () =>
  (await api.get<Paged<AdminPaymentItem>>("/api/admin/subscriptions/payments", { params: { pageSize: 10 } })).data;
export const listExpiring = async (days = 3) =>
  (await api.get<ExpiringWorker[]>("/api/admin/subscriptions/expiring", { params: { days } })).data;
export const getFeePolicy = async () => (await api.get<FeePolicy>("/api/admin/subscriptions/fee")).data;

export const listActivity = async (page = 1) =>
  (await api.get<Paged<AdminActivityItem>>("/api/admin/activity-logs", { params: { page, pageSize: 30 } })).data;

/** The dispatch log returns UTC times without an offset; ISO strings with an offset are kept as they are. */
export const parseServerTime = (s: string | null | undefined): Date | null => {
  if (!s) return null;
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};
