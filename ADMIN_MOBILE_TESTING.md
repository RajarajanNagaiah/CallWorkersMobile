# Admin in the mobile app – testing

Admins can now log in **in the same app** and approve workers immediately:

- **Login:** first screen → **Admin login** (link at the bottom) → mobile number → OTP.
  - Only existing, active ADMIN accounts get in. There is no self-registration.
  - For any other number the server answers the same way, so it does not reveal who is an admin.
- **Admin home:**
  - **Approve by mobile number:** type the worker's number (all 10 digits, or the last few) → **Find worker** → **Approve**.
  - **Workers list** with tabs: Waiting / Approved / Rejected / Suspended / All. The Waiting tab has an **Approve** button on every row.
- **Worker details** (tap a worker):
  - Name, mobile, experience, about, services, subscription, monthly fee, rating, decision history.
  - **Approve**.
  - **Reject**: reason required, 5–500 characters; the worker sees it.
  - **Revoke approval**.
  - **Suspend**: reason required; the worker goes Offline and is blocked from every worker API and from login.
  - **Unsuspend**.
- Every decision is saved on the server with the admin's id (`WorkerVerificationHistory`).
- The backend was already complete (`/api/admin/auth/*`, `/api/admin/workers/*`). This module adds only the app screens.

## 1. Create the first admin (one time, SSMS)

Open `CallToWorkersBackendAPI\Data\Scripts\Admin Module\002_Create_First_Admin.sql` and change these two lines:

```sql
DECLARE @MobileNumber VARCHAR(15)   = '9000000001';     -- your admin mobile (NOT a customer / worker number)
DECLARE @FullName     NVARCHAR(150) = N'Super Admin';
```

Run it. The last SELECT must show your number with `UserType = ADMIN`, `IsActive = 1`.
The script is safe to re-run. Later admins: `POST /api/admin/admins` (Swagger, admin token).

> One mobile number = one account type. A number that is already a customer or a worker cannot be an admin. Use a different SIM / number.

## 2. App

No native change. A new APK is still needed because the JavaScript changed; prebuild is not needed:

```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile\android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

## 3. Tests

| # | Test | Expected |
|---|---|---|
| 1 | Admin login with the admin number → OTP | Admin home opens ("MaasilV – Admin") |
| 2 | Admin login with a worker's number | Same "OTP sent" message, but no OTP works – "Invalid mobile number or OTP." (no admin account) |
| 3 | Register a new worker on phone 2 → it says "Waiting for admin verification" | Phone 1, Waiting tab: worker appears at the top |
| 4 | Type the worker's mobile → Find worker → Approve → confirm | Green "approved"; the worker moves to the Approved tab |
| 5 | Phone 2: pull down to refresh on Worker home | "Profile verified by admin" (after payment the worker can go online) |
| 6 | Worker details → Reject → reason "Photo missing" | Rejected; the worker sees the reason |
| 7 | Reject with a 3-letter reason | Button stays disabled (min 5 characters) |
| 8 | Suspend → confirm | Phone 2: worker is set Offline, every worker action is refused (account suspended) and login is blocked; Unsuspend restores |
| 9 | Admin → Log out | Back to the first screen; the admin's phone stops receiving notifications |

## Push to the worker on every admin decision

Backend change (2026-12-23): approve / reject / suspend / unsuspend now also sends the worker a push on the "Account & payments" channel:

| Decision | Title | Text |
|---|---|---|
| Approve | Profile approved | An admin verified your profile. Pay your subscription (if pending) and go online… |
| Reject | Profile not approved | Reason: … |
| Suspend | Account suspended | Reason: … |
| Unsuspend | Account restored | Your worker account is active again… |

**Run once in SSMS:** `CallToWorkersBackendAPI\Data\Scripts\Worker Approval Push\P00_PreCheck_ReadOnly.sql`, then `001_Worker_Approval_Push.sql`.
It only widens the `CK_NotificationEvents_Event` CHECK with the 4 new types; no data changes. `R01_…` rolls it back.
Before the script is run, decisions still work – only the push is skipped (the API logs a constraint warning).

Test: phone 2 worker app **closed** → phone 1 admin approves → phone 2 gets "Profile approved"; tap → Worker home shows "Profile verified by admin".

> Note: the Phase 13 rollback script (R01_Rollback_Subscription_Payments.sql) rebuilds this constraint without the new types. If you ever run it, run 001_Worker_Approval_Push.sql again afterwards.

## Not in this module
- **Admin dashboard, payments, dispatch monitor in the app.** The APIs exist (`/api/admin/subscriptions/*`, `/api/admin/dispatch/*`); screens can follow in Phase 15.
