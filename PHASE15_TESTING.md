# Phase 15 – Admin Dashboard (mobile) – Testing

No SQL change. Restart the API, then rebuild the APK (`npx expo run:android --variant release`).

## 1. New backend APIs (Swagger, Admin JWT)

### GET /api/admin/dashboard
```json
{
  "today": "2026-12-26",
  "onlineWorkers": 14, "busyWorkers": 5, "searchingBookings": 2, "pendingApprovals": 4,
  "bookingsToday": { "total": 37, "completed": 31, "cancelled": 3, "noWorkerAvailable": 3, "inProgress": 0 },
  "monthRevenue": 48500, "monthAverageRating": 4.6, "monthRatings": 52, "lowRatingsLast7Days": 2
}
```

### GET /api/admin/customers?filter=ALL&search=98400&page=1&pageSize=20
- filter: `ALL` / `ACTIVE_BOOKING` / `BLOCKED`
- `maskedMobile` looks like `98•••• 2345`
- Wrong filter → 400

### GET /api/admin/customers/{id}
Booking counts, `activeBookingId`, `canBlock`, last 10 bookings.

### POST /api/admin/customers/{id}/block
```json
{ "reason": "Repeated fake bookings" }
```

| Case | Result |
|---|---|
| Customer has a SEARCHING / ASSIGNED booking | 409 |
| Reason shorter than 3 characters | 400 |
| After a block: that customer's `GET /api/customers/bookings` | 403 `ACCOUNT_BLOCKED` (even with an old token) |
| After a block: customer login | "This account is inactive" |

The reason is saved in the activity log as `Admin.CustomerBlocked`.

### POST /api/admin/customers/{id}/unblock
The customer can log in again.

### GET /api/admin/ratings?maxStars=2
Returns `summary` (average, count for each star) and `items` (stars, comment, worker, customer, bookingId).

## 2. Mobile (admin login)

| # | Test | Expected |
|---|---|---|
| 1 | Admin login | Dashboard opens first; 5 tabs at the bottom |
| 2 | A customer books | "Live dispatches" card appears without refreshing (SignalR) |
| 3 | Tap the card | Tier timeline, invited workers, and the reason each other worker was not invited |
| 4 | Workers tab | Existing approve screen + tab bar |
| 5 | Customers → search, Blocked filter | List with masked mobile numbers |
| 6 | Customer with an open booking | Block button disabled, reason shown |
| 7 | Block with a reason → Unblock | Status chip changes |
| 8 | Money | Revenue, 6-month bars, payments, expiring soon, fee |
| 9 | More → All bookings / Ratings / Activity log | Lists, filters, "Show older" |
| 10 | More → Log out | Logs out |
| 11 | Dark theme | Every screen switches |
