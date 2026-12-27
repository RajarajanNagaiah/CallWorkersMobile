# Module 7 – Booking history, Rating & Worker map home – Testing

No SQL change. Existing tables `WorkerRatings` and `WorkerRatingSummary` are reused.

## 1. Backend (Swagger)

Restart the API first.

### Rate a completed booking (Customer JWT)
`POST /api/customers/bookings/{bookingId}/rating`
```json
{ "stars": 5, "comment": "Very good work, came on time" }
```
200 → the booking, with:
```json
"rating": { "stars": 5, "comment": "Very good work, came on time", "createdAt": "2026-12-26T10:15:00+05:30" },
"allowedActions": []
```

| Case | Result |
|---|---|
| Booking not COMPLETED | 409 `NOT_COMPLETED` |
| Rated a second time | 409 `ALREADY_RATED` |
| stars = 0 or 6 | 400 validation |
| comment > 500 characters | 400 validation |
| Another customer's booking | 404 |

### Rating is shown in
- `GET /api/customers/bookings/{id}` → `rating`; `allowedActions` contains `"RATE"` only while it can be rated
- `GET /api/customers/bookings?page=1&pageSize=20` → `rating` for each item
- `GET /api/workers/jobs` (Worker JWT) → `rating` for each job

### SQL check (SSMS – read only)
```sql
SELECT TOP 5 * FROM dbo.WorkerRatings ORDER BY RatingId DESC;
SELECT * FROM dbo.WorkerRatingSummary WHERE WorkerId = <workerId>;
```
TotalRatings, the star counts and AverageRating must have been updated.

## 2. Mobile

| # | Test | Expected |
|---|---|---|
| 1 | Customer → Completed booking | "Rate your service" card → choose stars, comment → Submit |
| 2 | Same booking again | "Thanks for your rating" + stars |
| 3 | Customer home → "My bookings & ratings" | List, status chip; "★ Rate this job" for unrated ones; tap → details |
| 4 | Worker (approved + paid, no job) | Full-screen map, name pill on top, status pill, GO button in the bottom sheet |
| 5 | Press GO | Status "Online · Finding jobs", pulsing dot, "Go offline" button |
| 6 | Job offer arrives | Offer card appears in the bottom sheet (Accept / Decline) |
| 7 | Accept | Current-job screen as before |
| 8 | Map home → Job history | Completed count, average rating, customer comments |
| 9 | Dark theme | Dark map style |
| 10 | Worker not approved / not paid | Old account card screen (no map) |
