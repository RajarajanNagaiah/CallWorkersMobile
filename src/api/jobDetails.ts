import { api } from "./client";
import type { JobSettings, UploadedAttachment } from "./types";
import { useAuthStore } from "../store/authStore";
import { getApiBaseUrl } from "../store/settingsStore";

/** What the app should show for job details and prices (admin settings). */
export const getJobSettings = async () => (await api.get<JobSettings>("/api/app/job-settings")).data;

/**
 * Upload one photo (JPEG) or voice note (m4a) before "Find worker". The server checks the real file type and
 * removes the photo's hidden location data. Returns the id to send in attachmentIds.
 */
export async function uploadAttachment(file: { uri: string; name: string; type: string }, kind: "PHOTO" | "VOICE", durationSeconds?: number) {
  const form = new FormData();
  // React Native's FormData takes { uri, name, type } for a local file.
  form.append("File", file as unknown as Blob);
  form.append("Kind", kind);
  if (durationSeconds !== undefined) form.append("DurationSeconds", String(durationSeconds));
  return (
    await api.post<UploadedAttachment>("/api/customers/attachments", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 60_000,
      transformRequest: (d) => d   // keep FormData as it is (axios would try to serialise it)
    })
  ).data;
}

/** Remove an upload that is not part of a booking yet. */
export const deleteAttachment = async (attachmentId: number) => {
  await api.delete(`/api/customers/attachments/${attachmentId}`);
};

/** Full address and login header for an attachment URL from the API (images and audio load it directly). */
export function attachmentSource(url: string): { uri: string; headers: Record<string, string> } {
  const token = useAuthStore.getState().session?.token;
  return {
    uri: `${getApiBaseUrl().replace(/\/+$/, "")}${url}`,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "X-Tunnel-Skip-AntiPhishing-Page": "true" }
  };
}
