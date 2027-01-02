import RazorpayCheckout, { type PaymentErrorData } from "react-native-razorpay";

import { ApiError } from "../api/client";
import { createCategoryOrder, createSubscriptionOrder, simulateCheckout, verifyPayment } from "../api/payments";
import { createPlanAheadOrder } from "../api/plans";
import type { PaymentOrder } from "../api/types";
import { isProductionBuild } from "../config/env";

export type PayOutcome =
  | { kind: "PAID"; message: string }
  /** The gateway took the money but the server has not confirmed it yet (webhook / reconcile job will). */
  | { kind: "PENDING"; message: string }
  | { kind: "CANCELLED"; message: string };

const BRAND_ORANGE = "#FF8A3D";

/** Razorpay Android/iOS: code 0 = user closed checkout; 2 = network error. */
const isCancel = (e: PaymentErrorData) =>
  e.code === 0 || /cancel/i.test(e.description ?? "") || e.reason === "payment_cancelled";

function friendly(e: PaymentErrorData) {
  if (e.code === 2) return "No internet connection during payment. If money was taken, it will be confirmed automatically.";
  try {
    // Android sends a JSON string in description: {"error":{"description":"…"}}
    const parsed = JSON.parse(e.description) as { error?: { description?: string } };
    if (parsed.error?.description) return parsed.error.description;
  } catch {
    /* plain text */
  }
  return e.description || "Payment failed. No money was taken – please try again.";
}

/**
 * Opens checkout for an order created by the server, then lets the SERVER verify it. A success callback from the
 * phone is never treated as paid on its own – only the verify answer (or the webhook) counts.
 */
export async function payOrder(order: PaymentOrder): Promise<PayOutcome> {
  let result: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string };

  if (order.gateway === "RAZORPAY") {
    try {
      const r = await RazorpayCheckout.open({
        key: order.keyId,
        order_id: order.razorpayOrderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: order.name,
        description: order.description,
        prefill: { name: order.prefill.name ?? undefined, contact: order.prefill.contact ?? undefined },
        readonly: { contact: true },
        theme: { color: BRAND_ORANGE },
        timeout: 600
      });
      result = {
        razorpayOrderId: r.razorpay_order_id ?? order.razorpayOrderId,
        razorpayPaymentId: r.razorpay_payment_id,
        razorpaySignature: r.razorpay_signature ?? ""
      };
    } catch (e) {
      const err = e as PaymentErrorData;
      if (isCancel(err)) return { kind: "CANCELLED", message: "Payment cancelled." };
      throw new Error(friendly(err));
    }
  } else if (order.gateway === "SIMULATED" && !isProductionBuild) {
    // Development API: same server flow, the "checkout" is simulated by the backend.
    result = await simulateCheckout(order.razorpayOrderId, "success");
  } else {
    throw new Error("Payments are not available right now. Please try again later.");
  }

  try {
    const v = await verifyPayment(result);
    return v.status === "PAID"
      ? { kind: "PAID", message: v.message }
      : { kind: "PENDING", message: v.message || "Payment received – confirming with the bank…" };
  } catch (e) {
    // The gateway has the payment; the server webhook / reconcile job confirms it even if this call failed.
    if (e instanceof ApiError && (e.status === null || e.status >= 500)) {
      return { kind: "PENDING", message: "Payment received – confirming. This can take a minute." };
    }
    throw e;
  }
}

export const paySubscription = async () => payOrder(await createSubscriptionOrder());
export const payForCategory = async (categoryId: number) => payOrder(await createCategoryOrder(categoryId));
export const payPlanAhead = async () => payOrder(await createPlanAheadOrder());
