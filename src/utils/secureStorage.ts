import * as SecureStore from "expo-secure-store";
import type { StateStorage } from "zustand/middleware";

/**
 * zustand persistence backed by the Android Keystore / iOS Keychain (expo-secure-store).
 * The JWT never goes to plain AsyncStorage.
 */
export const secureStorage: StateStorage = {
  getItem: (name) => SecureStore.getItemAsync(name),
  setItem: (name, value) => SecureStore.setItemAsync(name, value),
  removeItem: (name) => SecureStore.deleteItemAsync(name)
};
