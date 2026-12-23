# Phase 14 – Module 3: Worker Online + Location service + Job offers (Accept / Decline) – Testing

## 1. Rebuild (புதிய native module: expo-task-manager + foreground service)

```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
npm install
npx expo prebuild --clean --platform android
npx expo run:android --device
```
Install தடுக்கப்பட்டால்: `adb install -r android\app\build\outputs\apk\debug\app-debug.apk` → `npx expo start` → `a`.

## 2. எப்படி வேலை செய்கிறது

| செயல் | என்ன நடக்கும் |
|-------|---------------|
| **Go online** | 1) ஒரு GPS fix → `PUT /api/workers/location` 2) Foreground service தொடக்கம் (notification: "CallWorkers – you are online") 3) `PUT /api/workers/availability/status` AVAILABLE_NOW |
| Online-ல் | ~50 விநாடிக்கு ஒருமுறை (அல்லது 25 m நகர்ந்தால் உடனே) location அனுப்பப்படும். Server freshness default 120 s. |
| **Go offline** | Status OFFLINE → service நிறுத்தம் → server-ல் location நீக்கம் (`DELETE /api/workers/location`) |
| Job offer | SignalR (உடனே) + 4 s polling; phone vibrate ஆகும்; service, தூரம், குறிப்பு, countdown மட்டும் – customer பெயர்/எண்/சரியான இடம் இல்லை |
| Accept | Server-ல் "first acceptance wins". வெற்றி → "Job is yours" + customer பெயர், எண்; "Current job" card |
| App swipe-away / Logout | Service நின்றுவிடும்; 2 நிமிடத்தில் location stale ஆகி dispatch-லிருந்து தானாக விலக்கப்படுவார். Logout செய்தால் OFFLINE + location நீக்கம். |

Permissions: "While using the app" location மட்டும் (background location permission **இல்லை**). Android 13+-ல் notification permission கேட்கும் – மறுத்தாலும் online வேலை செய்யும்.

## 3. Customer பக்கம் (ஒரே phone என்பதால் Swagger-ல்)

Phone-ல் **worker** (9876543210) login. Customer-ஐ Swagger-ல்:

1. `POST /api/customers/auth/send-otp` → `verify-otp` → **Authorize** (customer token).
2. `POST /api/customers/bookings`:
```json
{
  "categoryId": X,
  "locationSource": "MAP",
  "latitude": <worker lat + 0.005>,
  "longitude": <worker lng>,
  "capturedAt": "<இப்போதைய நேரம், எ.கா. 2026-12-22T10:15:00+05:30>",
  "notes": "Kitchen tap leaking",
  "idempotencyKey": "<புதிய GUID ஒவ்வொரு முறையும் – https://www.uuidgenerator.net அல்லது PowerShell: [guid]::NewGuid()>"
}
```
Worker-ன் lat/lng: Swagger worker token-ல் `GET /api/workers/location`, அல்லது Google Maps-ல் உங்கள் இடம்.

(இரண்டு phone இருந்தால்: ஒன்றில் customer app – Module 2 – மற்றொன்றில் worker app.)

## 4. Test cases

| # | Test | செய்முறை | எதிர்பார்ப்பு |
|---|------|----------|---------------|
| 1 | Offline தொடக்கம் | Worker login | "You are offline" + **Go online** |
| 2 | Go online | Go online → permission Allow | "You are online"; status bar-ல் notification; "Location shared HH:MM:SS" |
| 3 | Server சரிபார்ப்பு | Swagger worker: `GET /api/workers/availability`, `GET /api/workers/location` | AVAILABLE_NOW; location `secondsSinceUpdate` < 60 |
| 4 | Location தொடர்ச்சி | 2–3 நிமிடம் காத்திரு (app திறந்து அல்லது home button) | "Location shared" நேரம் ~1 நிமிடத்துக்கு ஒருமுறை மாறும் |
| 5 | Permission மறுப்பு | Settings-ல் location permission நீக்கு → Go online | பிழை + "Open app settings" |
| 6 | GPS off | Location off → Go online | "Phone location (GPS) is turned off…"; online ஆகாது |
| 7 | Job offer | Swagger customer booking (மேலே) | 1–2 s-ல் vibrate + offer card: service, ~0.5 km, குறிப்பு, 20s countdown; customer விவரம் இல்லை |
| 8 | Accept | Accept அழுத்து | "Job is yours" + customer பெயர்/எண்; "Current job" card; status "On a job"; Go offline பொத்தான் மறையும் |
| 9 | Customer பக்கம் | Swagger customer: `GET /api/customers/bookings/{id}` | status ASSIGNED, worker = Ramesh Kumar |
| 10 | Decline | புதிய booking → Decline | Card மறையும்; customer search அடுத்த tier-க்கு உடனே நகரும் |
| 11 | Expire | Offer-ஐ விட்டுவிடு 20 s | Countdown "closed" → card மறையும் |
| 12 | Customer cancel | Offer இருக்கும்போது Swagger customer `POST …/{id}/cancel` | Card உடனே மறையும் |
| 13 | Late accept | Countdown 0 ஆன பின் (அல்லது cancel பின்) accept | "This offer has expired." / "The customer cancelled…" |
| 14 | Job முடிவு | Swagger worker: `POST /api/workers/jobs/{requestId}/cancel` (அல்லது customer cancel) | "Current job" மறையும்; மீண்டும் online + offers |
| 15 | Go offline | Go offline | Notification மறையும்; Swagger `GET /api/workers/location` → 404 |
| 16 | Busy-ல் offline | Job இருக்கும்போது | Go offline பொத்தான் இல்லை (server-உம் மறுக்கும்) |
| 17 | App restart | Online-ல் app-ஐ swipe-away → மீண்டும் திற | "You are online"; service தானாக மீண்டும் தொடங்கும் |
| 18 | Logout | Online-ல் Logout | Notification மறையும்; Swagger availability OFFLINE |
| 19 | Live | கீழே | "● Live updates on" |

## 5. Xiaomi / HyperOS குறிப்பு

Xiaomi battery saver background app-களை நிறுத்தும். Online-ல் நீண்ட நேரம் இருக்க:
Settings → Apps → CallWorkers → **Battery saver: No restrictions**, **Autostart: On**.
(App திறந்திருக்கும்போது இது தேவையில்லை. Background job alert-கள் Module 5 – FCM-ல்.)
