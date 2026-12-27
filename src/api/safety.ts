import { api } from "./client";
import type { AdminSafetyDetail, AdminSafetyItem, Paged, SosStatus } from "./types";

export interface SosPosition {
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  capturedAt?: string;
}

/** Press SOS on a booking (customer of the booking or its worker). Repeating it updates the same open alert. */
export const raiseSos = async (bookingId: number, position: SosPosition | null, note?: string) =>
  (
    await api.post<SosStatus>(`/api/safety/bookings/${bookingId}/sos`, {
      latitude: position?.latitude ?? null,
      longitude: position?.longitude ?? null,
      accuracyMeters: position?.accuracyMeters ?? null,
      capturedAt: position?.capturedAt ?? null,
      note: note?.trim() || null
    })
  ).data;

export const getSos = async (bookingId: number) => (await api.get<SosStatus>(`/api/safety/bookings/${bookingId}/sos`)).data;

// ───────────── admin
/** status: OPEN / ACKNOWLEDGED / RESOLVED / UNRESOLVED / ALL */
export const listSafetyIncidents = async (status = "ALL", page = 1) =>
  (await api.get<Paged<AdminSafetyItem>>("/api/admin/safety/incidents", { params: { status, page, pageSize: 30 } })).data;

export const getSafetyIncident = async (incidentId: number) =>
  (await api.get<AdminSafetyDetail>(`/api/admin/safety/incidents/${incidentId}`)).data;

export const acknowledgeSafetyIncident = async (incidentId: number) =>
  (await api.post<AdminSafetyDetail>(`/api/admin/safety/incidents/${incidentId}/acknowledge`)).data;

export const resolveSafetyIncident = async (incidentId: number, note: string) =>
  (await api.post<AdminSafetyDetail>(`/api/admin/safety/incidents/${incidentId}/resolve`, { note: note.trim() })).data;
