import { create } from "zustand";

import type { Category } from "../api/types";

/** Where the service is needed. GPS = phone's current position; MAP = pin the customer placed. */
export interface DraftLocation {
  source: "GPS" | "MAP";
  latitude: number;
  longitude: number;
  /** GPS only (metres). */
  accuracyMeters: number | null;
  /** When the fix was taken / the pin was placed (ms since epoch). */
  capturedAt: number;
}

/**
 * The "Find Worker" form while the customer moves between Category → Location → Map screens.
 * Kept in memory only: the exact location is not written to the phone's storage.
 */
interface BookingDraftState {
  category: Pick<Category, "categoryId" | "categoryName"> | null;
  location: DraftLocation | null;
  /** "Same worker again" (2026-12-31): this worker gets the job alone first. Cleared by choosing a service normally. */
  preferredWorker: { workerId: number; name: string; seconds: number } | null;
  setCategory: (category: Pick<Category, "categoryId" | "categoryName">) => void;
  setLocation: (location: DraftLocation | null) => void;
  /** Same worker again: the service of the old job plus the worker to ask first. */
  setSameWorker: (category: Pick<Category, "categoryId" | "categoryName">, worker: { workerId: number; name: string; seconds: number }) => void;
  clearPreferredWorker: () => void;
  /** The last booking made with a chosen worker – kept after reset so the search screen can say "Asking … first". */
  askedFirst: { bookingId: number; name: string } | null;
  setAskedFirst: (v: { bookingId: number; name: string } | null) => void;
  reset: () => void;
}

export const useBookingDraft = create<BookingDraftState>()((set) => ({
  category: null,
  location: null,
  preferredWorker: null,
  setCategory: (category) => set({ category, preferredWorker: null }),
  setLocation: (location) => set({ location }),
  setSameWorker: (category, worker) => set({ category, preferredWorker: worker }),
  clearPreferredWorker: () => set({ preferredWorker: null }),
  askedFirst: null,
  setAskedFirst: (askedFirst) => set({ askedFirst }),
  reset: () => set({ category: null, location: null, preferredWorker: null })
}));
