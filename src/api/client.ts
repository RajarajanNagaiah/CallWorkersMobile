import { create, isAxiosError, type AxiosError } from "axios";

import { guardAdminChange } from "../admin/changeGuard";
import { useAuthStore } from "../store/authStore";
import { getApiBaseUrl } from "../store/settingsStore";

/** Every API failure is turned into this shape: the screens only show `message` (and field errors on forms). */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly code: string | null = null,
    public readonly fieldErrors: Record<string, string[]> = {},
    public readonly data: unknown = null
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isNetworkError() {
    return this.status === null;
  }
}

export const api = create({
  timeout: 15_000,
  headers: {
    Accept: "application/json",
    // Visual Studio Dev Tunnels: skip the browser warning page so the API answers with JSON (ignored by other hosts).
    "X-Tunnel-Skip-AntiPhishing-Page": "true"
  }
});

api.interceptors.request.use((config) => {
  config.baseURL = config.baseURL ?? getApiBaseUrl();   // a call may pass its own (Server settings test)
  const token = useAuthStore.getState().session?.token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Admin setting changes: "Are you sure?" + reason before the request is sent (see admin/changeGuard.ts).
api.interceptors.request.use(guardAdminChange);

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const apiError = toApiError(error);
    // 401 on an authenticated call = token expired / invalid → back to login (no refresh token in the API).
    if (apiError.status === 401 && error.config?.headers?.Authorization) {
      useAuthStore.getState().signOut("Your session has expired. Please log in again.");
    }
    return Promise.reject(apiError);
  }
);

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (!isAxiosError(error)) return new ApiError(error instanceof Error ? error.message : "Something went wrong.", null);

  if (!error.response) {
    const timedOut = error.code === "ECONNABORTED" || error.code === "ETIMEDOUT";
    return new ApiError(
      timedOut
        ? "The server took too long to answer. Please try again."
        : `Cannot reach the server (${getApiBaseUrl()}). Check the Wi-Fi and that the API is running.`,
      null
    );
  }

  const { status, data } = error.response;
  const body = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
  const code = typeof body.code === "string" ? body.code : null;

  // ASP.NET validation problem: { title, errors: { Field: ["…"] } }
  const fieldErrors: Record<string, string[]> = {};
  if (body.errors && typeof body.errors === "object") {
    for (const [key, value] of Object.entries(body.errors as Record<string, unknown>)) {
      if (Array.isArray(value)) fieldErrors[key.charAt(0).toLowerCase() + key.slice(1)] = value.map(String);
    }
  }

  const firstFieldError = Object.values(fieldErrors)[0]?.[0];
  const message =
    (typeof body.message === "string" && body.message) ||
    firstFieldError ||
    (status === 429 ? "Too many attempts. Please wait a minute and try again." : null) ||
    (status === 403 ? "You are not allowed to do this." : null) ||
    (typeof body.title === "string" && body.title) ||
    `Request failed (${status}).`;

  return new ApiError(message, status, code, fieldErrors, data);
}
