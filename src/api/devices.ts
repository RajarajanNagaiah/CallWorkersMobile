import { api } from "./client";

/** POST /api/devices – after login, on a new Firebase token, and when the permission changes. */
export const registerDevice = async (body: {
  token: string;
  platform: "ANDROID" | "IOS";
  appVersion?: string | null;
  notificationsEnabled: boolean;
}) => {
  await api.post("/api/devices", body);
};

/**
 * DELETE /api/devices – on logout: this phone stops receiving the user's notifications.
 * The session token is passed in because logout clears the session before this call finishes.
 * Short timeout: logout never waits for a slow or unreachable server.
 */
export const unregisterDevice = async (token: string, sessionToken: string) => {
  await api.delete("/api/devices", {
    data: { token },
    timeout: 5_000,
    headers: { Authorization: `Bearer ${sessionToken}` }
  });
};
