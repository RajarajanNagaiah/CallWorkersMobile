# Module 5 – Push notifications (Firebase Cloud Messaging) – testing

What the app does now:

- **After login**, the app asks for the notification permission (Android 13+). It gets the phone's FCM token and registers it with `POST /api/devices`.
- **On logout**, the app calls `DELETE /api/devices`, so this phone stops receiving that user's notifications.
- **Android channels** (their ids match the server):

  | Channel | Name | Importance | Used for |
  |---|---|---|---|
  | `job_invitations` | Job invitations | MAX | own sound `job_alert`, vibration, shown on lock screen |
  | `job_updates` | Job updates | normal | invitation expired / taken / cancelled |
  | `booking_updates` | Booking updates | high | customer progress |
  | `account_updates` | Account & payments | normal | subscription and payments |

- **A push is only a nudge.** The app reloads the data from the API. A push never accepts a job; only the **Accept** button does.
- **Tapping a notification:**
  - Customer: opens that booking.
  - Worker: opens Worker home (invitations, current job, payment).
- **When the app is open**, the notification is still shown and the screen refreshes. Sound plays for invitations only.
- **Warning banner** on Home when:
  - Notifications are turned off. A button opens Settings.
  - The APK has no Firebase setup.
  - Registration failed. A "Try again" button appears.

## 1. Firebase setup (one time)

1. Go to https://console.firebase.google.com and create a project, for example `callworkers`. Google Analytics is not needed.
2. **Add app → Android**:
   - Package name: `com.maasilv.app`
   - SHA-1 is optional for messaging.
3. Download **google-services.json** and copy it to `C:\Users\RAJARAJAN\source\repos\CallWorkersMobile\google-services.json`.
   - It is in `.gitignore`, so it will not be committed.
4. Open **Project settings → Cloud Messaging** and check that **Firebase Cloud Messaging API (V1)** is *Enabled*.
5. Open **Project settings → Service accounts → Generate new private key**. Save the file **outside the repository**, for example `C:\secrets\callworkers-firebase.json`.
   - Never paste this file into chat and never commit it.

## 2. Backend (PowerShell in `CallToWorkersBackendAPI`)

```powershell
dotnet user-secrets set "Notifications:Mode" "Fcm"
dotnet user-secrets set "Notifications:FcmServiceAccountFile" "C:\secrets\callworkers-firebase.json"
```

Restart the API. To go back to "log only", set `Notifications:Mode` to `LogOnly`.

## 3. Build the APK (native change → prebuild needed)

```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
npm install
npx expo prebuild --platform android --clean
cd android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

Install `android\app\build\outputs\apk\release\app-release.apk` on both phones. Uninstall the old app first if Android complains.

## 4. Tests

| # | Test | Expected |
|---|---|---|
| 1 | Log in as worker | Permission dialog → Allow. `GET /api/devices` (Swagger, worker token) shows 1 device, `notificationsEnabled: true` |
| 2 | Worker Online, **app closed / screen locked**; customer books in the worker's category | Worker phone: "New job" notification with the job_alert sound + vibration |
| 3 | Tap it | App opens on Worker home with the invitation card → Accept works |
| 4 | Two workers; one accepts | Other worker: "Job taken" notification (job_updates channel), card disappears |
| 5 | Nobody accepts within the time | Worker: invitation expired notification |
| 6 | Customer app closed during the search / after assignment | Customer: worker assigned / on the way / arrived / completed notifications; tap opens the booking |
| 7 | No worker | Customer: "No worker available" |
| 8 | Phone Settings → CallWorkers → Notifications off → back to app | Yellow banner + "Open notification settings"; `GET /api/devices` → `notificationsEnabled: false`; server sends nothing to it |
| 9 | Log out | `DELETE /api/devices` – device removed; no more notifications for that user |
| 10 | APK built without google-services.json | Banner "Push notifications are not set up in this build" – everything else works (SignalR) |
| 11 | Push arrives but worker ignores it | Nothing changes on the server (push ≠ acceptance) |

SQL:

```sql
SELECT TOP 20 NotificationId, UserId, EventType, AndroidChannelId, Status, Attempts, LastError, CreatedAt, SentAt
FROM dbo.NotificationEvents ORDER BY NotificationId DESC;
SELECT * FROM dbo.UserDevices ORDER BY 1 DESC;
```

`Status` should be `SENT`. `NO_DEVICE` means no registered phone. `FAILED` means check `LastError`.

## Notes

- Some phones (Xiaomi, Oppo, Vivo, Realme) stop notifications for closed apps. On those phones: Settings → Apps → CallWorkers → Battery → **No restrictions** / allow **Autostart**.
- Sound and importance belong to the channel. If you change them later, reinstall the app or change them in the phone's notification settings.
- iOS needs an Apple developer account and an APNs key uploaded to Firebase. Not part of this Android-first test.
