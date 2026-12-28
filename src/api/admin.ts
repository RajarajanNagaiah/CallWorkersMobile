import { api } from "./client";
import type {
  AdminPerformance,
  AdminErrorGroupDetail,
  AdminErrorGroupItem,
  AdminErrorSummary,
  ErrorSource,
  ErrorStatus,
  AdminActivityItem,
  AdminBookingLog,
  AdminBookingLogItem,
  AdminCustomerDetail,
  AdminCustomerListItem,
  AdminDashboard,
  AdminPaymentItem,
  AdminRatings,
  AdminCategory,
  AdminUser,
  AdminWorkerDetail,
  CategoryInput,
  DispatchSettingHistoryItem,
  DispatchSettingsResponse,
  FeePolicyDetail,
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

// ───────────── Admin settings
export const getDispatchSettings = async () => (await api.get<DispatchSettingsResponse>("/api/admin/dispatch/settings")).data;
export const updateDispatchSetting = async (key: string, value: string, reason: string): Promise<DispatchSettingsResponse> =>
  (await api.put(`/api/admin/dispatch/settings/${encodeURIComponent(key)}`, { value: value.trim(), reason: reason.trim() })).data;
/** Back to the appsettings default (reason required). */
export const resetDispatchSetting = async (key: string, reason: string) =>
  (await api.delete(`/api/admin/dispatch/settings/${encodeURIComponent(key)}`, { data: { reason: reason.trim() } })).data;
export const getDispatchSettingHistory = async () =>
  (await api.get<DispatchSettingHistoryItem[]>("/api/admin/dispatch/settings/history")).data;

/** Admins also see turned-off categories (?includeInactive=true is ignored for other roles). */
export const listAdminCategories = async () =>
  (await api.get<AdminCategory[]>("/api/categories", { params: { includeInactive: true } })).data;
export const createCategory = async (c: CategoryInput) => (await api.post("/api/categories", c)).data;
export const updateCategory = async (id: number, c: CategoryInput) => (await api.put(`/api/categories/${id}`, c)).data;
/** Turn off (soft delete). Refused while active subcategories exist. */
export const deactivateCategory = async (id: number) => (await api.delete(`/api/categories/${id}`)).data;

export const getFeeDetail = async () => (await api.get<FeePolicyDetail>("/api/admin/subscriptions/fee")).data;
export const setMonthlyFee = async (monthlyFee: number, remarks: string) =>
  (await api.put("/api/admin/subscriptions/fee", { monthlyFee, remarks: remarks.trim() })).data;
export const setCategoryPricing = async (p: { extraCategoryFee: number; includedCategories: number; maxCategories: number; remarks: string }) =>
  (await api.put("/api/admin/subscriptions/category-pricing", { ...p, remarks: p.remarks.trim() })).data;

export const listAdminUsers = async () => (await api.get<AdminUser[]>("/api/admin/admins")).data;
export const createAdminUser = async (fullName: string, mobileNumber: string) =>
  (await api.post<AdminUser>("/api/admin/admins", { fullName: fullName.trim(), mobileNumber: mobileNumber.trim() })).data;
export const setAdminActive = async (adminId: number, active: boolean) =>
  (await api.post<AdminUser>(`/api/admin/admins/${adminId}/${active ? "activate" : "deactivate"}`)).data;

// ───────────── Error log
export const getErrorSummary = async () =>
  (await api.get<AdminErrorSummary>("/api/admin/error-logs/summary")).data;

export const listErrors = async (p: { status: ErrorStatus | "ALL"; source?: ErrorSource; search?: string; page: number }) =>
  (await api.get<Paged<AdminErrorGroupItem>>("/api/admin/error-logs", {
    params: { status: p.status, source: p.source, search: p.search || undefined, page: p.page, pageSize: 30 }
  })).data;

export const getError = async (errorGroupId: number) =>
  (await api.get<AdminErrorGroupDetail>(`/api/admin/error-logs/${errorGroupId}`)).data;

export const setErrorStatus = async (errorGroupId: number, status: ErrorStatus, note?: string) =>
  (await api.post<AdminErrorGroupDetail>(`/api/admin/error-logs/${errorGroupId}/status`, { status, note: note || undefined })).data;

// ───────────── API speed
export const getPerformance = async (sort: "p95" | "count" | "slow" | "errors") =>
  (await api.get<AdminPerformance>("/api/admin/performance", { params: { sort } })).data;

export const resetPerformance = async () => {
  await api.post("/api/admin/performance/reset");
};
