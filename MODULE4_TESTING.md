# Phase 14 – Module 4: Location consent + Live tracking + Job steps – Testing

## 1. Build (Maps key + புதிய code)

`.env`-ல் இரண்டும் இருக்க வேண்டும்:
```
EXPO_PUBLIC_API_URL=https://<your-tunnel>-5058.inc1.devtunnels.ms
GOOGLE_MAPS_ANDROID_API_KEY=AIza...
```
Maps key முதல் முறை சேர்வதால் `prebuild --clean` கட்டாயம் (manifest-ல் key சேர):
```powershell
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
npx expo prebuild --clean --platform android
cd android
.\gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
cd ..
```
APK-ஐ **இரண்டு phone-களிலும்** நிறுவுங்கள் (worker + customer). Backend-ஐ rebuild செய்து ஓட்டுங்கள் (ETA மாற்றம்).

## 2. Flow

```
Worker accept → Customer: "Share your location with Ramesh?"
   ├─ Share the location I searched from / current GPS / map pin  → LOCATION_SHARED
   └─ Don't share → booking cancelled, worker released
Worker: customer location + map + "Navigate (Google Maps)"
   → I'm on my way → I have arrived → Start work → Complete job
Customer: live map (📍 me, 🛵 worker), "~8 min · 2.3 km", steps, Call
```
- Worker location: job நேரத்தில் ~10 s / 20 m-க்கு ஒருமுறை; job இல்லாதபோது ~50 s.
- ETA = இலவச மதிப்பீடு: நேர்கோட்டுத் தூரம் × 1.4 ÷ 20 km/h (Google Routes API பின்னர்).

## 3. Test cases (இரண்டு phone, worker online)

| # | Test | எதிர்பார்ப்பு |
|---|------|---------------|
| 1 | Customer Find Worker → worker Accept | Customer: "Share your location with Ramesh?" card (மஞ்சள் border) |
| 2 | Worker screen (share-க்கு முன்) | "Waiting for the customer to share…"; "I'm on my way" பொத்தான் **இல்லை** |
| 3 | Customer: "Share the location I searched from" | Customer: tracking card; Worker: vibrate + customer location + map + Navigate + "I'm on my way" |
| 4 | Customer: "Use my current GPS location" (புதிய booking) | அதே; accuracy >100 m என்றால் எச்சரிக்கை |
| 5 | Customer: "Choose the place on the map" | Map திறந்து pin → "Use this place" → share ஆகும் (search point-லிருந்து 2 km-க்குள் மட்டும்) |
| 6 | Map pin 2 km-க்கு அப்பால் | API பிழைச் செய்தி |
| 7 | "Don't share (cancel booking)" → உறுதி | Booking cancelled; worker-ன் "Current job" மறையும் |
| 8 | Worker: Navigate | Google Maps app-ல் customer இடத்துக்கு வழி |
| 9 | Worker: "I'm on my way" | Customer: "Ramesh is on the way", step 2 பச்சை, map-ல் 🛵 |
| 10 | Worker நடந்து / வண்டியில் நகர்தல் | Customer map-ல் 🛵 ~10 s-க்கு ஒருமுறை நகரும்; "~N min", "X km", "updated N s ago" மாறும் |
| 11 | Worker: "I have arrived" | Customer: "Ramesh has arrived", ETA "Here" |
| 12 | Worker: "Start work" | Customer: "Work in progress"; map மறையும் |
| 13 | Worker: "Complete job" → Yes | Worker: "Job completed" → offers-க்குத் திரும்பும்; Customer: "Service completed" |
| 14 | Worker: "I can't do this job" → காரணம் | Worker job மறையும்; Customer: மீண்டும் "Finding a worker…" (அடுத்த worker) |
| 15 | Customer: "Change the work location" (on the way நேரத்தில்) | புதிய point; worker-ன் map/Navigate புதிய இடம் |
| 16 | Live disconnect | Backend நிறுத்தி மீண்டும் ஓட்டு → map 15 s-க்குள் மீண்டும் update |
| 17 | Privacy | Share-க்கு முன் worker-க்கு customer இடம் தெரியாது; job முடிந்ததும் மறையும் |
| 18 | Maps key சரிபார்ப்பு | Map tiles தெரிய வேண்டும். சாம்பல் நிற வெற்று map = key / SHA-1 / API restriction தவறு |

## 4. Map வெற்றாகத் தெரிந்தால்

1. Google Cloud → Credentials → key: Android apps restriction-ல் `com.maasilv.app` + **release APK-ன் SHA-1** (`cd android; .\gradlew signingReport` → Variant: release).
2. API restriction-ல் **Maps SDK for Android**.
3. மாற்றம் நடைமுறைக்கு வர 5 நிமிடம் வரை.
4. `.env` key மாற்றினால் `prebuild --clean` + build மீண்டும்.

## 5. இன்னும் இல்லாதவை

- Rating / review (backend API இல்லை – தனி module).
- Google Routes API ETA (Phase 17).
- App background-ல் இருக்கும்போது notification (Module 5 – FCM).
