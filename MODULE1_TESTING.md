# Phase 14 – Module 1: Foundation + Login – Testing (Android phone)

## 1. One-time PC setup
1. **Node.js 20+** (`node -v`), **Android Studio** (SDK Platform 35+, Build-Tools, Platform-Tools) and **JDK 17**
   (Android Studio's bundled JBR is fine). Set `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk` and add
   `%ANDROID_HOME%\platform-tools` to PATH.
2. **Windows long paths** (React Native's C++ build has paths over 260 characters):
   - Administrator PowerShell, once:
     `New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force`
   - Android Studio → SDK Manager → SDK Tools → tick **Show Package Details** → under **CMake** tick **3.31.x** → Apply.
     The project's `plugins/withWindowsCmake.js` makes Gradle use it automatically (prebuild prints "Using CMake at …").
3. Phone: Settings → About phone → tap *Build number* 7 times → Developer options → **USB debugging** on.
   Connect by USB → accept the prompt → `adb devices` shows the phone.

## 2. Backend on the Wi-Fi network (phone cannot reach "localhost")
1. Visual Studio → run profile **"CALL WORKERS API (LAN - phone)"** (listens on http://0.0.0.0:5058).
   Or: `dotnet run --launch-profile "CALL WORKERS API (LAN - phone)"`.
2. Allow the port once (Administrator PowerShell):
   `New-NetFirewallRule -DisplayName "CallWorkers API 5058" -Direction Inbound -Protocol TCP -LocalPort 5058 -Action Allow -Profile Private`
   (your Wi-Fi must be a *Private* network).
3. `ipconfig` → IPv4 Address of the Wi-Fi adapter, e.g. 192.168.1.10.
   Check from the phone's browser: `http://192.168.1.10:5058/api/Health` → "CALL WORKERS API is running".

## 3. Build and run the app
```
cd C:\Users\RAJARAJAN\source\repos\CallWorkersMobile
copy .env.example .env          (then put your IP in EXPO_PUBLIC_API_URL)
npm install
npx expo prebuild --platform android --clean
npx expo run:android            first time: builds + installs the development build (several minutes)
```
Next times only `npx expo start` (the installed app reconnects to Metro). Rebuild with `npx expo run:android` only
after adding native packages (later modules). Expo Go is NOT used.

If the IP changes: on the first screen tap **Server settings (development)** → enter the new address → **Test
connection** → **Save** (no rebuild).

## 4. Test cases
| # | Steps | Expected |
|---|---|---|
| 1 | Server settings → Test connection | "Connected: CALL WORKERS API is running". Wrong IP → "Cannot reach the server …" |
| 2 | I need a worker → mobile `12345` | "Enter a valid 10-digit Indian mobile number." (no API call) |
| 3 | Customer: new mobile → Send OTP | OTP screen; blue "Development OTP: …" banner (tap fills) |
| 4 | Wrong OTP 000000 | "Invalid OTP." |
| 5 | Correct OTP | Customer home; new customer sees "What should the worker call you?" → save name → greeting |
| 6 | Close app completely, reopen | Still logged in (token in secure storage) |
| 7 | Log out | Back to role selection |
| 8 | I am a worker → unknown mobile → Send OTP | "No worker account … Register first." + Register button |
| 9 | Register (name, mobile, years, about) | OTP screen → verify → worker home with "Pay your subscription" + verification state |
| 10 | Register again with the same mobile | "This mobile number is already registered." + "Already registered? Log in" |
| 11 | Worker home → "Pay ₹500 – development (simulated)" | Subscription active until …; card shows "Waiting for approval" |
| 12 | Admin approves the worker in Swagger (`POST /api/admin/workers/{id}/approve`) → pull to refresh | "You are ready for jobs" |
| 13 | Customer mobile number on worker login (or the reverse) | API message "already registered with a different account type" |
| 14 | Suspend the worker (admin) → worker logs in | "Your account is suspended. Reason: …" |
| 15 | Send OTP many times quickly | "Too many attempts …" (API rate limit 429) |
| 16 | Stop the API → pull to refresh on a home screen | "Cannot reach the server …" (no logout) |
| 17 | Token expiry (2 h) or any 401 | Back to login with "Your session has expired. Please log in again." |

## 5. Checked before delivery (sandbox, no phone)
- `npx tsc --noEmit` – 0 errors; `npx expo lint` – 0 problems.
- `npx expo export --platform android` – JavaScript bundle builds (Hermes bytecode).
- `npx expo prebuild --platform android` – applicationId `com.callworkers.app`, `usesCleartextTraffic=true` in
  development and `false` with `APP_VARIANT=production`; storage permissions blocked.
