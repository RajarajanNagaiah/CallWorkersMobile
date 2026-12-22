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
  setCategory: (category: Pick<Category, "categoryId" | "categoryName">) => void;
  setLocation: (location: DraftLocation | null) => void;
  reset: () => void;
}

export const useBookingDraft = create<BookingDraftState>()((set) => ({
  category: null,
  location: null,
  setCategory: (category) => set({ category }),
  setLocation: (location) => set({ location }),
  reset: () => set({ category: null, location: null })
}));
