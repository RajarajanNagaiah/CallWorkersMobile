import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { AuthResponse, Role, WorkerAccess } from "../api/types";
import { secureStorage } from "../utils/secureStorage";

export interface Session {
  token: string;
  role: Role;
  userId: number;
  mobileNumber: string;
  /** ISO UTC. The API has no refresh token: after this the user logs in again. */
  expiresAtUtc: string;
  workerAccess: WorkerAccess | null;
}

interface AuthState {
  session: Session | null;
  hydrated: boolean;
  /** Shown once on the login screen after an automatic sign-out (expired token, 401). */
  signOutReason: string | null;
  signIn: (auth: AuthResponse, role: Role) => void;
  signOut: (reason?: string) => void;
  setWorkerAccess: (access: WorkerAccess) => void;
  clearSignOutReason: () => void;
}

export const isSessionExpired = (s: Session, now = Date.now()) => {
  const expires = Date.parse(s.expiresAtUtc.endsWith("Z") ? s.expiresAtUtc : `${s.expiresAtUtc}Z`);
  return Number.isNaN(expires) || expires - 30_000 <= now;   // 30 s margin
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      session: null,
      hydrated: false,
      signOutReason: null,
      signIn: (auth, role) =>
        set({
          signOutReason: null,
          session: {
            token: auth.accessToken,
            role,
            userId: auth.userId,
            mobileNumber: auth.mobileNumber,
            expiresAtUtc: auth.expiresAtUtc,
            workerAccess: auth.workerAccess ?? null
          }
        }),
      signOut: (reason) => set({ session: null, signOutReason: reason ?? null }),
      setWorkerAccess: (access) => set((s) => (s.session ? { session: { ...s.session, workerAccess: access } } : s)),
      clearSignOutReason: () => set({ signOutReason: null })
    }),
    {
      name: "cw.session",
      storage: createJSONStorage(() => secureStorage),
      partialize: (s) => ({ session: s.session }),
      onRehydrateStorage: () => (state, error) => {
        if (error) console.warn("Session could not be read; starting at login.", error);
        // Expired while the app was closed → start at login.
        if (state?.session && isSessionExpired(state.session)) {
          useAuthStore.setState({ session: null, signOutReason: "Your session has expired. Please log in again." });
        }
        useAuthStore.setState({ hydrated: true });
      }
    }
  )
);
