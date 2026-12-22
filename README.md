# CallWorkers – mobile app (Expo, React Native, TypeScript)

One app for **customers** and **workers**. Talks only to the CallToWorkersBackendAPI (Swagger endpoints).

## Stack
Expo SDK 58 (development build) · React Native 0.88 · TypeScript · React Navigation (native stack) · TanStack Query ·
Zustand (+ expo-secure-store) · Axios · React Hook Form + Zod · expo-location · react-native-maps ·
@microsoft/signalr (hub `/hubs/dispatch`).

## Folder layout
```
src/
  App.tsx                 providers (safe area, React Query) + navigator
  config/env.ts           API URL from .env, build variant
  api/                    axios client (JWT, error mapping), endpoint functions (auth, profile, bookings), types
  realtime/               one SignalR connection (dispatchHub.ts) + hooks; messages only trigger a REST re-read
  store/                  authStore (session in secure storage), settingsStore (API URL override),
                          bookingDraftStore (Find Worker form, memory only)
  navigation/             RootNavigator (auth / customer / worker stacks), route types
  screens/auth|customer|worker|common
  components/             Screen, Button, TextField, Card, Banner …
  utils/                  validation (zod, same rules as the API), secure storage adapter, location (GPS once)
```

## Run on an Android phone (development build)
See `MODULE1_TESTING.md` (setup) and `MODULE2_TESTING.md` (Find Worker; needs a rebuild).
