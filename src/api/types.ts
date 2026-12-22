// Shapes returned by the CALLWORKERS API (camelCase JSON). Only fields the app uses are typed.

export type Role = "CUSTOMER" | "WORKER";

/** GET /api/workers/subscription/access and workerAccess in the worker login response. */
export interface WorkerAccess {
  subscriptionStatus: "PENDING" | "ACTIVE" | "EXPIRED" | "CANCELLED" | string;
  paymentRequired: boolean;
  amount: number;
  currency: string;
  /** Last valid day (IST date, yyyy-MM-dd); null if never paid. */
  expiryDate: string | null;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED" | string;
  isApproved: boolean;
  rejectionReason: string | null;
  canManageWork: boolean;
  canGoAvailable: boolean;
  nextStep: "PAY_SUBSCRIPTION" | "AWAIT_APPROVAL" | "READY" | string;
  message: string;
}

/** POST …/auth/verify-otp. */
export interface AuthResponse {
  userId: number;
  mobileNumber: string;
  userType: Role | "ADMIN";
  accessToken: string;
  expiresAtUtc: string;
  workerAccess?: WorkerAccess;
}

/** POST …/send-otp and POST /api/workers/auth/register (developmentOtp only when the API runs in Development). */
export interface OtpSentResponse {
  message: string;
  developmentOtp?: string | null;
}

export interface WorkerRegisterRequest {
  fullName: string;
  mobileNumber: string;
  experienceYears?: number | null;
  about?: string | null;
}

export interface CustomerProfile {
  customerId: number;
  mobileNumber: string;
  fullName: string | null;
  profileImageUrl: string | null;
  createdAt: string;
}

export interface WorkerProfile {
  workerId: number;
  fullName: string | null;
  mobileNumber: string;
  profileImageUrl: string | null;
  experienceYears: number | null;
  about: string | null;
  verificationStatus: string;
  isApproved: boolean;
}

// ------------------------------------------------------------------ Module 2: categories and bookings

/** GET /api/categories (active only, ordered by displayOrder). */
export interface Category {
  categoryId: number;
  parentCategoryId: number | null;
  parentCategoryName: string | null;
  categoryName: string;
  categorySlug: string;
  description: string | null;
  displayOrder: number;
}

export type LocationSource = "GPS" | "MAP" | "ADDRESS";

/** POST /api/customers/bookings ("Find Worker"). No worker is chosen by the customer. */
export interface CreateBookingRequest {
  categoryId: number;
  locationSource: LocationSource;
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  /** ISO 8601 – when the phone took the fix. */
  capturedAt?: string;
  addressId?: number;
  notes?: string;
  /** One GUID per "Find Worker" tap; the same value when that tap is retried. */
  idempotencyKey: string;
}

/** SEARCHING · ASSIGNED · NO_WORKER_AVAILABLE · CANCELLED · COMPLETED */
export type BookingStatus = "SEARCHING" | "ASSIGNED" | "NO_WORKER_AVAILABLE" | "CANCELLED" | "COMPLETED";

export interface TierResult {
  tier: number;
  fromKm: number;
  toKm: number;
  workersInvited: number;
  /** ACCEPTED / TIMED_OUT / NO_ELIGIBLE_WORKERS / CANCELLED; null while running. */
  outcome: string | null;
  startedAt: string;
  endedAt: string | null;
}

export interface DispatchProgress {
  attemptNo: number;
  sessionStatus: string;
  /** 0 = starting, 1–3 = tier being searched. */
  currentTier: number;
  totalTiers: number;
  searchFromKm: number | null;
  searchToKm: number | null;
  tierEndsAt: string | null;
  secondsLeftInTier: number | null;
  startedAt: string;
  endedAt: string | null;
  tiers: TierResult[];
}

export interface AssignedWorker {
  workerId: number;
  fullName: string;
  averageRating: number | null;
  totalRatings: number;
  requestId: number;
  assignmentStatus: string;
  /** Only while the job is active. */
  mobileNumber: string | null;
  locationSharedAt: string | null;
}

export interface BookingTimelineItem {
  fromStatus: string | null;
  toStatus: string;
  lifecycleStatus: string;
  changedBy: string;
  reason: string | null;
  at: string;
}

export interface Booking {
  bookingId: number;
  status: BookingStatus | string;
  lifecycleStatus: string;
  categoryId: number;
  categoryName: string;
  location: {
    source: string;
    latitude: number;
    longitude: number;
    accuracyMeters: number | null;
    addressId: number | null;
    capturedAt: string;
  };
  notes: string | null;
  createdAt: string;
  closedAt: string | null;
  dispatch: DispatchProgress | null;
  worker: AssignedWorker | null;
  /** SHARE_LOCATION, CANCEL */
  allowedActions: string[];
  timeline: BookingTimelineItem[] | null;
  isReplay: boolean;
}

// ------------------------------------------------------------------ SignalR (/hubs/dispatch) customer events

export interface DispatchProgressEvent {
  eventId: string;
  occurredAt: string;
  bookingId: number;
  /** SEARCH_STARTED · TIER_STARTED · TIER_TIMED_OUT */
  stage: string;
  tier: number | null;
  fromKm: number | null;
  toKm: number | null;
  invitedWorkers: number | null;
  deadlineAt: string | null;
}

export interface WorkerAssignedEvent {
  eventId: string;
  occurredAt: string;
  bookingId: number;
  requestId: number;
  workerId: number;
  workerName: string;
  workerMobile: string | null;
  averageRating: number | null;
  totalRatings: number;
}

export interface BookingStatusEvent {
  eventId: string;
  occurredAt: string;
  bookingId: number;
  status: string;
  lifecycleStatus: string;
  reason: string | null;
}
