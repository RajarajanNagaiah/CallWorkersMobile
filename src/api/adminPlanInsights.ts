import { api } from "./client";

/* Step 5 (2027-01-02): admin ⚡ / 📅 / both views. Cached on the server for 1 minute. Income: Main admin only. */

export interface PlanGap { category: string; area: string; requests: number }

export interface PlanTiles {
  waitingForPrices: number; oldestWaitingDays: number; newToday: number;
  pricesNotChosen: number; pricesWaiting: number;
  confirmed: number; confirmedThisMonth: number;
  visitsToday: number; visitsThisWeek: number;
  problems: number; noPrice48h: number; workersWithPlan: number;
  gaps: PlanGap[]; updatedAt: string;
}

export type FunnelKey = "REQUESTS" | "GOT_PRICE" | "CHOSEN" | "FIRST_VISIT" | "ALL_DONE";
export interface PlanFunnel {
  days: number; enoughData: boolean; steps: { key: FunnelKey; count: number }[];
  stillGoing: number; priceVsBudgetPercent: number | null; updatedAt: string;
}

export interface PlanUpcoming {
  days: number; visits: number; byCategory: { category: string; visits: number }[];
  renewNowWorkers: number; renewPlanWorkers: number; renewAmount: number | null;
  gaps: PlanGap[]; updatedAt: string;
}

export interface IncomeSplit {
  month: string; nowIncome: number; nowPayments: number; nowIncomeLastMonth: number;
  planIncome: number; planPayments: number; nowOnlyWorkers: number; bothWorkers: number;
  endingIn7Days: { workerId: number; name: string; category: string | null; plans: "NOW" | "PLAN" | "BOTH"; daysLeft: number }[];
  updatedAt: string;
}

export const getPlanAccess = async () => (await api.get<{ canSeeMoney: boolean }>("/api/admin/plan-insights/access")).data;
export const getPlanTiles = async () => (await api.get<PlanTiles>("/api/admin/plan-insights/tiles")).data;
export const getPlanFunnel = async (days: number) => (await api.get<PlanFunnel>("/api/admin/plan-insights/funnel", { params: { days } })).data;
export const getPlanUpcoming = async (days: number) => (await api.get<PlanUpcoming>("/api/admin/plan-insights/upcoming", { params: { days } })).data;
export const getIncomeSplit = async () => (await api.get<IncomeSplit>("/api/admin/plan-insights/income")).data;
