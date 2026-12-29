import { api } from "./client";
import type {
  AdminArea,
  AdminScopeReport,
  AdminLiveMap,
  AreaCheck,
  AreaDemandRow,
  AreaHistoryItem,
  AreaSummary,
  JoinWaitlistRequest,
  PriceGuide,
  SaveAreaRequest,
  ScopeReason,
  StrikeAlert,
  UploadedAttachment,
  WorkerJob,
  WorkerStrike
} from "./types";

// ═════════════════════════ Launch areas (customer / worker)

/** Can a booking be made at this point? (LIVE area only.) */
export const checkArea = async (latitude: number, longitude: number) =>
  (await api.get<AreaCheck>("/api/areas/check", { params: { latitude, longitude } })).data;

/** Areas that are LIVE or coming soon (not hidden). */
export const listAreas = async () => (await api.get<AreaSummary[]>("/api/areas")).data;

/** "Notify me": saved at about 1 km; a push comes when an area near it goes LIVE. */
export const joinWaitlist = async (request: JoinWaitlistRequest) =>
  (await api.post<{ saved: boolean; message: string }>("/api/areas/waitlist", request)).data;

// ═════════════════════════ Quick messages on a price (ready-made codes only)

export const sendCustomerQuoteMessage = async (bookingId: number, quoteId: number, code: string) => {
  await api.post(`/api/customers/bookings/${bookingId}/quotes/${quoteId}/messages`, { code });
};

export const sendWorkerQuoteMessage = async (quoteId: number, code: string) => {
  await api.post(`/api/workers/dispatch/quotes/${quoteId}/messages`, { code });
};

/** Usual labour price nearby + travel rule, shown before "Find worker". */
export const getPriceGuide = async (categoryId: number, latitude?: number, longitude?: number) =>
  (await api.get<PriceGuide>("/api/customers/price-guide", { params: { categoryId, latitude, longitude } })).data;

// ═════════════════════════ After the price is locked: worker

/** A photo of the shop bill (MATERIAL_BILL) or of the work (SCOPE_REPORT), linked to this job. */
export async function uploadJobPhoto(requestId: number, purpose: "MATERIAL_BILL" | "SCOPE_REPORT", file: { uri: string; name: string; type: string }) {
  const form = new FormData();
  form.append("File", file as unknown as Blob);
  form.append("Kind", "PHOTO");
  return (
    await api.post<UploadedAttachment>(`/api/workers/jobs/${requestId}/photos`, form, {
      params: { purpose },
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 60_000,
      transformRequest: (d) => d
    })
  ).data;
}

/** The worker paid for materials: amount at cost + bill photo. The customer approves it. */
export const addMaterialBill = async (requestId: number, amount: number, note: string | null, attachmentId: number | null) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/material-bills`, { amount, note, attachmentId })).data;

export const cancelMaterialBill = async (requestId: number, billId: number) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/material-bills/${billId}/cancel`)).data;

/** "Job is different": the price stays; the customer chooses described work only, or ending with the travel charge. */
export const reportScope = async (requestId: number, reason: ScopeReason, note: string | null, attachmentId: number | null) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/scope-report`, { reason, note, attachmentId })).data;

export const withdrawScope = async (requestId: number) =>
  (await api.post<WorkerJob>(`/api/workers/jobs/${requestId}/scope-report/withdraw`)).data;

// ═════════════════════════ After the price is locked: customer

export const answerMaterialBill = async (bookingId: number, billId: number, approve: boolean) => {
  await api.post(`/api/customers/bookings/${bookingId}/material-bills/${billId}/${approve ? "approve" : "refuse"}`);
};

/** DESCRIBED_ONLY = do only the work I described (same price); END = end now, I pay the travel charge. */
export const answerScope = async (bookingId: number, reportId: number, choice: "DESCRIBED_ONLY" | "END") => {
  await api.post(`/api/customers/bookings/${bookingId}/scope-report/${reportId}/answer`, { choice });
};

/** Booking photo URL (customer of the booking, assigned worker or admin). */
export const bookingPhotoUrl = (bookingId: number, attachmentId: number) => `/api/bookings/${bookingId}/attachments/${attachmentId}`;

// ═════════════════════════ Admin: areas

export const adminListAreas = async () => (await api.get<AdminArea[]>("/api/admin/areas")).data;
export const adminAreaHistory = async (localityId: number) =>
  (await api.get<AreaHistoryItem[]>(`/api/admin/areas/${localityId}/history`)).data;
export const adminAreaDemand = async (take = 50) =>
  (await api.get<AreaDemandRow[]>("/api/admin/areas/demand", { params: { take } })).data;
export const adminLiveMap = async () => (await api.get<AdminLiveMap>("/api/admin/areas/live")).data;
export const adminCreateArea = async (area: SaveAreaRequest) => (await api.post<AdminArea>("/api/admin/areas", area)).data;
export const adminUpdateArea = async (localityId: number, area: SaveAreaRequest) =>
  (await api.put<AdminArea>(`/api/admin/areas/${localityId}`, area)).data;
/** LIVE sends "now open" to everyone who tapped Notify me nearby. */
export const adminSetAreaStatus = async (localityId: number, status: string, note?: string) =>
  (await api.post<AdminArea>(`/api/admin/areas/${localityId}/status`, { status, note: note || undefined })).data;

// ═════════════════════════ Admin: strikes, "job is different" reports, fixed prices

export const adminListStrikes = async (days = 30, workerId?: number) =>
  (await api.get<WorkerStrike[]>("/api/admin/strikes", { params: { days, workerId } })).data;
export const adminStrikeAlerts = async () => (await api.get<StrikeAlert[]>("/api/admin/strikes/alerts")).data;
export const adminVoidStrike = async (strikeId: number, reason: string) => {
  await api.post(`/api/admin/strikes/${strikeId}/void`, { reason });
};
export const adminAddStrike = async (workerId: number, note: string, bookingId?: number) => {
  await api.post(`/api/admin/workers/${workerId}/strikes`, { note, bookingId });
};
export const adminScopeReports = async (unreviewed = true) =>
  (await api.get<AdminScopeReport[]>("/api/admin/scope-reports", { params: { unreviewed } })).data;
export const adminReviewScope = async (reportId: number, note: string) => {
  await api.post(`/api/admin/scope-reports/${reportId}/review`, { note });
};
/** null removes the fixed price (workers send their own price again). */
export const adminSetFixedPrice = async (categoryId: number, fixedPrice: number | null) => {
  await api.put(`/api/admin/categories/${categoryId}/fixed-price`, { fixedPrice });
};
