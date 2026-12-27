# SOS (Safety) – Testing

## 0. Setup
1. SSMS: run `Data\Scripts\SOS Safety\P00_PreCheck_ReadOnly.sql`. Every row should say OK.
2. Run `001_SOS_Safety.sql`. The last check must show `1 / 1 / 1`.
3. Restart the API.
4. Rebuild the APK: `npx expo run:android --variant release`.
   The new "SOS alerts (admin)" notification channel is created when the app starts.

## 1. Swagger

### POST /api/safety/bookings/{bookingId}/sos (Customer or Worker JWT)
```json
{ "latitude": 13.0850, "longitude": 80.2101, "accuracyMeters": 12, "capturedAt": "2026-12-26T23:42:00", "note": null }
```

| Case | Result |
|---|---|
| First press | 201 `{ incidentId, status: "OPEN", pressCount: 1, emergencyNumber: "112", adminsAlerted: true }` |
| Press again | 200, same incidentId, `pressCount: 2` |
| Booking still SEARCHING, or closed more than 2 hours ago | 409 `SOS_NOT_AVAILABLE` |
| Another customer's booking, or a worker not on this booking | 404 |
| Only latitude sent | 400 `INVALID_LOCATION` |
| SQL script not run yet | 503 `SOS_NOT_INSTALLED` |

### GET /api/safety/bookings/{bookingId}/sos
Returns my latest SOS. `status` becomes `ACKNOWLEDGED` after an admin acknowledges.

### Admin
- `GET /api/admin/safety/incidents?status=UNRESOLVED`
- `GET /api/admin/safety/incidents/{id}`: both full mobile numbers, the position at the press, the service location
- `POST .../{id}/acknowledge`
- `POST .../{id}/resolve` with `{ "note": "Called both, customer safe" }` (note: 3+ characters)
- `GET /api/admin/dashboard` → `openSafetyIncidents`

### SQL check
```sql
SELECT TOP 5 * FROM dbo.SafetyIncidents ORDER BY IncidentId DESC;
SELECT TOP 5 Audience, EventType, Status FROM dbo.NotificationEvents WHERE EventType = 'SOS_RAISED' ORDER BY NotificationId DESC;
```

## 2. Phones

| # | Test | Expected |
|---|---|---|
| 1 | Customer, worker assigned | Red round SOS button next to "Booking #…" |
| 2 | Short tap | "Hold for 2 seconds" hint; nothing is sent |
| 3 | Hold 2 seconds | Ring fills, phone vibrates, SOS screen opens, "Alert sent to MaasilV" |
| 4 | Call 112 | Dialer opens with 112. Do not actually call while testing. |
| 5 | Share with family | WhatsApp/SMS sheet with booking details and a map link |
| 6 | Admin phone open | Vibration + "SOS – booking #…" popup → Open → incident screen |
| 7 | Admin phone closed | High-priority push → tap → incident screen |
| 8 | Admin: "I'm handling it" | Customer's SOS screen shows "Seen by MaasilV" within 15 seconds |
| 9 | Admin: Resolve with a note | Leaves the Open list; dashboard red banner disappears |
| 10 | Worker, current job | Red "SOS" pill above the job card; same flow |
| 11 | Location permission off | Alert still sent; admin screen says no position, shows the service location |
| 12 | TalkBack | "SOS emergency" button can be activated without holding |
