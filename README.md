# CallWorkers – mobile app (Expo, React Native, TypeScript)

One app for **customers** and **workers**. Talks only to the CallToWorkersBackendAPI (Swagger endpoints).

## Stack
Expo SDK 58 (development build) · React Native 0.88 · TypeScript · React Navigation (native stack) · TanStack Query ·
Zustand (+ expo-secure-store) · Axios · React Hook Form + Zod.

## Folder layout
```
src/
  App.tsx                 providers (safe area, React Query) + navigator
  config/env.ts           API URL from .env, build variant
  api/                    axios client (JWT, error mapping), endpoint functions, types
  store/                  authStore (session in secure storage), settingsStore (API URL override)
  navigation/             RootNavigator (auth / customer / worker stacks), route types
  screens/auth|customer|worker|common
  components/             Screen, Button, TextField, Card, Banner …
  utils/                  validation (zod, same rules as the API), secure storage adapter
```

## Run on an Android phone (development build)
See `MODULE1_TESTING.md`.
