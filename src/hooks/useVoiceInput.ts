// src/hooks/useVoiceInput.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_ATTEMPTS, mayTryAgain, retryPauseMs, shouldKeepRecording } from "../features/voice/retryPolicy";
import { normalizeTranscript } from "../features/voice/textNormalizer";
import { normalizeDetectedLanguage } from "../features/voice/transcriptLanguage";
import { supabase } from "../lib/supabase";

export type VoiceState = "idle" | "recording" | "transcribing";
export type VoiceErrorCode = "unsupported" | "permission" | "no_microphone" | "auth" | "no_speech" | "rate_limited" | "network" | "failed";

export interface VoiceInputOptions {
  readonly language: string;
  readonly onText: (text: string, raw: string) => void;
  readonly onInterimText?: (text: string) => void;
  readonly getContext?: () => string;
}

export interface VoiceInput {
  readonly supported: boolean;
  readonly livePreviewSupported: boolean;
  readonly state: VoiceState;
  readonly error: VoiceErrorCode | null;
  readonly seconds: number;
  readonly canRetry: boolean;
  readonly start: (options?: { readonly autoStopOnSilence?: boolean }) => Promise<void>;
  readonly stop: () => void;
  readonly cancel: () => void;
  readonly retry: () => void;
  readonly clearError: () => void;
}

const MAX_RECORD_SECONDS = 300;
const MIN_AUDIO_BYTES = 800;
const AUDIO_BITS_PER_SECOND = 48_000; // Mono speech bitrate keeps 5-minute recordings within the server upload limit.
const MAX_CONTEXT_SEND_CHARS = 1000;
const ATTEMPT_TIMEOUT_MS = 45_000;
const CLOUD_PREVIEW_INTERVAL_MS = 5_000; // Keep the fallback below the transcription endpoint rate limit.
const VOICE_ACTIVITY_THRESHOLD = 0.012;
const VOICE_SILENCE_END_MS = 1_100;

const MIME_CANDIDATES: readonly string[] = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

interface LiveSpeechResult {
  readonly isFinal: boolean;
  readonly 0: { readonly transcript: string };
}
interface LiveSpeechEvent {
  readonly results: ArrayLike<LiveSpeechResult>;
}
interface LiveSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: LiveSpeechEvent) => void) | null;
  onerror: ((event: { readonly error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type LiveSpeechConstructor = new () => LiveSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: LiveSpeechConstructor;
    webkitSpeechRecognition?: LiveSpeechConstructor;
  }
}


function isVoiceSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices !== "undefined" && typeof navigator.mediaDevices.getUserMedia === "function" && typeof MediaRecorder !== "undefined";
}

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const candidate of MIME_CANDIDATES) { if (MediaRecorder.isTypeSupported(candidate)) return candidate; }
  return "";
}

function micErrorCode(failure: unknown): VoiceErrorCode {
  const name = typeof failure === "object" && failure !== null && "name" in failure && typeof (failure as { name: unknown }).name === "string" ? (failure as { name: string }).name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") return "permission";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "no_microphone";
  return "failed";
}

function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isOffline(): boolean { return typeof navigator !== "undefined" && navigator.onLine === false; }

interface PendingRecording { readonly blob: Blob; readonly requestId: string; }

function transcribeUrl(): string | null {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/+$/, "")}/functions/v1/transcribe` : null;
}

type Reply = { readonly ok: true; readonly text: string; readonly language: string } | { readonly ok: false; readonly code: VoiceErrorCode; readonly retry: boolean };


function readReply(payload: unknown): Reply {
  if (typeof payload !== "object" || payload === null) return { ok: false, code: "failed", retry: true };
  const record = payload as { success?: unknown; text?: unknown; language?: unknown; error?: unknown };
  if (record.success === true && typeof record.text === "string") return {
    ok: true,
    text: record.text.trim(),
    language: typeof record.language === "string" ? record.language : "",
  };
  const detail = typeof record.error === "object" && record.error !== null ? (record.error as { code?: unknown; retryable?: unknown }) : null;
  const serverCode = typeof detail?.code === "string" ? detail.code : "";
  if (serverCode === "RATE_LIMITED") return { ok: false, code: "rate_limited", retry: false };
  if (serverCode === "AUTH_REQUIRED") return { ok: false, code: "auth", retry: false };
  if (serverCode === "AUDIO_TOO_SHORT") return { ok: false, code: "no_speech", retry: false };
  return { ok: false, code: "failed", retry: detail?.retryable === true };
}

type Attempt = { readonly kind: "reply"; readonly reply: Reply } | { readonly kind: "network" };

async function sendOnce(url: string, anonKey: string, token: string, blob: Blob, requestId: string, language: string, context: string, controllerRef: { current: AbortController | null }): Promise<Attempt> {
  const form = new FormData();
  form.append("audio", blob, "recording");
  form.append("request_id", requestId);
  if (language) form.append("language", language);
  if (context) form.append("context", context);

  const controller = new AbortController();
  controllerRef.current = controller;
  const timer = window.setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);

  try {
    const response = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: anonKey }, body: form, signal: controller.signal });
    const payload: unknown = await response.json().catch(() => null);
    return { kind: "reply", reply: readReply(payload) };
  } catch { return { kind: "network" }; } finally { window.clearTimeout(timer); }
}

export function useVoiceInput(options: VoiceInputOptions): VoiceInput {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<VoiceErrorCode | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [canRetry, setCanRetry] = useState(false);
  const [livePreviewSupported, setLivePreviewSupported] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const liveRecognitionRef = useRef<LiveSpeechRecognition | null>(null);
  const finalSpeechTranscriptRef = useRef("");
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sessionRef = useRef(0);
  const busyRef = useRef(false);
  const tickRef = useRef<number | null>(null);
  const limitRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cloudPreviewTimerRef = useRef<number | null>(null);
  const cloudPreviewAbortRef = useRef<AbortController | null>(null);
  const cloudPreviewRecorderRef = useRef<MediaRecorder | null>(null);
  const cloudPreviewChunksRef = useRef<Blob[]>([]);
  const cloudPreviewActiveRef = useRef(false);
  const pendingRef = useRef<PendingRecording | null>(null);
  const detectedLanguageRef = useRef("");
  const silenceTimerRef = useRef<number | null>(null);
  const silenceAudioContextRef = useRef<AudioContext | null>(null);

  const onTextRef = useRef(options.onText);
  const onInterimTextRef = useRef(options.onInterimText);
  const languageRef = useRef(options.language);
  const getContextRef = useRef(options.getContext);
  const isRecordingRef = useRef(false);

  useEffect(() => {
    onTextRef.current = options.onText;
    onInterimTextRef.current = options.onInterimText;
    languageRef.current = options.language;
    getContextRef.current = options.getContext;
  });


  // Persian live preview records independent 5-second audio segments and sends
  // each segment to Whisper's automatic language detection. This avoids the
  // browser's Persian-only SpeechRecognition mode and avoids repeatedly
  // uploading the entire growing recording.
  const startCloudMixedLanguagePreview = useCallback((session: number): boolean => {
    const url = transcribeUrl();
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    const stream = streamRef.current;
    if (!url || !anonKey || !stream) return false;

    cloudPreviewActiveRef.current = true;
    const pendingSegments: Blob[] = [];
    const previewSegments: string[] = [];
    let processingSegments = false;

    // Keep segments in recording order. A slow Whisper request must not cause
    // the next 5-second segment to be silently discarded.
    const processSegments = async (): Promise<void> => {
      if (processingSegments) return;
      processingSegments = true;
      try {
        while (
          pendingSegments.length > 0 &&
          cloudPreviewActiveRef.current &&
          session === sessionRef.current &&
          isRecordingRef.current
        ) {
          const blob = pendingSegments.shift();
          if (!blob) continue;
          try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;
            if (!token || session !== sessionRef.current || !isRecordingRef.current) continue;

            const result = await sendOnce(
              url,
              anonKey,
              token,
              blob,
              newRequestId(),
              languageRef.current || "fa",
              "",
              cloudPreviewAbortRef,
            );

            if (session !== sessionRef.current || !isRecordingRef.current) continue;
            if (result.kind === "reply" && result.reply.ok && result.reply.text) {
              const detectedLanguage = normalizeDetectedLanguage(result.reply.language, languageRef.current || "fa", result.reply.text);
              previewSegments.push(normalizeTranscript(result.reply.text, detectedLanguage));
              onInterimTextRef.current?.(previewSegments.join(" ").slice(-4000));
            }
          } catch {
            // Live preview is best-effort. Final transcription remains authoritative.
          } finally {
            cloudPreviewAbortRef.current = null;
          }
        }
      } finally {
        processingSegments = false;
        if (
          pendingSegments.length > 0 &&
          cloudPreviewActiveRef.current &&
          session === sessionRef.current &&
          isRecordingRef.current
        ) {
          void processSegments();
        }
      }
    };

    const sendSegment = (blob: Blob): void => {
      if (session !== sessionRef.current || !isRecordingRef.current) return;
      pendingSegments.push(blob);
      void processSegments();
    };

    const startSegment = (): void => {
      if (!cloudPreviewActiveRef.current || session !== sessionRef.current || !isRecordingRef.current) return;
      try {
        const mimeType = recorderRef.current?.mimeType || pickMimeType();
        const segmentRecorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
          : new MediaRecorder(stream);
        cloudPreviewRecorderRef.current = segmentRecorder;
        cloudPreviewChunksRef.current = [];
        segmentRecorder.ondataavailable = (event) => {
          if (event.data.size > 0) cloudPreviewChunksRef.current.push(event.data);
        };
        segmentRecorder.onstop = () => {
          if (cloudPreviewRecorderRef.current === segmentRecorder) cloudPreviewRecorderRef.current = null;
          const blob = new Blob(cloudPreviewChunksRef.current, { type: segmentRecorder.mimeType || mimeType || "audio/webm" });
          cloudPreviewChunksRef.current = [];
          if (cloudPreviewActiveRef.current && session === sessionRef.current && isRecordingRef.current && blob.size >= MIN_AUDIO_BYTES) {
            void sendSegment(blob);
          }
          startSegment();
        };
        segmentRecorder.start(1000);
      } catch {
        cloudPreviewActiveRef.current = false;
        if (cloudPreviewTimerRef.current !== null) {
          window.clearInterval(cloudPreviewTimerRef.current);
          cloudPreviewTimerRef.current = null;
        }
        setLivePreviewSupported(false);
      }
    };

    startSegment();
    if (!cloudPreviewActiveRef.current) return false;
    cloudPreviewTimerRef.current = window.setInterval(() => {
      const recorder = cloudPreviewRecorderRef.current;
      if (recorder?.state === "recording") recorder.stop();
    }, CLOUD_PREVIEW_INTERVAL_MS);
    setLivePreviewSupported(true);
    return true;
  }, []);

  // Browser speech recognition is used only for the faint, live preview.
  // The final text always comes from the server transcription pipeline.
  const startLivePreview = useCallback((session: number): boolean => {
    const requestedLanguage = languageRef.current.trim().toLowerCase().split(/[-_]/)[0] ?? "";
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    // Prefer native streaming recognition when the browser exposes it, including
    // Persian. The 5-second Whisper preview remains a fallback for Firefox and
    // other browsers without SpeechRecognition.
    if (!Recognition) {
      if (requestedLanguage === "fa") return startCloudMixedLanguagePreview(session);
      setLivePreviewSupported(false);
      return false;
    }

    const languageMap: Record<string, string> = {
      fa: "fa-IR", en: "en-US", zh: "zh-CN", hi: "hi-IN",
      ar: "ar-SA", tr: "tr-TR", fr: "fr-FR", de: "de-DE",
      es: "es-ES", ru: "ru-RU", nl: "nl-NL", ja: "ja-JP",
    };

    try {
      const recognition = new Recognition();
      let previewUnavailable = false;
      recognition.lang = languageMap[languageRef.current.toLowerCase().split("-")[0] ?? ""] ?? languageRef.current;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        if (session !== sessionRef.current || !isRecordingRef.current) return;
        const pieces: string[] = [];
        const finalPieces: string[] = [];
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          const value = result?.[0]?.transcript?.trim();
          if (value) {
            pieces.push(value);
            if (result.isFinal) finalPieces.push(value);
          }
        }
        if (finalPieces.length > 0) finalSpeechTranscriptRef.current = finalPieces.join(" ").trim();
        const preview = pieces.join(" ").trim();
        if (!preview) return;
        // Keep Latin-only interim results too: Persian speakers often switch to
        // English within the same sentence (for example, "سلام, how are you?").
        // The recognizer is configured for the UI language, but any English
        // words it does return must not be silently discarded.
        onInterimTextRef.current?.(normalizeTranscript(preview, languageRef.current));
      };
      recognition.onerror = (event) => {
        // Live preview is best-effort; the independent recorder remains active.
        if (["not-allowed", "service-not-allowed", "language-not-supported", "network", "aborted"].includes(event.error ?? "")) {
          previewUnavailable = true;
          setLivePreviewSupported(false);
          onInterimTextRef.current?.("");
        }
      };
      recognition.onend = () => {
        if (previewUnavailable || session !== sessionRef.current || !isRecordingRef.current) return;
        try { recognition.start(); } catch {
          previewUnavailable = true;
          setLivePreviewSupported(false);
          onInterimTextRef.current?.("");
        }
      };
      liveRecognitionRef.current = recognition;
      recognition.start();
      setLivePreviewSupported(true);
      return true;
    } catch {
      liveRecognitionRef.current = null;
      setLivePreviewSupported(false);
      return false;
    }
  }, [startCloudMixedLanguagePreview]);

  const stopLivePreview = useCallback((abort = false): void => {
    cloudPreviewActiveRef.current = false;
    if (cloudPreviewTimerRef.current !== null) {
      window.clearInterval(cloudPreviewTimerRef.current);
      cloudPreviewTimerRef.current = null;
    }
    const cloudRecorder = cloudPreviewRecorderRef.current;
    cloudPreviewRecorderRef.current = null;
    if (cloudRecorder?.state === "recording") {
      cloudRecorder.onstop = null;
      cloudRecorder.stop();
    }
    cloudPreviewChunksRef.current = [];
    cloudPreviewAbortRef.current?.abort();
    cloudPreviewAbortRef.current = null;
    const recognition = liveRecognitionRef.current;
    liveRecognitionRef.current = null;
    if (!recognition) return;
    recognition.onend = null;
    recognition.onresult = null;
    try {
      if (abort) recognition.abort();
      else recognition.stop();
    } catch { /* Recognition may already have stopped. */ }
  }, []);

  const keepPending = useCallback((pending: PendingRecording | null): void => { pendingRef.current = pending; setCanRetry(pending !== null); }, []);

  const release = useCallback((): void => {
    if (tickRef.current !== null) { window.clearInterval(tickRef.current); tickRef.current = null; }
    if (limitRef.current !== null) { window.clearTimeout(limitRef.current); limitRef.current = null; }
    if (silenceTimerRef.current !== null) { window.clearInterval(silenceTimerRef.current); silenceTimerRef.current = null; }
    const audioContext = silenceAudioContextRef.current;
    silenceAudioContextRef.current = null;
    if (audioContext && audioContext.state !== "closed") void audioContext.close().catch(() => undefined);
    if (streamRef.current) { streamRef.current.getTracks().forEach((track) => track.stop()); streamRef.current = null; }
  }, []);

  const transcribe = useCallback(async (session: number, blob: Blob, requestId: string): Promise<void> => {
    const url = transcribeUrl();
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    let code: VoiceErrorCode | null = null;
    let text = "";
    let serviceSaidRetry = false;
    let context = "";
    detectedLanguageRef.current = "";

    try {
      const getContext = getContextRef.current;
      context = getContext ? getContext().trim().slice(-MAX_CONTEXT_SEND_CHARS) : "";
    } catch { context = ""; }

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) code = "auth";
      else if (!url || !anonKey) code = "failed";
      else {
        const startedAt = Date.now();
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
          if (isOffline()) { code = "network"; serviceSaidRetry = true; break; }
          const result = await sendOnce(url, anonKey, token, blob, requestId, languageRef.current, context, abortRef);
          if (session !== sessionRef.current) return;
          let retryable = false;
          if (result.kind === "network") { code = "network"; retryable = true; }
          else if (result.reply.ok) { code = null; text = result.reply.text; detectedLanguageRef.current = result.reply.language; break; }
          else { code = result.reply.code; retryable = result.reply.retry; }
          serviceSaidRetry = retryable;
          if (!retryable || !mayTryAgain(attempt, Date.now() - startedAt)) break;
          await new Promise<void>((resolve) => { window.setTimeout(resolve, retryPauseMs(attempt)); });
          if (session !== sessionRef.current) return;
        }
      }
    } catch { code = "network"; serviceSaidRetry = true; }

    if (session !== sessionRef.current) return;
    abortRef.current = null; busyRef.current = false; isRecordingRef.current = false; setState("idle"); setSeconds(0);
    keepPending(code !== null && shouldKeepRecording(code, serviceSaidRetry) ? { blob, requestId } : null);

    if (onInterimTextRef.current) onInterimTextRef.current("");
    if (code) { setError(code); return; }
    const transcriptLanguage = normalizeDetectedLanguage(detectedLanguageRef.current, languageRef.current, text);
    detectedLanguageRef.current = "";
    const cleaned = normalizeTranscript(text, transcriptLanguage);
    if (!cleaned) { setError("no_speech"); return; }
    onTextRef.current(cleaned, text);
  }, [keepPending]);

  const finish = useCallback((session: number, mimeType: string): void => {
    const browserTranscript = finalSpeechTranscriptRef.current.trim();
    finalSpeechTranscriptRef.current = "";
    stopLivePreview(true);
    release();
    if (session !== sessionRef.current) { chunksRef.current = []; return; }
    isRecordingRef.current = false;
    const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
    chunksRef.current = []; recorderRef.current = null;

    if (blob.size < MIN_AUDIO_BYTES) {
      onInterimTextRef.current?.("");
      busyRef.current = false; setState("idle"); setSeconds(0); setError("no_speech"); return;
    }
    // When the browser supplies a complete Persian recognition result, use it
    // immediately instead of waiting for a second full-file Whisper request.
    // Firefox and browsers without Web Speech continue through the Whisper path.
    if (languageRef.current.toLowerCase().split(/[-_]/)[0] === "fa" && /[\\u0600-\\u06FF]/.test(browserTranscript)) {
      const cleaned = normalizeTranscript(browserTranscript, "fa");
      if (cleaned) {
        busyRef.current = false;
        setState("idle");
        setSeconds(0);
        onInterimTextRef.current?.("");
        onTextRef.current(cleaned, browserTranscript);
        return;
      }
    }
    setState("transcribing");
    void transcribe(session, blob, newRequestId());
  }, [release, stopLivePreview, transcribe]);

  const startMediaRecorder = useCallback(async (session: number): Promise<void> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: { ideal: 1 },
          echoCancellation: { ideal: true },
          noiseSuppression: { ideal: true },
          autoGainControl: { ideal: true },
        },
      });
    } catch (failure) {
      if (session !== sessionRef.current) return;
      stopLivePreview(true);
      onInterimTextRef.current?.("");
      isRecordingRef.current = false;
      busyRef.current = false;
      setError(micErrorCode(failure));
      return;
    }

    if (!isRecordingRef.current || session !== sessionRef.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const mime = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: AUDIO_BITS_PER_SECOND })
        : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      stopLivePreview(true);
      onInterimTextRef.current?.("");
      isRecordingRef.current = false;
      busyRef.current = false;
      setError("unsupported");
      return;
    }

    streamRef.current = stream;
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0 && session === sessionRef.current) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      finish(session, recorder.mimeType || mime);
    };
    recorder.onerror = () => {
      if (session !== sessionRef.current) return;
      release();
      stopLivePreview(true);
      onInterimTextRef.current?.("");
      chunksRef.current = [];
      recorderRef.current = null;
      isRecordingRef.current = false;
      busyRef.current = false;
      setState("idle");
      setSeconds(0);
      setError("failed");
    };

    try {
      recorder.start(1000);
    } catch {
      release();
      stopLivePreview(true);
      onInterimTextRef.current?.("");
      recorderRef.current = null;
      isRecordingRef.current = false;
      busyRef.current = false;
      setError("failed");
      return;
    }

    const startedAt = Date.now();
    setSeconds(0);
    setState("recording");
    tickRef.current = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    );
    limitRef.current = window.setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, MAX_RECORD_SECONDS * 1000);
  }, [finish, release, stopLivePreview]);

  const start = useCallback(async (startOptions?: { readonly autoStopOnSilence?: boolean }): Promise<void> => {
    if (busyRef.current) return;
    if (!isVoiceSupported()) {
      setError("unsupported");
      return;
    }

    busyRef.current = true;
    isRecordingRef.current = true;
    finalSpeechTranscriptRef.current = "";
    setError(null);
    keepPending(null);

    const session = sessionRef.current + 1;
    sessionRef.current = session;
    await startMediaRecorder(session);
    if (session === sessionRef.current && isRecordingRef.current && recorderRef.current?.state === "recording") {
      startLivePreview(session);
      if (startOptions?.autoStopOnSilence) {
        const stream = streamRef.current;
        const AudioContextConstructor = window.AudioContext;
        if (stream && AudioContextConstructor) {
          try {
            const audioContext = new AudioContextConstructor();
            void audioContext.resume().catch(() => undefined);
            const source = audioContext.createMediaStreamSource(stream);
            const analyser = audioContext.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            silenceAudioContextRef.current = audioContext;
            const samples = new Uint8Array(analyser.fftSize);
            let lastVoiceAt = 0;
            let silenceStartedAt = 0;
            let speechFrames = 0;
            silenceTimerRef.current = window.setInterval(() => {
              if (session !== sessionRef.current || !isRecordingRef.current || recorderRef.current?.state !== "recording") {
                if (silenceTimerRef.current !== null) window.clearInterval(silenceTimerRef.current);
                silenceTimerRef.current = null;
                return;
              }
              analyser.getByteTimeDomainData(samples);
              let energy = 0;
              for (let index = 0; index < samples.length; index += 1) {
                const sample = (samples[index] - 128) / 128;
                energy += sample * sample;
              }
              const rms = Math.sqrt(energy / samples.length);
              const now = Date.now();
              if (rms >= VOICE_ACTIVITY_THRESHOLD) {
                speechFrames += 1;
                if (speechFrames >= 2) lastVoiceAt = now;
                silenceStartedAt = 0;
              } else {
                speechFrames = 0;
                if (lastVoiceAt > 0) {
                  if (silenceStartedAt === 0) silenceStartedAt = now;
                  if (now - silenceStartedAt >= VOICE_SILENCE_END_MS && now - lastVoiceAt >= VOICE_SILENCE_END_MS) {
                    if (silenceTimerRef.current !== null) window.clearInterval(silenceTimerRef.current);
                    silenceTimerRef.current = null;
                    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
                  }
                }
              }
            }, 120);
          } catch {
            // Voice chat remains usable with the microphone button as a manual turn-end fallback.
          }
        }
      }
    }
  }, [keepPending, startLivePreview, startMediaRecorder]);

  const stop = useCallback((): void => {
    isRecordingRef.current = false;
    stopLivePreview(false);
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
  }, [stopLivePreview]);

  const retry = useCallback((): void => {
    const pending = pendingRef.current;
    if (!pending || busyRef.current) return;
    busyRef.current = true; setError(null);
    const session = sessionRef.current + 1; sessionRef.current = session;
    setSeconds(0); setState("transcribing");
    void transcribe(session, pending.blob, pending.requestId);
  }, [transcribe]);

  const cancel = useCallback((): void => {
    isRecordingRef.current = false;
    finalSpeechTranscriptRef.current = "";
    stopLivePreview(true);
    sessionRef.current += 1;
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    const recorder = recorderRef.current; recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    release(); chunksRef.current = []; keepPending(null); busyRef.current = false; setState("idle"); setSeconds(0);
    if (onInterimTextRef.current) onInterimTextRef.current("");
    setLivePreviewSupported(false);
  }, [keepPending, release, stopLivePreview]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      stopLivePreview(true);
      onInterimTextRef.current?.("");
      sessionRef.current += 1;
      if (abortRef.current) abortRef.current.abort();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      release(); pendingRef.current = null;
    };
  }, [release, stopLivePreview]);

  return { supported: isVoiceSupported(), livePreviewSupported, state, error, seconds, canRetry, start, stop, cancel, retry, clearError };
}
