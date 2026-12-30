import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import type { ApiError } from "../../api/client";
import { pingApi } from "../../api/profile";
import { Banner, Button, Subtitle, TextField, Title } from "../../components/ui";
import { Screen } from "../../components/Screen";
import { DEFAULT_API_URL, normaliseBaseUrl } from "../../config/env";
import { getApiBaseUrl, useSettingsStore } from "../../store/settingsStore";
import { tr } from "../../i18n";

/**
 * DEVELOPMENT ONLY: which API the app talks to. The PC's Wi-Fi IP changes, so it can be edited here without a
 * rebuild. "Test" calls GET /api/Health (anonymous).
 */
export function ServerSettingsScreen() {
  const override = useSettingsStore((s) => s.apiBaseUrlOverride);
  const setOverride = useSettingsStore((s) => s.setApiBaseUrlOverride);
  const [url, setUrl] = useState(getApiBaseUrl());
  const normalised = normaliseBaseUrl(url);

  const test = useMutation<Awaited<ReturnType<typeof pingApi>>, ApiError, string>({ mutationFn: pingApi });

  return (
    <Screen>
      <Title>{tr("Server settings")}</Title>
      <Subtitle>
        {tr("Development only. Use the Wi-Fi IP of your PC (ipconfig → IPv4 Address) and port 5058, e.g. http://192.168.1.10:5058. Default from .env:")}{" "}{DEFAULT_API_URL}
      </Subtitle>

      <TextField
        label={tr("API address")}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        value={url}
        onChangeText={setUrl}
        error={normalised ? undefined : "Enter http://IP:port (no path)."}
      />

      {test.isSuccess ? <Banner tone="success" text={`Connected: ${test.data?.message ?? tr("API is running")}`} /> : null}
      {test.error ? <Banner tone="error" text={test.error.message} /> : null}

      <Button title={tr("Test connection")} variant="secondary" disabled={!normalised} loading={test.isPending}
        onPress={() => normalised && test.mutate(normalised)} />
      <Button title={tr("Save")} style={{ marginTop: 12 }} disabled={!normalised}
        onPress={() => setOverride(normalised === DEFAULT_API_URL ? null : normalised)} />
      {override ? (
        <Button title={tr("Use the .env default")} variant="link" style={{ marginTop: 8 }}
          onPress={() => { setOverride(null); setUrl(DEFAULT_API_URL); }} />
      ) : null}
    </Screen>
  );
}
