// Shapes returned by the CALLWORKERS API (camelCase JSON). Only fields the app uses are typed.

export type Role = "CUSTOMER" | "WORKER" | "ADMIN";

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
  /** Fixed labour price (admin); null = workers send their own price. */
  fixedPrice?: number | null;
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
  /** Job details: text written from the customer's voice. */
  voiceTranscript?: string;
  /** Job details: photos / voice note uploaded first (POST /api/customers/attachments). */
  attachmentIds?: number[];
  /** One GUID per "Find Worker" tap; the same value when that tap is retried. */
  idempotencyKey: string;
  /** "Same worker again": this worker alone gets the job for the first 30 s, then the normal search runs. */
  preferredWorkerId?: number;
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

export interface SearchSupply {
  /** FREE · ALL_BUSY · ALL_OFFLINE · NONE_JOINED */
  state: string;
  online: number;
  busy: number;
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
  /** Seconds since the search started (while searching) or how long it lasted (after it ended). Older API: missing. */
  secondsSearched?: number;
  /** While nobody is free yet (tier 0): seconds the search still waits for someone to come online. */
  waitSecondsLeft?: number | null;
  /** While searching: workers of this service near the place right now (counts only). */
  supply?: SearchSupply | null;
  /** After NO_WORKER_AVAILABLE: NONE_JOINED · ALL_OFFLINE · ALL_BUSY · NO_ANSWER (null for older searches). */
  noWorkerReason?: string | null;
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

/** Price modes A / B: what was agreed (amount null + visit charge = "see first"). */
export interface BookingPrice {
  pricingMode: number;
  agreedAmount: number | null;
  visitCharge: number | null;
  /** Amount the job ended with (agreed / approved price, or the visit charge when visitOnly). */
  finalAmount?: number | null;
  /** The customer refused a new price at the place: visit charge only, job ended. */
  visitOnly?: boolean;
  /** "See first" job still waiting for the worker's price at the place. */
  needsPrice?: boolean;
  /** A new price waiting for the customer's answer. */
  pendingChange?: PendingPriceChange | null;
  /** Worker: "Change price" is possible now. */
  canChangePrice?: boolean;
  // ── price lock (server works these out; the app only shows them)
  /** The worker's labour part of the agreed price. */
  labourAmount?: number | null;
  /** km × rate (first km free, capped); fixed once the price is agreed. */
  travelCharge?: number | null;
  travelDistanceKm?: number | null;
  /** The price is locked: no change until the job is completed. */
  priceLocked?: boolean;
  /** Sum of the material bills the customer approved (paid at cost). */
  materialsApproved?: number;
  /** What the customer pays: locked price (or travel only) + approved bills. */
  totalToPay?: number | null;
  /** Owed when the customer cancelled after the worker set off. */
  cancellationCharge?: number | null;
  materialBills?: MaterialBill[];
  scopeReport?: ScopeReport | null;
  /** Worker: "Add materials bill" is possible now. */
  canAddMaterialBill?: boolean;
  /** Worker: "Job is different" is possible now. */
  canReportScope?: boolean;
  materialsNote?: string;
}

export type MaterialBillStatus = "PENDING" | "APPROVED" | "REFUSED" | "CANCELLED";

/** A shop bill the worker paid for materials; the customer approves it. */
export interface MaterialBill {
  billId: number;
  amount: number;
  note: string | null;
  status: MaterialBillStatus | string;
  attachmentId: number | null;
  addedAt: string;
}

export type ScopeReason = "MORE_WORK" | "DIFFERENT_WORK" | "UNSAFE" | "OTHER";

/** "Job is different": the worker found other work than described. The price stays; the customer chooses. */
export interface ScopeReport {
  reportId: number;
  reason: ScopeReason | string;
  note: string | null;
  attachmentId: number | null;
  /** OPEN · DESCRIBED_ONLY · ENDED · WITHDRAWN */
  status: string;
  reportedAt: string;
}

export interface PendingPriceChange {
  changeId: number;
  oldAmount: number | null;
  newAmount: number;
  reason: string;
  requestedAt: string;
}

export interface Booking {
  /** Price modes: null when price mode was Off for this booking. */
  price?: BookingPrice | null;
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
  /** The customer's rating (null = not rated). "RATE" is in allowedActions while it can be given. */
  rating?: BookingRating | null;
  /** Voice transcript, photos and voice note (null = none). */
  jobDetails?: JobDetailsView | null;
  /** Payment confirmation (money paid directly to the worker): JOB and / or CANCEL_CHARGE. */
  payments?: PaymentView[];
}

/** Module 7: the customer's 1–5 star rating of the worker for one completed job. */
export interface BookingRating {
  stars: number;
  comment: string | null;
  createdAt: string;
  /** Quick tags (ON_TIME, CLEAN_WORK, POLITE, FAIR_PRICE, EXPLAINED_WELL); missing on older servers. */
  tags?: string[];
}

/** GET /api/customers/bookings (newest first). */
export interface BookingListResponse {
  page: number;
  pageSize: number;
  items: Booking[];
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

// ------------------------------------------------------------------ Module 3: worker online + invitations

/** GET/PUT /api/workers/availability(/status). effectiveStatus: AVAILABLE_* · BUSY · OFFLINE. */
export interface WorkerAvailability {
  status: string;
  effectiveStatus: string;
  isExpired: boolean;
  isAvailable: boolean;
  arrivalWithinMinutes: number | null;
  availableFrom: string | null;
  availableUntil: string | null;
  updatedAt: string | null;
}

/** PUT /api/workers/location (worker's own position; only the latest is stored). */
export interface WorkerLocationRequest {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  /** ISO 8601 – when the phone took the fix. */
  recordedAt?: string;
}

/** An open invitation. No customer name, number or exact location before acceptance. */
export interface WorkerInvitation {
  invitationId: number;
  bookingId: number;
  categoryId: number;
  categoryName: string;
  notes: string | null;
  /** Straight-line distance at invite time (not road distance). */
  distanceKm: number;
  tier: number;
  sentAt: string;
  expiresAt: string;
  secondsLeft: number;
  /** Voice transcript, photos and voice note (null = none). */
  jobDetails?: JobDetailsView | null;
  /** 0 = Off (Accept takes the job); 1 = A / 2 = B: send a price, the customer chooses. */
  priceMode?: number;
  /** The worker's saved price for this service, to fill the price form (null = none). */
  suggestedPrice?: WorkerRate | null;
  visitChargeEnabled?: boolean;
  /** How long the customer has to decide after the price is sent. */
  customerDecisionSeconds?: number;
  /** Travel charge for this distance (added to the worker's labour price by the server). */
  travelCharge?: number | null;
  travelDistanceKm?: number;
  /** Price mode 3: fixed labour price of the service; Accept takes the job at fixedLabour + travel. */
  fixedLabour?: number | null;
  /** "See first" (price at the place) is allowed. */
  seeFirstEnabled?: boolean;
  /** Seconds the worker has to answer a lower-price ask. */
  counterAnswerSeconds?: number;
  materialsNote?: string;
}

export interface AcceptInvitationResponse {
  invitationId: number;
  bookingId: number;
  requestId: number;
  status: string;
  categoryId: number;
  categoryName: string;
  notes: string | null;
  distanceKm: number;
  customerName: string | null;
  customerMobile: string | null;
  nextStep: string;
  acceptedAt: string;
  replay: boolean;
}

/** GET /api/workers/jobs/active (204 = none). Job steps are Module 4. */
export interface WorkerJob {
  /** Price modes: null when price mode was Off for this booking. */
  price?: BookingPrice | null;
  requestId: number;
  bookingId: number;
  jobStatus: string;
  lifecycleStatus: string;
  categoryId: number;
  categoryName: string;
  notes: string | null;
  customerName: string | null;
  customerMobile: string | null;
  customerLocation: { latitude: number; longitude: number; sharedAt: string } | null;
  acceptedAt: string;
  onTheWayAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  /** ON_THE_WAY · ARRIVED · START · COMPLETE · CANCEL_JOB */
  allowedActions: string[];
  replay?: boolean;
  /** The customer's rating for a completed job (null = not rated yet). */
  rating?: BookingRating | null;
  /** Voice transcript, photos and voice note (null = none). */
  jobDetails?: JobDetailsView | null;
  /** After the location is shared: tap "On the way" by this time, or the job goes to another worker. */
  startBy?: string | null;
  startSecondsLeft?: number | null;
}

// SignalR worker events
export interface InvitationReceivedEvent {
  eventId: string;
  occurredAt: string;
  invitation: WorkerInvitation;
}

export interface InvitationClosedEvent {
  eventId: string;
  occurredAt: string;
  invitationId: number;
  bookingId: number;
  /** ASSIGNED_TO_ANOTHER_WORKER · EXPIRED · BOOKING_CANCELLED · SEARCH_ENDED … */
  reason: string;
}

export interface AssignmentConfirmedEvent {
  eventId: string;
  occurredAt: string;
  invitationId: number;
  bookingId: number;
  requestId: number;
}

// ------------------------------------------------------------------ Module 4: location consent, tracking, job steps

/** POST /api/customers/bookings/{id}/location-consent. BOOKING = the point used for the search. */
export interface LocationConsentRequest {
  consent: boolean;
  source?: "BOOKING" | "GPS" | "MAP";
  latitude?: number;
  longitude?: number;
  accuracyMeters?: number;
  capturedAt?: string;
}

/** GET /api/customers/bookings/{id}/worker-location (404 = not available). */
export interface BookingWorkerLocation {
  bookingId: number;
  workerId: number;
  lifecycleStatus: string;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  updatedAt: string;
  ageSeconds: number;
  /** Straight line to the service point, km. */
  distanceKm: number;
  estimatedRoadKm: number;
  /** Free estimate (distance / city speed); null once arrived. */
  etaMinutes: number | null;
  etaSource: string;
}

/** SignalR → customer: the assigned worker moved. */
export interface WorkerLocationEvent {
  eventId: string;
  occurredAt: string;
  bookingId: number;
  requestId: number;
  workerId: number;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  recordedAt: string;
}

/** SignalR → worker: a job changed (customer shared the location, cancelled …). */
export interface JobStatusEvent {
  eventId: string;
  occurredAt: string;
  requestId: number;
  bookingId: number;
  jobStatus: string;
  lifecycleStatus: string;
  reason: string | null;
}

/** Worker job steps (allowedActions of WorkerJob). */
export type WorkerJobAction = "ON_THE_WAY" | "ARRIVED" | "START" | "COMPLETE";

/** 409 / 400 answer of a refused lifecycle step. */
export interface LifecycleError {
  code: string;
  message: string;
  lifecycleStatus: string | null;
  allowedActions: string[];
}

// ───────────── Category pricing + OTP-first worker registration (2026-12-23)

/** POST /api/workers/auth/verify-otp for a number without a worker account: show the registration form. */
export interface WorkerNewUserResponse {
  isNewUser: true;
  mobileNumber: string;
  registrationToken: string;
  expiresInSeconds: number;
  message: string;
}

export const isNewWorker = (r: AuthResponse | WorkerNewUserResponse): r is WorkerNewUserResponse =>
  (r as WorkerNewUserResponse).isNewUser === true;

/** POST /api/workers/auth/complete-registration */
export interface CompleteWorkerRegistrationRequest {
  registrationToken: string;
  fullName: string;
  experienceYears?: number | null;
  about?: string | null;
  categoryIds: number[];
}

/** GET /api/subscription/pricing (anonymous). */
export interface CategoryPricing {
  baseMonthlyFee: number;
  extraCategoryFee: number;
  includedCategories: number;
  maxCategories: number;
  fees: { categories: number; monthlyFee: number }[];
}

export const monthlyFeeFor = (p: CategoryPricing, categories: number) =>
  p.baseMonthlyFee + p.extraCategoryFee * Math.max(0, categories - p.includedCategories);

/** GET /api/workers/services */
export interface WorkerServiceItem {
  workerServiceId: number;
  categoryId: number;
  categoryName: string;
  parentCategoryId: number | null;
  parentCategoryName: string | null;
  isActive: boolean;
}

/** GET /api/workers/services/quote?categoryId= */
export interface CategoryQuote {
  categoryId: number;
  categoryName: string;
  action: "FREE" | "FREE_SWAP" | "PAYMENT" | "NOT_ALLOWED" | string;
  amount: number;
  remainingDays: number | null;
  periodDays: number | null;
  paidUntil: string | null;
  currentCategories: number;
  maxCategories: number;
  nextMonthFeeAfter: number;
  code: string | null;
  message: string;
}

/** GET /api/workers/subscription (fields used by My services). */
export interface WorkerSubscription {
  subscriptionStatus: string;
  currentMonthlyFee: number;
  nextMonthFee: number;
  expiryDate: string | null;
  /** Renewal window open (last days before expiry) or not active. */
  canPayNow: boolean;
  activeCategories: number;
  paidCategories: number;
  includedCategories: number;
  maxCategories: number;
  extraCategoryFee: number;
}

// ───────────── Module 6 – payments (Razorpay / Simulated gateway)

/** POST /api/workers/subscription/payments/order (and …/category-order). */
export interface PaymentOrder {
  paymentOrderId: number;
  gateway: "RAZORPAY" | "SIMULATED" | string;
  keyId: string;
  razorpayOrderId: string;
  amount: number;
  amountPaise: number;
  currency: string;
  name: string;
  description: string;
  isRenewal: boolean;
  periodStart: string;
  periodEnd: string;
  expiresAt: string;
  reused: boolean;
  prefill: { name: string | null; contact: string | null };
}

/** POST /api/workers/subscription/payments/verify → PAID (200) or PENDING (202: webhook / reconcile confirms later). */
export interface PaymentStatus {
  status: "PAID" | "PENDING" | string;
  replay: boolean;
  message: string;
}

// ───────────── Admin (mobile admin module)

export interface Paged<T> {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  items: T[];
}

/** GET /api/admin/workers */
export interface AdminWorkerListItem {
  workerId: number;
  fullName: string | null;
  mobileNumber: string;
  isActive: boolean;
  verificationStatus: "PENDING" | "VERIFIED" | "REJECTED" | string;
  isApproved: boolean;
  isSuspended: boolean;
  subscriptionStatus: string | null;
  subscriptionExpiryDate: string | null;
  activeServiceCount: number;
  registeredAt: string;
}

/** GET /api/admin/workers/{id} */
export interface AdminWorkerDetail {
  workerId: number;
  fullName: string | null;
  mobileNumber: string;
  isActive: boolean;
  experienceYears: number | null;
  about: string | null;
  verificationStatus: string;
  isApproved: boolean;
  registeredAt: string;
  suspension: { suspendedAt: string; reason: string; suspendedByName: string | null } | null;
  subscriptionStatus: string | null;
  currentMonthlyFee: number | null;
  subscriptionExpiryDate: string | null;
  availabilityStatus: string | null;
  averageRating: number | null;
  totalRatings: number;
  services: { categoryId: number; categoryName: string }[];
  verificationHistory: {
    historyId: number;
    action: string;
    previousStatus: string;
    newStatus: string;
    remarks: string | null;
    actionByName: string | null;
    createdAt: string;
  }[];
}

// ───────────── Admin dashboard (Phase 15)
export interface AdminDashboard {
  generatedAt: string;
  today: string;
  onlineWorkers: number;
  /** Online with fresh GPS and a paid subscription – can really get a job now. (Older servers: missing.) */
  readyWorkers?: number;
  /** Admin setting: old GPS → offline after this many minutes (0 = off). */
  autoOfflineMinutes?: number;
  busyWorkers: number;
  searchingBookings: number;
  pendingApprovals: number;
  bookingsToday: { total: number; completed: number; cancelled: number; noWorkerAvailable: number; inProgress: number };
  monthRevenue: number;
  monthAverageRating: number | null;
  monthRatings: number;
  lowRatingsLast7Days: number;
  openSafetyIncidents: number;
}

/** GET /api/admin/dispatch/bookings – times have no offset and are UTC (use parseServerTime). */
export interface AdminBookingLogItem {
  bookingId: number;
  bookingStatus: string;
  categoryName: string;
  customerId: number;
  customerName: string | null;
  customerMobile: string | null;
  createdAt: string;
  closedAt: string | null;
  attempts: number;
  lastTier: number;
  invitationsSent: number;
  assignedWorkerName: string | null;
}

export interface AdminTierCandidate {
  workerId: number;
  fullName: string | null;
  distanceKm: number;
  isEligible: boolean;
  wasInvited: boolean;
  failedChecks: string[];
  availabilityStatus: string | null;
  locationAgeSeconds: number | null;
}

export interface AdminTierLog {
  tier: number;
  fromKm: number;
  toKm: number;
  startedAt: string;
  deadlineAt: string;
  endedAt: string | null;
  tierOutcome: string | null;
  eligibleWorkerCount: number;
  invitationCount: number;
  candidates: AdminTierCandidate[];
}

export interface AdminInvitationLog {
  invitationId: number;
  tier: number;
  workerId: number;
  workerName: string | null;
  distanceKm: number;
  invitationStatus: string;
  sentAt: string;
}

export interface AdminSessionLog {
  sessionId: number;
  attemptNo: number;
  sessionStatus: string;
  currentTier: number;
  assignedWorkerId?: number | null;
  assignedWorkerName: string | null;
  startedAt: string;
  assignedAt?: string | null;
  endedAt?: string | null;
  tiers: AdminTierLog[];
  invitations: AdminInvitationLog[];
}

export interface AdminBookingLog {
  bookingId: number;
  bookingStatus: string;
  categoryName: string;
  customerId: number;
  customerName: string | null;
  customerMobile: string | null;
  createdAt: string;
  closedAt: string | null;
  sessions: AdminSessionLog[];
  /** Activity log rows of this booking, oldest first (at most 300). */
  activities?: AdminActivityItem[];
  statusHistory: { historyId: number; fromStatus: string | null; toStatus: string; changedByRole: string; reason: string | null; at: string }[];
}

export interface AdminCustomerListItem {
  customerId: number;
  fullName: string | null;
  maskedMobile: string;
  isBlocked: boolean;
  bookings: number;
  activeBookingStatus: string | null;
  joinedAt: string;
}

export interface AdminCustomerDetail {
  customerId: number;
  fullName: string | null;
  maskedMobile: string;
  isBlocked: boolean;
  joinedAt: string;
  bookings: number;
  completed: number;
  cancelled: number;
  noWorkerAvailable: number;
  activeBookingId: number | null;
  canBlock: boolean;
  recentBookings: { bookingId: number; categoryName: string; status: string; createdAt: string; workerName: string | null; stars: number | null }[];
}

export interface AdminRatingItem {
  ratingId: number;
  stars: number;
  comment: string | null;
  createdAt: string;
  workerId: number;
  workerName: string | null;
  customerId: number;
  customerName: string | null;
  bookingId: number | null;
  categoryName: string;
}

export interface AdminRatings extends Paged<AdminRatingItem> {
  summary: { total: number; average: number | null; oneStar: number; twoStar: number; threeStar: number; fourStar: number; fiveStar: number };
}

export interface SubscriptionSummary {
  month: string;
  monthlyFee: number;
  activeWorkers: number;
  expiredWorkers: number;
  pendingWorkers: number;
  expiringIn7Days: number;
  netRevenue: number;
  payments: number;
  activations: number;
  renewals: number;
}

export interface RevenueMonth {
  month: string;
  payments: number;
  refunds: number;
  net: number;
  paymentCount: number;
}

export interface AdminPaymentItem {
  workerId: number;
  workerName: string | null;
  workerMobile: string | null;
  order: { paymentOrderId: number; amount: number; status: string; isRenewal: boolean; createdAt: string; lastErrorReason: string | null };
}

export interface ExpiringWorker {
  workerId: number;
  workerName: string | null;
  workerMobile: string | null;
  expiryDate: string | null;
  daysLeft: number | null;
  nextMonthFee: number;
}

export interface FeePolicy {
  monthlyFee: number;
  extraCategoryFee: number;
  includedCategories: number;
  maxCategories: number;
}

export interface AdminActivityItem {
  activityId: number;
  occurredAt: string;
  /** API / SYSTEM */
  source: string;
  actorRole: string;
  actorUserId: number | null;
  actorName: string | null;
  actorMobile: string | null;
  action: string;
  httpMethod: string | null;
  path: string | null;
  statusCode: number | null;
  succeeded: boolean;
  resultCode: string | null;
  bookingId: number | null;
  workerId: number | null;
  customerId: number | null;
  /** The JSON stored with the row (any shape). */
  details: unknown;
  durationMs: number | null;
  traceId: string | null;
  workerName: string | null;
  workerMobile: string | null;
  customerName: string | null;
  customerMobile: string | null;
}

/** GET /api/admin/activity-logs/report */
export interface AdminActivityReport {
  from: string;
  to: string;
  events: number;
  failed: number;
  noWorker: number;
  failures: { action: string; statusCode: number | null; resultCode: string | null; times: number }[];
  failedChecks: { check: string; times: number }[];
}

// ───────────── SOS (safety)
export interface SosStatus {
  incidentId: number;
  bookingId: number;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  pressCount: number;
  createdAt: string;
  acknowledgedAt: string | null;
  emergencyNumber: string;
  adminsAlerted: boolean;
}

export interface AdminSafetyItem {
  incidentId: number;
  bookingId: number;
  categoryName: string;
  raisedByRole: "CUSTOMER" | "WORKER";
  raisedByName: string | null;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
  pressCount: number;
  createdAt: string;
  lastPressedAt: string;
}

export interface SafetyPerson {
  userId: number;
  fullName: string | null;
  mobileNumber: string;
}

export interface AdminSafetyDetail extends AdminSafetyItem {
  bookingStatus: string;
  note: string | null;
  customer: SafetyPerson;
  worker: SafetyPerson | null;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationCapturedAt: string | null;
  serviceLatitude: number;
  serviceLongitude: number;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolutionNote: string | null;
}

// ───────────── Admin settings (dispatch settings, categories, fees, admins)
export interface DispatchSettingItem {
  key: string;
  /** DISPATCH or PRICING (the Job details & pricing screen). Older APIs send nothing = DISPATCH. */
  group?: "DISPATCH" | "PRICING" | "PRICE_LOCK" | "AREAS" | "PAYMENTS" | "WORKERS" | "SCHEDULE";
  description: string;
  unit: string;
  min: number;
  max: number;
  defaultValue: string;
  overrideValue: string | null;
  effectiveValue: string;
  updatedAt: string | null;
  updatedByName: string | null;
}

export interface DispatchSettingsResponse {
  settings: DispatchSettingItem[];
  loadedAt: string | null;
}

export interface DispatchSettingHistoryItem {
  historyId: number;
  key: string;
  oldValue: string | null;
  newValue: string | null;
  changedByName: string | null;
  changedAt: string;
  reason: string;
}

export interface AdminCategory extends Category {
  isActive: boolean;
}

export interface CategoryInput {
  parentCategoryId: number | null;
  categoryName: string;
  categorySlug: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface FeeChange {
  oldFee: number | null;
  newFee: number | null;
  changedBy: string | null;
  remarks: string | null;
  createdAt: string;
}

export interface FeePolicyDetail extends FeePolicy {
  minMonthlyFee: number;
  maxMonthlyFee: number;
  renewalWindowDays: number;
  since: string | null;
  changes: FeeChange[];
}

export interface AdminUser {
  userId: number;
  mobileNumber: string;
  fullName: string | null;
  isActive: boolean;
  createdAt: string;
}

// ---------------- Job details (photos, voice note, voice-to-text) – admin settings decide what is shown

export interface JobSettings {
  /** 0 = off, 1 = A (first price), 2 = B (many prices). */
  priceMode: number;
  jobDetailsEnabled: boolean;
  descriptionRequired: boolean;
  voiceToTextEnabled: boolean;
  voiceNoteEnabled: boolean;
  voiceNoteMaxSeconds: number;
  photosRequired: boolean;
  minPhotos: number;
  maxPhotos: number;
  maxPhotoBytes: number;
  maxVoiceBytes: number;
  quoteSecondsPerTier: number;
  quotesShown: number;
  customerDecisionSeconds: number;
  bargainEnabled: boolean;
  bargainMaxPercent: number;
  visitChargeEnabled: boolean;
  priceChangeEnabled: boolean;
  /** Scheduled jobs (older servers: missing = off). */
  scheduleEnabled?: boolean;
  scheduleMinLeadHours?: number;
  scheduleMaxDaysAhead?: number;
  scheduleRepeats?: RepeatKind[];
  scheduleMaxVisits?: number;
  scheduleDetailsRequired?: boolean;
  scheduleFreeCancelHours?: number;
}

export interface AttachmentInfo {
  attachmentId: number;
  /** PHOTO / VOICE */
  kind: string;
  contentType: string;
  durationSeconds: number | null;
  /** API path; download with the login token. */
  url: string;
}

export interface JobDetailsView {
  voiceTranscript: string | null;
  attachments: AttachmentInfo[];
}

export interface UploadedAttachment {
  attachmentId: number;
  kind: string;
  contentType: string;
  sizeBytes: number;
  durationSeconds: number | null;
  createdAt: string;
}

// ───────────── Admin error log (GET /api/admin/error-logs…)
export type ErrorSource = "API" | "BACKGROUND" | "MOBILE";
export type ErrorStatus = "NEW" | "RESOLVED" | "IGNORED";

export type AdminErrorSummary = {
  newErrors: number;
  newApi: number;
  newBackground: number;
  newMobile: number;
  reopened: number;
  occurrencesLast24h: number;
};

export type AdminErrorGroupItem = {
  errorGroupId: number;
  source: ErrorSource;
  severity: "ERROR" | "CRITICAL" | "FATAL";
  exceptionType: string | null;
  message: string;
  location: string | null;
  endpoint: string | null;
  status: ErrorStatus;
  occurrenceCount: number;
  reopenedCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
};

export type AdminErrorOccurrence = {
  occurrenceId: number;
  occurredAt: string;
  message: string;
  stackTrace: string | null;
  traceId: string | null;
  httpMethod: string | null;
  path: string | null;
  actorRole: string | null;
  actorUserId: number | null;
  actorName: string | null;
  screen: string | null;
  platform: string | null;
  appVersion: string | null;
  osVersion: string | null;
  deviceModel: string | null;
  machineName: string | null;
};

export type AdminErrorGroupDetail = AdminErrorGroupItem & {
  category: string | null;
  lastStackTrace: string | null;
  lastAppVersion: string | null;
  statusChangedAt: string | null;
  statusChangedBy: string | null;
  resolutionNote: string | null;
  affectedUsers: number;
  occurrences: AdminErrorOccurrence[];
};

// ───────────── Worker price list (GET /api/workers/rate-cards)
export type RatePriceType = "FIXED" | "RANGE" | "INSPECT";

export interface WorkerRate {
  priceType: RatePriceType;
  minAmount: number | null;
  maxAmount: number | null;
  visitCharge: number | null;
  note: string | null;
  updatedAt: string | null;
}

export interface WorkerRateCardItem {
  categoryId: number;
  categoryName: string;
  rate: WorkerRate | null;
}

export interface SaveWorkerRateRequest {
  priceType: RatePriceType;
  minAmount?: number | null;
  maxAmount?: number | null;
  visitCharge?: number | null;
  note?: string | null;
}

// ───────────── Price modes A / B (quotes)
export type QuoteType = "PRICE" | "INSPECT";
export type QuoteStatus = "SENT" | "COUNTERED" | "ACCEPTED" | "NOT_CHOSEN" | "EXPIRED" | "WITHDRAWN";

export interface SendQuoteRequest {
  quoteType: QuoteType;
  amount?: number | null;
  visitCharge?: number | null;
  note?: string | null;
}

/** A price the worker sent (GET /api/workers/dispatch/quotes). */
export interface WorkerQuote {
  quoteId: number;
  invitationId: number;
  bookingId: number;
  categoryName: string;
  quoteType: QuoteType;
  amount: number | null;
  visitCharge: number | null;
  note: string | null;
  status: QuoteStatus;
  counterAmount: number | null;
  counterStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED" | null;
  sentAt: string;
  expiresAt: string;
  secondsLeft: number;
  distanceKm: number;
  labourAmount?: number | null;
  travelCharge?: number | null;
  travelDistanceKm?: number | null;
  messages?: QuoteMessage[];
  /** Ready-made replies the worker may send (code → text). */
  quickMessages?: Record<string, string>;
}

/** A ready-made message on a price (no free text, so no numbers or addresses). */
export interface QuoteMessage {
  messageId: number;
  /** CUSTOMER or WORKER */
  from: string;
  code: string;
  text: string;
  sentAt: string;
}

/** A worker's price as the customer sees it. */
export interface CustomerQuote {
  quoteId: number;
  workerId: number;
  workerName: string;
  averageRating: number | null;
  totalRatings: number;
  experienceYears: number | null;
  distanceKm: number;
  quoteType: QuoteType;
  amount: number | null;
  visitCharge: number | null;
  note: string | null;
  status: QuoteStatus;
  counterAmount: number | null;
  counterStatus: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED" | null;
  secondsLeft: number;
  expiresAt: string;
  canCounter: boolean;
  /** Lowest total the customer may ask (travel stays, only labour comes down). */
  minCounterAmount: number | null;
  labourAmount?: number | null;
  travelCharge?: number | null;
  travelDistanceKm?: number | null;
  messages?: QuoteMessage[];
}

export interface CustomerQuotes {
  bookingId: number;
  priceMode: number;
  quotes: CustomerQuote[];
  waitingWorkers: number;
  bargainEnabled: boolean;
  bargainMaxPercent: number;
  /** Ready-made questions the customer may send (code → text). */
  quickMessages?: Record<string, string>;
  materialsNote?: string;
}

export interface QuoteActionResponse {
  bookingId: number;
  quoteId: number;
  status: QuoteStatus;
  bookingStatus: string;
  requestId: number | null;
}

// ───────────── Admin API speed (GET /api/admin/performance)
export interface ApiTimingItem {
  route: string;
  count: number;
  averageMs: number;
  p95Ms: number;
  maxMs: number;
  slowCount: number;
  errorCount: number;
  lastAt: string;
}

export interface AdminPerformance {
  since: string;
  server: string;
  totalRequests: number;
  slowMs: number;
  items: ApiTimingItem[];
}

// ───────────── Launch areas (Poonamallee first; admin turns each area on)
export type AreaStatus = "HIDDEN" | "RECRUITING" | "LIVE" | "PAUSED";

export interface AreaSummary {
  localityId: number;
  name: string;
  nameTamil: string | null;
  pincode: string | null;
  status: AreaStatus | string;
  latitude: number;
  longitude: number;
  radiusKm: number;
}

/** GET /api/areas/check. code: OK · NOT_LIVE_YET · PAUSED · OUTSIDE · CHECK_OFF (worker: NEAR_AREA · OUTSIDE_SERVICE_AREA). */
export interface AreaCheck {
  canBook: boolean;
  code: string;
  message: string;
  area: AreaSummary | null;
  nearestLive: AreaSummary | null;
  nearestLiveKm: number | null;
  liveAreas: AreaSummary[];
}

export interface JoinWaitlistRequest {
  latitude: number;
  longitude: number;
  categoryId?: number | null;
  pincode?: string | null;
}

export interface AdminArea {
  localityId: number;
  name: string;
  nameTamil: string | null;
  pincode: string | null;
  latitude: number;
  longitude: number;
  radiusKm: number;
  status: AreaStatus | string;
  displayOrder: number;
  launchedAt: string | null;
  updatedAt: string | null;
  /** Workers whose home area this is. */
  workers: number;
  /** Approved, subscribed, with this service. */
  readyWorkers: number;
  onlineNow: number;
  onlineByService: { categoryName: string; count: number }[];
  bookings30Days: number;
  completed30Days: number;
  noWorker30Days: number;
  /** "Notify me" taps waiting for this area. */
  waiting: number;
}

export interface SaveAreaRequest {
  name: string;
  nameTamil?: string | null;
  pincode?: string | null;
  latitude: number;
  longitude: number;
  radiusKm: number;
  displayOrder: number;
}

export interface AreaHistoryItem {
  oldStatus: string | null;
  newStatus: string;
  note: string | null;
  changedAt: string;
  changedBy: string | null;
}

/** Where customers / workers tapped "Notify me" (rounded to about 1 km). */
export interface AreaDemandRow {
  areaLat: number;
  areaLng: number;
  customers: number;
  workers: number;
  nearestArea: string | null;
  nearestKm: number | null;
  topService: string | null;
  lastTappedAt: string;
}

// ───────────── Price lock: admin
export interface WorkerStrike {
  strikeId: number;
  workerId: number;
  workerName: string | null;
  workerMobile: string | null;
  bookingId: number | null;
  /** LATE_START · ABANDONED · ADMIN */
  reason: string;
  note: string | null;
  createdAt: string;
  voided: boolean;
  voidReason: string | null;
}

export interface StrikeAlert {
  workerId: number;
  workerName: string | null;
  workerMobile: string | null;
  strikes30Days: number;
  lastStrikeAt: string;
  isSuspended: boolean;
}

export interface AdminScopeReport {
  reportId: number;
  bookingId: number;
  workerId: number;
  workerName: string | null;
  categoryName: string | null;
  reason: string;
  note: string | null;
  attachmentId: number | null;
  status: string;
  reportedAt: string;
  answeredAt: string | null;
  adminNote: string | null;
  adminReviewedAt: string | null;
}

/** GET /api/customers/price-guide: usual labour price nearby and how travel is charged. */
export interface PriceGuide {
  categoryId: number;
  fixedPrice: number | null;
  typicalFrom: number | null;
  typicalTo: number | null;
  pricesKnown: number;
  travelChargeOn: boolean;
  travelPerKm: number;
  travelFreeKm: number;
  travelMax: number;
  materialsNote: string;
}

// ───────────── Payment confirmation (money goes directly to the worker; MaasilV only records both answers)
export type JobPaymentStatus = "DUE" | "PAID" | "DISPUTED" | "NOT_PAID" | "WAIVED";
export type PaymentMethod = "CASH" | "UPI";

export interface PaymentView {
  paymentId: number;
  bookingId: number;
  /** JOB or CANCEL_CHARGE (travel charge after a late cancel). */
  kind: "JOB" | "CANCEL_CHARGE" | string;
  categoryName: string | null;
  /** Server-worked amount; null = price mode Off (the worker states it). */
  amountDue: number | null;
  status: JobPaymentStatus | string;
  workerAnswer: "RECEIVED" | "NOT_RECEIVED" | null;
  workerAmount: number | null;
  workerMethod: PaymentMethod | null;
  workerAnsweredAt: string | null;
  customerAnswer: "PAID" | "NOT_PAID" | null;
  customerAmount: number | null;
  customerMethod: PaymentMethod | null;
  customerAnsweredAt: string | null;
  confirmedBy: "BOTH" | "AUTO_WORKER" | "AUTO_CUSTOMER" | "ADMIN" | null;
  paidAmount: number | null;
  paidMethod: PaymentMethod | null;
  paidAt: string | null;
  /** When a one-sided answer is taken. */
  autoConfirmAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  canAnswer: boolean;
  /** CUSTOMER / WORKER: whose answer is awaited. */
  waitingFor: "CUSTOMER" | "WORKER" | null;
  /** Customer: the worker's name · worker: the customer's name. */
  otherName: string | null;
  /** Customer only: the worker's own UPI id + a ready upi:// link (null = cash only). */
  upiId: string | null;
  upiName: string | null;
  upiUri: string | null;
}

export interface CustomerOpenPayments {
  items: PaymentView[];
  /** The payment that stops a new booking (null = can book). */
  blocking: PaymentView | null;
}

export interface WorkerEarningsSummary {
  days: number;
  paidTotal: number;
  paidCash: number;
  paidUpi: number;
  paidCount: number;
  waitingCount: number;
  waitingAmount: number;
  disputedCount: number;
  notPaidCount: number;
}

export interface WorkerUpi {
  upiId: string | null;
  upiName: string | null;
  updatedAt: string | null;
}

export interface PaymentEventView {
  eventType: string;
  byRole: string;
  byName: string | null;
  amount: number | null;
  method: PaymentMethod | null;
  note: string | null;
  at: string;
}

export interface AdminPaymentView {
  payment: PaymentView;
  workerId: number;
  workerName: string | null;
  workerMobile: string | null;
  customerId: number;
  customerName: string | null;
  customerMobile: string | null;
  events: PaymentEventView[];
}

export interface PaymentPage {
  items: AdminPaymentView[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PaymentCounts {
  due: number;
  disputed: number;
  notPaid: number;
  paidToday: number;
}

/** GET /api/admin/areas/live – every area with today's counts, workers online now, live bookings. */
export interface AdminLiveMap {
  generatedAt: string;
  areas: LiveArea[];
  workers: LiveWorker[];
  bookings: LiveBooking[];
}

export interface LiveArea {
  localityId: number;
  name: string;
  status: AreaStatus;
  latitude: number;
  longitude: number;
  radiusKm: number;
  workersOnline: number;
  workersFree: number;
  workersOnJob: number;
  customers30Days: number;
  searchesToday: number;
  noWorkerToday: number;
  searchingNow: number;
  waiting: number;
}

export interface LiveWorker {
  workerId: number;
  name: string;
  latitude: number;
  longitude: number;
  state: "FREE" | "ON_JOB";
  services: string[];
  secondsAgo: number;
  areaName?: string | null;
}

/** Place rounded to ~100 m by the server; no customer name or phone. */
export interface LiveBooking {
  bookingId: number;
  status: "SEARCHING" | "ASSIGNED";
  service: string;
  latitude: number;
  longitude: number;
  tier: number;
  minutesAgo: number;
  workerName?: string | null;
  areaName?: string | null;
}

/** GET /api/admin/admins/main */
export interface AdminOwner {
  userId: number;
  fullName: string | null;
  mobileNumber: string;
}

export interface AdminChangeLogItem {
  changeId: number;
  changedAt: string;
  changedByUserId: number | null;
  adminName: string | null;
  mobileNumber: string | null;
  wasOwner: boolean;
  /** DISPATCH, PRICING, FEE, CATEGORIES, AREAS, ADMINS */
  screen: string;
  settingKey: string;
  settingName: string;
  targetId: string | null;
  oldValue: string | null;
  newValue: string | null;
  reason: string;
  confirmed: boolean;
  /** APP, or IMPORTED (copied once from the older history). */
  source: string;
  platform: string | null;
  deviceModel: string | null;
  appVersion: string | null;
  ipAddress: string | null;
}

/** GET /api/admin/change-log */
export interface AdminChangeLogResponse {
  /** false until the Settings Safety SQL script is run. */
  ready: boolean;
  owner: AdminOwner | null;
  changes: { page: number; pageSize: number; totalCount: number; totalPages: number; items: AdminChangeLogItem[] };
}

/** GET /api/customers/bookings/{id}/worker – what a customer may see about the assigned worker. */
export interface CustomerWorkerProfile {
  workerId: number;
  fullName: string;
  profileImageUrl: string | null;
  verified: boolean;
  averageRating: number | null;
  totalRatings: number;
  jobsDone: number;
  experienceYears: number | null;
  about: string | null;
  services: string[];
  joinedYear: number;
  recentReviews: { stars: number; by: string | null; comment: string | null; at: string }[];
}

/** Dashboard popups and admin reports (2026-12-30). */
export interface AdminListRow {
  key: string;
  title: string;
  tag: string | null;
  /** ok · warn · bad · info · muted */
  tone: string;
  line1: string | null;
  line2: string | null;
  group: string | null;
  bookingId: number | null;
  workerId: number | null;
}

export interface AdminTable {
  title: string;
  subtitle: string | null;
  columns: string[];
  rows: (string | number | boolean | null)[][];
  total: number;
  truncated: boolean;
}

export interface AdminDashboardList {
  kind: string;
  generatedAt: string;
  count: number;
  groups: { name: string; count: number }[];
  items: AdminListRow[];
  table: AdminTable;
}

export interface AdminReportInfo {
  key: string;
  title: string;
  description: string;
  /** dates · area · service · status · worker · mobile */
  criteria: string[];
  statuses: string[];
}

export interface AdminReportQuery {
  from?: string;
  to?: string;
  localityId?: number;
  categoryId?: number;
  status?: string;
  workerId?: number;
  mobile?: string;
}

// ───────────── Worker tools (2026-12-31)

/** GET /api/workers/earnings – as the worker recorded it (MaasilV never holds job money). */
export interface WorkerEarnings {
  month: string;
  total: number;
  jobs: number;
  rating: number | null;
  /** null until the online history exists on the server. */
  hoursOnline: number | null;
  subscriptionFee: number;
  timesFee: number;
  days: { date: string; amount: number }[];
  services: { name: string; jobs: number; amount: number; average: number }[];
  travelAmount: number;
  travelJobs: number;
  cancelCharges: number;
  waitingAmount: number;
  waitingJobs: number;
}

/** GET /api/workers/demand-nearby */
export interface DemandNearby {
  area: string | null;
  service: string | null;
  searchingNow: number;
  noWorkerToday: number;
  onlineNearby: number;
  windowMinutes: number;
}

/** GET /api/customers/bookings/{id}/same-worker */
export interface SameWorkerOffer {
  available: boolean;
  reason: string | null;
  workerId: number;
  name: string;
  categoryId: number;
  category: string;
  stars: number;
  averageRating: number | null;
  lastJobAt: string | null;
  firstSeconds: number;
}

/** GET /api/admin/daily-summary */
export interface DailySummary {
  date: string;
  bookings: number;
  completed: number;
  noWorker: number;
  cancelled: number;
  revenue: number;
  short: { area: string; service: string; count: number; why: string }[];
  waitingApproval: number;
  waitingOver2Days: number;
  errors: number;
  sos: number;
  table: AdminTable;
}

// ---------------------------------------------------------------- scheduled jobs (2027-01-01)
export type RepeatKind = "ONCE" | "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "HALF_YEARLY" | "YEARLY";
export type ScheduleStatus = "QUOTING" | "NO_QUOTES" | "CONFIRMED" | "PAUSED" | "COMPLETED" | "CANCELLED" | "EXPIRED";

export interface CreateScheduleRequest {
  categoryId: number;
  latitude: number;
  longitude: number;
  placeLabel?: string;
  description: string;
  budgetAmount?: number;
  repeatKind: RepeatKind;
  /** WEEKLY: Sunday = 1 … Saturday = 64. */
  repeatDays?: number;
  /** yyyy-MM-dd (IST). */
  startDate: string;
  /** HH:mm (IST). */
  slotStart: string;
  slotEnd: string;
  visitCount?: number;
  endDate?: string;
  idempotencyKey: string;
}

export interface ScheduleSummary {
  seriesId: number;
  categoryId: number;
  category: string;
  area: string | null;
  placeLabel: string | null;
  description: string;
  budgetAmount: number | null;
  repeatKind: RepeatKind;
  repeatDays: number | null;
  startDate: string;
  slotStart: string;
  slotEnd: string;
  totalVisits: number;
  doneVisits: number;
  nextVisitDate: string | null;
  status: ScheduleStatus | string;
  quotesCloseAt: string;
  invitedWorkers: number;
  quotes: number;
  chosenWorkerId: number | null;
  chosenWorkerName: string | null;
  pricePerVisit: number | null;
  createdAt: string;
}

export interface ScheduleVisit {
  visitId: number;
  visitNo: number;
  date: string;
  slotStart: string;
  slotEnd: string;
  status: string;
  bookingId: number | null;
}

export interface ScheduleChange {
  changeId: number;
  visitId: number;
  visitNo: number;
  oldDate: string;
  oldSlotStart: string;
  oldSlotEnd: string;
  newDate: string;
  newSlotStart: string;
  newSlotEnd: string;
  askedBy: "CUSTOMER" | "WORKER";
  message: string | null;
  answerBy: string;
  /** I am the one who must answer. */
  mineToAnswer: boolean;
}

export interface ScheduleDetail extends ScheduleSummary {
  visits: ScheduleVisit[];
  canCancel: boolean;
  /** Open "move this visit" asks (step 6). */
  changes?: ScheduleChange[];
  /** A confirmed job: visits can be skipped / moved. */
  canManage?: boolean;
  freeCancelHours?: number;
}

export interface WorkerScheduleItem {
  seriesId: number;
  category: string;
  area: string | null;
  distanceKm: number;
  description: string;
  budgetAmount: number | null;
  repeatKind: RepeatKind;
  repeatDays: number | null;
  startDate: string;
  slotStart: string;
  slotEnd: string;
  totalVisits: number;
  status: ScheduleStatus | string;
  quotesCloseAt: string;
  /** Prices can still be sent or changed. */
  open: boolean;
  /** How many workers sent a price (not their prices). */
  quotes: number;
  seen: boolean;
  declined: boolean;
  myPrice: number | null;
  myMessage: string | null;
  myQuoteStatus: "SENT" | "CHOSEN" | "NOT_CHOSEN" | "WITHDRAWN" | "EXPIRED" | null;
  invitedAt: string;
  /** Read-only: another worker was chosen, or the request closed. Details are not sent then. */
  locked?: "ALREADY_BOOKED" | "CLOSED" | null;
}

export interface WorkerScheduleDetail extends WorkerScheduleItem {
  visits: ScheduleVisit[];
  changes?: ScheduleChange[];
  /** I am the chosen worker of a confirmed job. */
  canManage?: boolean;
  /** Dropping a visit this close to it gives a strike (0 = never). */
  strikeHours?: number;
}

export interface ScheduleQuote {
  quoteId: number;
  workerId: number;
  name: string;
  averageRating: number | null;
  ratings: number;
  jobsDone: number;
  experienceYears: number | null;
  distanceKm: number;
  pricePerVisit: number;
  total: number;
  message: string | null;
  status: "SENT" | "CHOSEN";
  /** "Lowest price", "Top rated", "Nearest". */
  tags: string[];
  sentAt: string;
}

export interface ScheduleQuotes {
  seriesId: number;
  status: string;
  totalVisits: number;
  canChoose: boolean;
  received: number;
  shown: number;
  quotes: ScheduleQuote[];
}

// ---------------------------------------------------------------- admin: scheduled jobs (step 7)
export interface AdminScheduleRow {
  seriesId: number;
  customer: string;
  customerMobile: string;
  category: string;
  area: string | null;
  repeatKind: string;
  totalVisits: number;
  doneVisits: number;
  nextVisitDate: string | null;
  slotStart: string;
  slotEnd: string;
  status: string;
  workerId: number | null;
  worker: string | null;
  pricePerVisit: number | null;
  invited: number;
  quotes: number;
  openIssues: number;
  createdAt: string;
}

export interface AdminScheduleEvent {
  eventId: number;
  seriesId: number;
  visitId: number | null;
  visitNo: number | null;
  kind: string;
  actorRole: string;
  actor: string | null;
  detail: string | null;
  needsAction: boolean;
  resolvedAt: string | null;
  resolvedBy: string | null;
  createdAt: string;
  category: string | null;
}

export interface AdminScheduleDetail {
  summary: AdminScheduleRow;
  description: string;
  budgetAmount: number | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  visits: ScheduleVisit[];
  quotes: { workerId: number; worker: string; pricePerVisit: number; status: string; distanceKm: number; message: string | null }[];
  events: AdminScheduleEvent[];
  canCancel: boolean;
}

export interface AdminScheduleCounts {
  ready: boolean;
  enabled: boolean;
  quoting: number;
  confirmed: number;
  visitsToday: number;
  openIssues: number;
}

// ---------------------------------------------------------------- 🔔 inbox (2027-01-01)
export type InboxLane = "NOW" | "PLAN";
export interface InboxItem {
  notificationId: number;
  lane: InboxLane;
  eventType: string;
  title: string;
  body: string;
  bookingId: number | null;
  seriesId: number | null;
  /** OPEN, or for a worker's plan-ahead request ALREADY_BOOKED / CLOSED (read-only). */
  state: "OPEN" | "ALREADY_BOOKED" | "CLOSED";
  canOpen: boolean;
  createdAt: string;
}
