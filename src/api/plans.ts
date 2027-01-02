import { api } from "./client";
import type { PaymentOrder } from "./types";

/* Worker: both plans side by side – ⚡ Now (₹500) and 📅 Plan ahead (2027-01-01). */

export type PlanStatus = "ACTIVE" | "EXPIRED" | "NONE" | "CANCELLED" | "PENDING" | string;

export interface PlanCard {
  status: PlanStatus;
  monthlyFee: number;
  expiryDate: string | null;
  daysLeft: number | null;
  canPay: boolean;
  payNote: string | null;
}

export interface WorkerPlans {
  planAheadAvailable: boolean;
  planAheadRequired: boolean;
  now: PlanCard;
  planAhead: PlanCard;
}

export const getWorkerPlans = async () => (await api.get<WorkerPlans>("/api/workers/plans")).data;

/** One month of 📅 Plan ahead. The server decides the amount and verifies the payment. */
/**
 * DEVELOPMENT ONLY: the server pays one month through its real order → verify flow with the simulated gateway.
 * The server answers 404 outside Development, so this can never mark a real payment as paid.
 */
export const mockPayNow = async () => (await api.post<{ message?: string }>("/api/workers/subscription/mock-pay")).data;
export const mockPayPlanAhead = async () => (await api.post<{ message?: string }>("/api/workers/plans/plan-ahead/mock-pay")).data;

export const createPlanAheadOrder = async () => (await api.post<PaymentOrder>("/api/workers/plans/plan-ahead/order")).data;
