import { Linking } from "react-native";

import { registerForPush, usePushStore } from "../notifications/push";
import { Banner, Button } from "./ui";
import { tr } from "../i18n";

/** Shown when this phone will not get push notifications (permission off, Firebase missing, registration failed). */
export function PushStatusBanner() {
  const status = usePushStore((s) => s.status);
  const detail = usePushStore((s) => s.detail);
  if (status === "unknown" || status === "registered" || !detail) return null;
  return (
    <>
      <Banner tone="warning" text={detail} />
      {status === "denied" ? (
        <Button title={tr("Open notification settings")} variant="link" onPress={() => void Linking.openSettings()} />
      ) : status === "error" ? (
        <Button title={tr("Try again")} variant="link" onPress={() => void registerForPush(true)} />
      ) : null}
    </>
  );
}
