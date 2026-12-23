import { api } from "./client";
import type { PaymentOrder, PaymentStatus } from "./types";

const base = "/api/workers/subscription";

/** Monthly subscription (first payment or renewal). The server decides the amount. */
export const createSubscriptionOrder = async () => (await api.post<PaymentOrder>(`${base}/payments/order`)).data;

/** One extra service for the rest of the paid month (amount = quote). */
export const createCategoryOrder = async (categoryId: number) =>
  (await api.post<PaymentOrder>(`${base}/payments/category-order`, { categoryId })).data;

/** Sends Checkout's three values; the server checks the signature AND asks the gateway before marking it paid. */
export const verifyPayment = async (v: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) =>
  (await api.post<PaymentStatus>(`${base}/payments/verify`, v)).data;

/** DEVELOPMENT API + Simulated gateway only: what Razorpay Checkout would return. */
export const simulateCheckout = async (razorpayOrderId: string, outcome: "success" | "failed" = "success") =>
  (
    await api.post<{ razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }>(
      `${base}/payments/${encodeURIComponent(razorpayOrderId)}/simulate`,
      { outcome }
    )
  ).data;
