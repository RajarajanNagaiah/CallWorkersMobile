import { useQuery } from "@tanstack/react-query";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState
} from "expo-audio";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ActivityIndicator, Image, Linking, Modal, Pressable, ScrollView, Text, View } from "react-native";

import { ApiError } from "../api/client";
import { attachmentSource, deleteAttachment, getJobSettings, uploadAttachment } from "../api/jobDetails";
import type { JobDetailsView, JobSettings } from "../api/types";
import { fonts, makeStyles, useTheme } from "../theme";
import { Icon } from "./brand";
import { tr } from "../i18n";

/* ------------------------------------------------------------------ settings */

/** Admin settings for job details (refreshed every minute; the server checks them again on "Find worker"). */
export function useJobSettings() {
  return useQuery<JobSettings, ApiError>({ queryKey: ["job-settings"], queryFn: getJobSettings, staleTime: 60_000 });
}

/* ------------------------------------------------------------------ draft (customer, before "Find worker") */

export type DraftFile = {
  key: string;
  localUri: string;
  status: "uploading" | "done" | "error";
  attachmentId?: number;
  error?: string;
  durationSeconds?: number;
};

export type JobDraft = { photos: DraftFile[]; voice: DraftFile | null };

export const emptyJobDraft: JobDraft = { photos: [], voice: null };

/** Attachment ids that finished uploading (sent with the booking). */
export const draftAttachmentIds = (d: JobDraft) =>
  [...d.photos, ...(d.voice ? [d.voice] : [])].filter((f) => f.status === "done" && f.attachmentId).map((f) => f.attachmentId!);

export const draftBusy = (d: JobDraft) => [...d.photos, ...(d.voice ? [d.voice] : [])].some((f) => f.status === "uploading");

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Upload failed. Check the connection and try again.");

/** Straightens the photo, makes it at most 1600 px on the long side and saves a JPEG with no hidden data (no location). */
export async function preparePhoto(uri: string) {
  let image = await ImageManipulator.manipulate(uri).renderAsync();
  if (Math.max(image.width, image.height) > 1600)
    image = await ImageManipulator.manipulate(image).resize(image.width >= image.height ? { width: 1600 } : { height: 1600 }).renderAsync();
  const out = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  return out.uri;
}

/**
 * Photos + voice note of "Describe the job". Each file is uploaded as soon as it is added, so "Find worker" only
 * sends the ids. What is shown follows the admin settings.
 */
export function JobDetailsEditor({ settings, draft, setDraft, compact = false }: {
  settings: JobSettings; draft: JobDraft; setDraft: Dispatch<SetStateAction<JobDraft>>;
  /** One row of small tiles (photos, camera, gallery, voice) – no labels, no notes. */
  compact?: boolean;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const left = settings.maxPhotos - draft.photos.length;

  const uploadPhoto = async (key: string, uri: string) => {
    try {
      const prepared = await preparePhoto(uri);
      const res = await uploadAttachment({ uri: prepared, name: "photo.jpg", type: "image/jpeg" }, "PHOTO");
      setDraft((d) => ({ ...d, photos: d.photos.map((p) => (p.key === key ? { ...p, status: "done", attachmentId: res.attachmentId, error: undefined } : p)) }));
    } catch (e) {
      setDraft((d) => ({ ...d, photos: d.photos.map((p) => (p.key === key ? { ...p, status: "error", error: errText(e) } : p)) }));
    }
  };

  const addPhotos = async (from: "camera" | "library") => {
    setError(null);
    if (left <= 0) return;
    try {
      if (from === "camera") {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError("Camera permission is off. Allow it in the phone settings to take photos.");
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, exif: false };
      const result = from === "camera"
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: left > 1, selectionLimit: left });
      if (result.canceled) return;
      const added: DraftFile[] = result.assets.slice(0, left).map((a) => ({ key: newKey(), localUri: a.uri, status: "uploading" }));
      setDraft((d) => ({ ...d, photos: [...d.photos, ...added] }));
      for (const a of added) void uploadPhoto(a.key, a.localUri);
    } catch {
      setError("Could not open the camera or gallery.");
    }
  };

  const removePhoto = (p: DraftFile) => {
    setDraft((d) => ({ ...d, photos: d.photos.filter((x) => x.key !== p.key) }));
    if (p.attachmentId) void deleteAttachment(p.attachmentId).catch(() => undefined);   // the server also cleans up after 24 h
  };

  const retry = (p: DraftFile) => {
    setDraft((d) => ({ ...d, photos: d.photos.map((x) => (x.key === p.key ? { ...x, status: "uploading", error: undefined } : x)) }));
    void uploadPhoto(p.key, p.localUri);
  };

  if (compact) {
    return (
      <View style={styles.wrap}>
        <View style={styles.photos}>
          {draft.photos.map((p) => (
            <View key={p.key} style={styles.thumbWrap}>
              <Pressable accessibilityRole="imagebutton" accessibilityLabel={tr("Open photo")} onPress={() => setViewing(p.localUri)}>
                <Image source={{ uri: p.localUri }} style={styles.thumb} />
              </Pressable>
              {p.status === "uploading" ? <View style={styles.thumbOverlay} pointerEvents="none"><ActivityIndicator color="#FFFFFF" /></View> : null}
              {p.status === "error" ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Upload failed: ${p.error}. Try again`} onPress={() => retry(p)} style={styles.thumbOverlay}>
                  <Text style={styles.retry}>{tr("Retry")}</Text>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel={tr("Remove photo")} hitSlop={8} onPress={() => removePhoto(p)} style={styles.remove}>
                <Icon name="close" size={14} color="#FFFFFF" strokeWidth={2.6} />
              </Pressable>
            </View>
          ))}
          {left > 0 ? (
            <>
              <AddTile icon="camera" label={tr("Photo")} onPress={() => void addPhotos("camera")} />
              <AddTile icon="image" label={tr("Gallery")} onPress={() => void addPhotos("library")} />
            </>
          ) : null}
          {settings.voiceNoteEnabled ? (
            <VoiceNoteRecorder tile maxSeconds={settings.voiceNoteMaxSeconds} voice={draft.voice} onChange={(voice) => setDraft((d) => ({ ...d, voice }))} />
          ) : null}
        </View>
        {settings.photosRequired && draft.photos.length < settings.minPhotos ? (
          <Text style={styles.hint}>📷 {tr("Add at least")} {settings.minPhotos} {settings.minPhotos === 1 ? tr("photo") : tr("photos")}</Text>
        ) : null}
        {draft.photos.some((p) => p.status === "error") ? <Text style={styles.errorText}>{tr("A photo did not upload. Tap it to try again.")}</Text> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />
      </View>
    );
  }

  const photoLabel = settings.photosRequired
    ? `Photos of the work · at least ${settings.minPhotos}, up to ${settings.maxPhotos}`
    : `Photos of the work (optional, up to ${settings.maxPhotos})`;

  return (
    <View style={styles.wrap}>
      {settings.voiceNoteEnabled ? (
        <>
          <Text style={styles.label}>{tr("Voice note")}{settings.descriptionRequired ? "" : tr(" (optional)")}</Text>
          <VoiceNoteRecorder maxSeconds={settings.voiceNoteMaxSeconds} voice={draft.voice}
            onChange={(voice) => setDraft((d) => ({ ...d, voice }))} />
        </>
      ) : null}

      <Text style={styles.label}>{photoLabel}</Text>
      <View style={styles.photos}>
        {draft.photos.map((p) => (
          <View key={p.key} style={styles.thumbWrap}>
            <Pressable accessibilityRole="imagebutton" accessibilityLabel={tr("Open photo")} onPress={() => setViewing(p.localUri)}>
              <Image source={{ uri: p.localUri }} style={styles.thumb} />
            </Pressable>
            {p.status === "uploading" ? (
              <View style={styles.thumbOverlay} pointerEvents="none"><ActivityIndicator color="#FFFFFF" /></View>
            ) : null}
            {p.status === "error" ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`Upload failed: ${p.error}. Try again`} onPress={() => retry(p)} style={styles.thumbOverlay}>
                <Text style={styles.retry}>{tr("Retry")}</Text>
              </Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Remove photo")} hitSlop={8} onPress={() => removePhoto(p)} style={styles.remove}>
              <Icon name="close" size={14} color="#FFFFFF" strokeWidth={2.6} />
            </Pressable>
          </View>
        ))}
        {left > 0 ? (
          <>
            <AddTile icon="camera" label={tr("Camera")} onPress={() => void addPhotos("camera")} />
            <AddTile icon="image" label={tr("Gallery")} onPress={() => void addPhotos("library")} />
          </>
        ) : null}
      </View>
      {draft.photos.some((p) => p.status === "error") ? <Text style={styles.errorText}>{tr("A photo did not upload. Tap it to try again.")}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
      <View style={styles.privacy}>
        <Icon name="shieldCheck" size={16} color={colors.success} />
        <Text style={styles.hint}>{tr("Photos go to nearby workers. The location inside the photo is removed. Avoid faces and house numbers.")}</Text>
      </View>

      <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

function AddTile({ icon, label, onPress }: { icon: "camera" | "image"; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Add photo from ${label.toLowerCase()}`} onPress={onPress}
      style={({ pressed }) => [styles.addTile, pressed && { opacity: 0.7 }]}>
      <Icon name={icon} size={22} color={colors.muted} />
      <Text style={styles.addText}>{label}</Text>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ voice note */

function VoiceNoteRecorder({ maxSeconds, voice, onChange, tile = false }: { maxSeconds: number; voice: DraftFile | null; onChange: (v: DraftFile | null) => void; tile?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [error, setError] = useState<string | null>(null);
  const stopping = useRef(false);
  const limitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seconds = Math.floor(state.durationMillis / 1000);

  useEffect(() => () => {
    if (limitTimer.current) clearTimeout(limitTimer.current);
  }, []);

  const start = async () => {
    setError(null);
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setError("Microphone permission is off. Allow it in the phone settings.");
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      // Stop by itself at the limit.
      limitTimer.current = setTimeout(() => void stop(), maxSeconds * 1000);
    } catch {
      setError("Could not start recording.");
    }
  };

  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    if (limitTimer.current) clearTimeout(limitTimer.current);
    limitTimer.current = null;
    try {
      const secs = Math.max(1, Math.min(maxSeconds, Math.round(recorder.getStatus().durationMillis / 1000)));
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri;
      if (!uri) throw new Error("no file");
      const draft: DraftFile = { key: newKey(), localUri: uri, status: "uploading", durationSeconds: secs };
      onChange(draft);
      try {
        const res = await uploadAttachment({ uri, name: "voice.m4a", type: "audio/mp4" }, "VOICE", secs);
        onChange({ ...draft, status: "done", attachmentId: res.attachmentId });
      } catch (e) {
        onChange({ ...draft, status: "error", error: errText(e) });
      }
    } catch {
      setError("Recording failed. Try again.");
    } finally {
      stopping.current = false;
    }
  };

  const remove = () => {
    if (voice?.attachmentId) void deleteAttachment(voice.attachmentId).catch(() => undefined);
    onChange(null);
  };

  if (state.isRecording) {
    return (
      <View style={[styles.voiceRow, tile && styles.voiceWide]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Stop recording")} onPress={() => void stop()}
          style={[styles.roundBtn, { backgroundColor: colors.danger }]}>
          <Icon name="stop" size={18} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.voiceText} accessibilityLiveRegion="polite">{tr("Recording…")}{" "}{fmtSecs(seconds)} / {fmtSecs(maxSeconds)}</Text>
      </View>
    );
  }

  if (voice) {
    return (
      <View style={tile ? styles.voiceWide : undefined}>
        <View style={styles.voiceRow}>
          <VoicePlayer source={{ uri: voice.localUri }} durationSeconds={voice.durationSeconds ?? null} />
          {voice.status === "uploading" ? <ActivityIndicator color={colors.muted} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Delete voice note")} hitSlop={8} onPress={remove} style={styles.iconBtn}>
            <Icon name="trash" size={18} color={colors.danger} />
          </Pressable>
        </View>
        {voice.status === "error" ? <Text style={styles.errorText}>{voice.error} {tr("Delete it and record again.")}</Text> : null}
      </View>
    );
  }

  if (tile) {
    return (
      <>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Record a voice note")} onPress={() => void start()}
          style={({ pressed }) => [styles.addTile, pressed && { opacity: 0.7 }]}>
          <Icon name="mic" size={22} color={colors.muted} />
          <Text style={styles.addText}>{tr("Voice")}</Text>
        </Pressable>
        {error ? <Text style={[styles.errorText, styles.voiceWide]}>{error}</Text> : null}
      </>
    );
  }

  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("Record a voice note")} onPress={() => void start()}
        style={({ pressed }) => [styles.voiceRow, styles.voiceIdle, pressed && { opacity: 0.8 }]}>
        <View style={[styles.roundBtn, { backgroundColor: colors.accent }]}>
          <Icon name="mic" size={18} color={colors.onAccent} />
        </View>
        <Text style={styles.voiceText}>{tr("Tap to record (up to")}{" "}{maxSeconds} s)</Text>
      </Pressable>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

/** Play / pause for a voice note (local file or the API, with the login header). */
export function VoicePlayer({ source, durationSeconds }: { source: { uri: string; headers?: Record<string, string> }; durationSeconds: number | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    if (status.didJustFinish) void player.seekTo(0);
  }, [status.didJustFinish, player]);

  const toggle = () => {
    if (status.playing) player.pause();
    else player.play();
  };
  const total = durationSeconds ?? Math.round(status.duration || 0);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={status.playing ? tr("Pause voice note") : tr("Play voice note")} onPress={toggle}
      style={styles.player}>
      <View style={[styles.roundBtn, { backgroundColor: colors.inverse }]}>
        <Icon name={status.playing ? "pause" : "play"} size={16} color={colors.onInverse} />
      </View>
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${total > 0 ? Math.min(100, (status.currentTime / total) * 100) : 0}%` }]} />
      </View>
      <Text style={styles.time}>{fmtSecs(status.playing ? Math.floor(status.currentTime) : total)}</Text>
    </Pressable>
  );
}

const fmtSecs = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, "0")}`;

/* ------------------------------------------------------------------ voice to text */

/**
 * Mic button that writes speech as text (Tamil or English) using the phone's own speech service.
 * The text is added to the description; the customer can correct it.
 */
export function SpeakToText({ onText, compact = false }: { onText: (text: string) => void; compact?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [lang, setLang] = useState<"ta-IN" | "en-IN">("ta-IN");
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState<string | null>(null);

  useSpeechRecognitionEvent("start", () => setListening(true));
  useSpeechRecognitionEvent("end", () => {
    setListening(false);
    setPartial("");
  });
  useSpeechRecognitionEvent("result", (e) => {
    const text = e.results[0]?.transcript ?? "";
    if (e.isFinal) {
      if (text.trim()) onText(text.trim());
      setPartial("");
    } else setPartial(text);
  });
  useSpeechRecognitionEvent("error", (e) => {
    setListening(false);
    setError(
      e.error === "no-speech" || e.error === "speech-timeout" ? "Did not hear anything. Tap the mic and speak."
        : e.error === "language-not-supported" ? "This phone cannot write Tamil speech yet. Install Google's Tamil voice typing or use English."
        : e.error === "not-allowed" ? "Microphone permission is off. Allow it in the phone settings."
        : "Voice typing did not work. You can type instead."
    );
  });

  const start = async () => {
    setError(null);
    if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
      setError("Voice typing is not available on this phone. Install the Google app, or type instead.");
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      setError(perm.canAskAgain ? "Microphone permission is needed for voice typing." : "Microphone permission is off.");
      if (!perm.canAskAgain) void Linking.openSettings();
      return;
    }
    ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: false, addsPunctuation: true });
  };

  if (compact) {
    // One small row under the description box: த | EN and a "🎤 Speak" pill.
    return (
      <View style={styles.speakCompact}>
        {listening || error ? (
          <Text style={[styles.flex, error ? styles.errorText : styles.hint]} numberOfLines={2} accessibilityLiveRegion="polite">
            {error ?? (partial || tr("Listening… speak now"))}
          </Text>
        ) : <View style={styles.flex} />}
        <View style={styles.langSeg}>
          {(["ta-IN", "en-IN"] as const).map((l) => (
            <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: lang === l, disabled: listening }} disabled={listening} onPress={() => setLang(l)}
              style={[styles.langSegBtn, lang === l && { backgroundColor: colors.inverse }]}>
              <Text style={[styles.langText, lang === l && { color: colors.onInverse }]}>{l === "ta-IN" ? "த" : "EN"}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={listening ? tr("Stop voice typing") : tr("Speak to type")}
          onPress={() => (listening ? ExpoSpeechRecognitionModule.stop() : void start())}
          style={[styles.speakPill, { backgroundColor: listening ? colors.danger : colors.accent }]}>
          <Icon name={listening ? "stop" : "mic"} size={16} color={listening ? "#FFFFFF" : colors.onAccent} />
          <Text style={[styles.speakPillText, { color: listening ? "#FFFFFF" : colors.onAccent }]}>{listening ? tr("Stop") : tr("Speak")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.speak}>
      <View style={styles.voiceRow}>
        <Pressable accessibilityRole="button" accessibilityLabel={listening ? tr("Stop voice typing") : tr("Speak to type")}
          onPress={() => (listening ? ExpoSpeechRecognitionModule.stop() : void start())}
          style={[styles.roundBtn, { backgroundColor: listening ? colors.danger : colors.accent }]}>
          <Icon name={listening ? "stop" : "mic"} size={18} color={listening ? "#FFFFFF" : colors.onAccent} />
        </Pressable>
        <Text style={[styles.voiceText, styles.flex]} accessibilityLiveRegion="polite" numberOfLines={2}>
          {listening ? partial || tr("Listening… speak now") : tr("Speak instead of typing")}
        </Text>
        {(["ta-IN", "en-IN"] as const).map((l) => (
          <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: lang === l, disabled: listening }}
            disabled={listening} onPress={() => setLang(l)}
            style={[styles.langChip, lang === l && { backgroundColor: colors.inverse, borderColor: colors.inverse }]}>
            <Text style={[styles.langText, lang === l && { color: colors.onInverse }]}>{l === "ta-IN" ? "தமிழ்" : tr("English")}</Text>
          </Pressable>
        ))}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

/* ------------------------------------------------------------------ viewer (worker, customer) */

/** Job details sent by the customer: voice text, photos (tap to enlarge) and the voice note. */
export function JobDetailsViewer({ details, compact = false }: { details: JobDetailsView | null | undefined; compact?: boolean }) {
  const styles = useStyles();
  const [viewing, setViewing] = useState<string | null>(null);
  if (!details) return null;
  const photos = details.attachments.filter((a) => a.kind === "PHOTO");
  const voice = details.attachments.find((a) => a.kind === "VOICE");
  if (!photos.length && !voice && !details.voiceTranscript) return null;

  return (
    <View style={styles.viewer}>
      {details.voiceTranscript ? <Text style={styles.transcript}>“{details.voiceTranscript}”</Text> : null}
      {voice ? <VoicePlayer source={attachmentSource(voice.url)} durationSeconds={voice.durationSeconds} /> : null}
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {photos.map((p, i) => {
            const src = attachmentSource(p.url);
            return (
              <Pressable key={p.attachmentId} accessibilityRole="imagebutton" accessibilityLabel={`Photo ${i + 1} of ${photos.length}. Open`}
                onPress={() => setViewing(p.url)}>
                <Image source={src} style={compact ? styles.thumbSmall : styles.thumb} />
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <PhotoViewer uri={viewing} onClose={() => setViewing(null)} />
    </View>
  );
}

/** Full-screen photo. A local file path or an API URL (loaded with the login header). */
export function PhotoViewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  const styles = useStyles();
  const source = uri ? (uri.startsWith("/api/") ? attachmentSource(uri) : { uri }) : null;
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.full}>
        {source ? <Image source={source} style={styles.fullImage} resizeMode="contain" accessibilityLabel={tr("Photo of the work")} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close photo")} onPress={onClose} style={styles.fullClose}>
          <Icon name="close" size={22} color="#FFFFFF" />
        </Pressable>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { gap: 10, marginBottom: 16 },
  flex: { flex: 1, minWidth: 0 },
  label: { fontFamily: fonts.bold, fontSize: 14, color: c.text },
  hint: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 17, color: c.muted },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: c.danger },
  privacy: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumbWrap: { width: 76, height: 76 },
  thumb: { width: 76, height: 76, borderRadius: 14, backgroundColor: c.surfaceAlt },
  thumbSmall: { width: 64, height: 64, borderRadius: 12, backgroundColor: c.surfaceAlt },
  thumbOverlay: { position: "absolute", inset: 0, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.45)" },
  retry: { fontFamily: fonts.extrabold, fontSize: 12, color: "#FFFFFF" },
  remove: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "#102A43", borderWidth: 2, borderColor: c.surface },
  addTile: { width: 76, height: 76, borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 2, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.border },
  addText: { fontFamily: fonts.bold, fontSize: 11, color: c.muted },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  voiceIdle: { padding: 8, borderRadius: 16, backgroundColor: c.surfaceAlt },
  voiceText: { fontFamily: fonts.medium, fontSize: 13, color: c.text },
  roundBtn: { width: 40, height: 40, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  player: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 8, borderRadius: 16, backgroundColor: c.surfaceAlt },
  bar: { flex: 1, height: 6, borderRadius: 6, overflow: "hidden", backgroundColor: c.border },
  barFill: { height: 6, backgroundColor: c.accent },
  time: { fontFamily: fonts.bold, fontSize: 12, color: c.text, minWidth: 34, textAlign: "right" },
  speak: { gap: 6, marginTop: -6, marginBottom: 14 },
  speakCompact: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -6, marginBottom: 12 },
  langSeg: { flexDirection: "row", padding: 2, borderRadius: 999, borderWidth: 1, borderColor: c.border },
  langSegBtn: { minWidth: 36, height: 30, paddingHorizontal: 8, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  speakPill: { flexDirection: "row", alignItems: "center", gap: 6, height: 38, paddingHorizontal: 14, borderRadius: 999 },
  speakPillText: { fontFamily: fonts.extrabold, fontSize: 13.5 },
  voiceWide: { width: "100%" },
  langChip: { height: 32, paddingHorizontal: 10, borderRadius: 999, justifyContent: "center", borderWidth: 1, borderColor: c.border },
  langText: { fontFamily: fonts.bold, fontSize: 12, color: c.muted },
  viewer: { gap: 8 },
  transcript: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: c.text },
  full: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center" },
  fullImage: { width: "100%", height: "85%" },
  fullClose: { position: "absolute", top: 48, right: 20, width: 44, height: 44, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" }
}));
