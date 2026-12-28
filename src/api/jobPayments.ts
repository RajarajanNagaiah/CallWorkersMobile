import { api } from "./client";
import type {
  AdminPaymentView,
  CustomerOpenPayments,
  PaymentCounts,
  PaymentMethod,
  PaymentPage,
  PaymentView,
  WorkerEarningsSummary,
  WorkerUpi
} from "./types";

// Job money goes straight to the worker (cash or UPI to his own id). These calls only record what each side says.

// ── customer
export const getCustomerOpenPayments = async () => (await api.get<CustomerOpenPayments>("/api/customers/payments/open")).data;

/** paid=false = "not paid yet". amount omitted = the amount due. */
export const customerAnswerPayment = async (paymentId: number, paid: boolean, method?: PaymentMethod, amount?: number) =>
  (await api.post<PaymentView>(`/api/customers/payments/${paymentId}/answer`, { paid, method, amount })).data;

/** Audit only: the customer opened his UPI app from MaasilV. */
export const paymentUpiOpened = async (paymentId: number) => {
  await api.post(`/api/customers/payments/${paymentId}/upi-opened`);
};

// ── worker
export const getWorkerPayments = async (open = true, take = 50) =>
  (await api.get<PaymentView[]>("/api/workers/payments", { params: { open, take } })).data;

export const getWorkerEarnings = async (days = 30) =>
  (await api.get<WorkerEarningsSummary>("/api/workers/payments/summary", { params: { days } })).data;

/** received=false = "not received". amount omitted = the amount due (needed in price mode Off). */
export const workerAnswerPayment = async (paymentId: number, received: boolean, method?: PaymentMethod, amount?: number) =>
  (await api.post<PaymentView>(`/api/workers/payments/${paymentId}/answer`, { received, method, amount })).data;

export const getWorkerUpi = async () => (await api.get<WorkerUpi>("/api/workers/upi")).data;

/** Empty upiId removes it (cash only). */
export const setWorkerUpi = async (upiId: string, upiName: string) =>
  (await api.put<WorkerUpi>("/api/workers/upi", { upiId, upiName })).data;

// ── admin
export const adminListPayments = async (status: string, page = 1) =>
  (await api.get<PaymentPage>("/api/admin/payments", { params: { status, page, pageSize: 30 } })).data;

export const adminPaymentCounts = async () => (await api.get<PaymentCounts>("/api/admin/payments/counts")).data;

export const adminGetPayment = async (paymentId: number) => (await api.get<AdminPaymentView>(`/api/admin/payments/${paymentId}`)).data;

export const adminResolvePayment = async (paymentId: number, outcome: "PAID" | "NOT_PAID" | "WAIVED", note: string, method?: PaymentMethod, amount?: number) =>
  (await api.post<AdminPaymentView>(`/api/admin/payments/${paymentId}/resolve`, { outcome, note, method, amount })).data;
