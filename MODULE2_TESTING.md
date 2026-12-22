# Phase 14 – Module 2: Customer "Find Worker" – Testing (Android)

Customer flow: **Service தேர்வு → இடம் உறுதி (GPS / Map) → Find Worker → Dispatch progress (live) → Cancel**.
Customer worker-ஐ தேர்வு செய்வதில்லை – backend automatic dispatch செய்கிறது.

## 1. ஏன் மீண்டும் build செய்ய வேண்டும்

இந்த module புதிய native modules சேர்க்கிறது: `expo-location`, `react-native-maps`, `expo-crypto`
(+ JS library `@microsoft/signalr`). பழைய APK-ல் இவை இல்லை, அதனால்:

```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
npm install
npx expo prebuild --clean --platform android
npx expo run:android
```

- `--clean` android folder-ஐ மீண்டும் உருவாக்கும் (location permission, maps key manifest-ல் சேர). CMake 3.31 plugin
  `local.properties`-ஐ மீண்டும் எழுதும் – எதுவும் செய்ய வேண்டாம்.
- Xiaomi-ல் install தடுக்கப்பட்டால் முன்பு போல:
  `adb install -r android\app\build\outputs\apk\debug\app-debug.apk`

## 2. Google Maps key (இப்போதைக்கு தேவையில்லை)

`.env`-ல் `GOOGLE_MAPS_ANDROID_API_KEY` காலியாக இருந்தால் **"Choose the place on the map"** பொத்தான் காட்டப்படாது;
GPS மட்டும் வேலை செய்யும் (key இல்லாமல் Google map Android-ல் திறக்காது / crash ஆகும், அதனால் முடக்கப்பட்டுள்ளது).

Key கிடைத்த பிறகு:
1. Google Cloud → Maps SDK for Android enable → API key உருவாக்கு.
2. Key restriction: Android apps → package `com.callworkers.app` + SHA-1
   (debug SHA-1: `cd android; .\gradlew signingReport`).
3. `.env`-ல் `GOOGLE_MAPS_ANDROID_API_KEY=...` (chat-ல் அனுப்ப வேண்டாம்) → மேலே உள்ள 3 கட்டளைகளையும் மீண்டும் ஓட்டு.

## 3. Backend தயார் நிலை

- API: **"CALL WORKERS API (LAN - phone)"** profile (`http://0.0.0.0:5058`).
- `GET /api/categories`-ல் குறைந்தது ஒரு active category இருக்க வேண்டும்.
- Worker app இன்னும் இல்லை (Module 3) – worker பக்கம் **Swagger**-ல் செய்யவும்:
  1. Worker login (OTP) → token → Authorize.
  2. Worker: approved + ACTIVE subscription (Development-ல் `POST /api/workers/subscription/mock-pay`) + அந்த category service.
  3. `PUT /api/workers/location` → customer இருக்கும் இடத்திலிருந்து 3 km-க்குள் ஒரு point
     (`{"latitude": …, "longitude": …, "accuracyMeters": 20}`).
  4. `PUT /api/workers/availability/status` → `{"status": "AVAILABLE_NOW"}`.
  5. Customer "Find Worker" அழுத்திய பின் 20 விநாடிக்குள்:
     `GET /api/workers/dispatch/invitations` → `POST /api/workers/dispatch/invitations/{invitationId}/accept`.

## 4. Test cases

| # | Test | செய்முறை | எதிர்பார்ப்பு |
|---|------|----------|---------------|
| 1 | Home | Customer login | "Need a worker?" card + **Find Worker** பொத்தான் (active booking இல்லையெனில்) |
| 2 | Categories | Find Worker | Service பட்டியல் (parent → heading, sub-category மட்டும் தேர்வு); 6-க்கு மேல் இருந்தால் Search box |
| 3 | Categories offline | API நிறுத்து → pull-to-refresh | பிழை banner + "Try again" |
| 4 | GPS permission | "Use my current location" | Android "While using the app" கேள்வி; Allow → lat/lng + accuracy card |
| 5 | Permission மறுப்பு | Deny | "Location permission was not given…" ; இருமுறை மறுத்தால் "Open app settings" link |
| 6 | GPS off | Phone location off → பொத்தான் | "Phone location (GPS) is turned off…" |
| 7 | துல்லியம் | Indoor-ல் accuracy > 100 m | எச்சரிக்கை; Find Worker முடக்கம் |
| 8 | பழைய GPS | GPS எடுத்து 8+ நிமிடம் காத்திரு | "This GPS location is old…"; Refresh பின் மீண்டும் இயங்கும் |
| 9 | Map முடக்கம் | key இல்லாமல் | Map பொத்தான் இல்லை; "available once the map is set up" குறிப்பு |
| 10 | Find Worker | GPS சரி → Find Worker | Booking #id screen; "Finding a worker…", step 1 of 3 (0–3 km), 20s countdown |
| 11 | Tier மாற்றம் | எந்த worker-ம் accept செய்யாதே | ~20 s-க்கு ஒருமுறை step 2 (3–5), step 3 (5–10); tier பெட்டிகளில் "no answer"/"none nearby" |
| 12 | No worker | 3 tiers முடியும் வரை காத்திரு | "No worker available … 10 km" + Try again / Back to home |
| 13 | Accept | Swagger-ல் worker accept | சில விநாடிகளில் "Worker assigned" – பெயர், rating, Call பொத்தான், Status, location-share குறிப்பு |
| 14 | Live நிலை | கீழே உள்ள வரி | "● Live updates on"; API நிறுத்தினால் "Connecting…" / "off – refreshing", API திரும்பியதும் தானாக "on" |
| 15 | Cancel (searching) | Cancel booking → உறுதி | "Booking cancelled"; Swagger-ல் worker invitation மூடப்படும் |
| 16 | Cancel (assigned) | Accept பின் Cancel | Worker விடுவிக்கப்படுவார்; "Booking cancelled" |
| 17 | Race | Cancel அழுத்தும் அதே நேரம் accept | 409 "A worker accepted this booking just now." → screen assignment காட்டும் |
| 18 | ஒரே நேரத்தில் இரண்டு | Search நடக்கும்போது back → Home | Home-ல் "Finding a worker…" card + "Open booking"; புதிய Find Worker இல்லை |
| 19 | BOOKING_IN_PROGRESS | (Swagger customer token-ல்) search ஓடும்போது app-ல் மீண்டும் booking முயற்சி | "You already have a search running" + "Open the running search" |
| 20 | Idempotency | Find Worker அழுத்தியதும் Wi-Fi off → பிழை → Wi-Fi on → மீண்டும் அழுத்து | ஒரே ஒரு booking உருவாகும் (DB-ல் ஒரே IdempotencyKey) |
| 21 | App restart | Search நடக்கும்போது app-ஐ முழுதாக மூடி திற | Home-ல் active booking card |
| 22 | Background | Search நடக்கும்போது app-ஐ background → 30 s → திரும்பு | உடனே சரியான நிலை (refetch) |
| 23 | Privacy | Swagger worker `GET …/invitations` | Customer பெயர், எண், சரியான lat/lng இல்லை (distance/area மட்டும்) |

## 5. DB சரிபார்ப்பு (read-only, SSMS)

```sql
SELECT TOP 5 BookingId, CustomerId, CategoryId, BookingStatus, LocationSource, LocationAccuracyMeters, IdempotencyKey, CreatedAt
FROM dbo.ServiceBookings ORDER BY BookingId DESC;
```
