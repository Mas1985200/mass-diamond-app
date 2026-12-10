// src/hooks/useVoiceInput.ts
import { useCallback, useEffect, useRef, useState } from "react";

import {
  MAX_ATTEMPTS,
  mayTryAgain,
  retryPauseMs,
  shouldKeepRecording,
} from "../features/voice/retryPolicy";
import { normalizeTranscript } from "../features/voice/textNormalizer";
import { supabase } from "../lib/supabase";

export type VoiceState = "idle" | "recording" | "transcribing";

export type VoiceErrorCode =
  | "unsupported"
  | "permission"
  | "no_microphone"
  | "auth"
  | "no_speech"
  | "rate_limited"
  | "network"
  | "failed";

export interface VoiceInputOptions {
  readonly language: string;
  readonly onText: (text: string, raw: string) => void;
  readonly onInterimText?: (text: string) => void;
  readonly getContext?: () => string;
}

export interface VoiceInput {
  readonly supported: boolean;
  readonly state: VoiceState;
  readonly error: VoiceErrorCode | null;
  readonly seconds: number;
  readonly canRetry: boolean;
  readonly start: () => Promise<void>;
  readonly stop: () => void;
  readonly cancel: () => void;
  readonly retry: () => void;
  readonly clearError: () => void;
}

const MAX_RECORD_SECONDS = 300;
const MIN_AUDIO_BYTES = 800;
const AUDIO_BITS_PER_SECOND = 64_000;
const MAX_CONTEXT_SEND_CHARS = 600;
const ATTEMPT_TIMEOUT_MS = 20_000;
// How often we send audio to backend for interim transcription (rolling window)
const INTERIM_INTERVAL_MS = 2000;
// How much rolling window audio we keep (last N chunks of INTERIM_INTERVAL_MS)
const INTERIM_WINDOW_CHUNKS = 3; // = 6 seconds rolling window

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const MIME_CANDIDATES: readonly string[] = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];

function isVoiceSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices !== "undefined" &&
    typeof navigator.mediaDevices.getUserMedia === "function" &&
    typeof MediaRecorder !== "undefined"
  );
}

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  for (const candidate of MIME_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) return candidate;
  }
  return "";
}

function micErrorCode(failure: unknown): VoiceErrorCode {
  const name =
    typeof failure === "object" && failure !== null && "name" in failure && typeof (failure as { name: unknown }).name === "string"
      ? (failure as { name: string }).name
      : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") return "permission";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "no_microphone";
  return "failed";
}

function newRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

interface PendingRecording {
  readonly blob: Blob;
  readonly requestId: string;
}

function transcribeUrl(): string | null {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  return base ? `${base.replace(/\/+$/, "")}/functions/v1/transcribe` : null;
}

type Reply =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly code: VoiceErrorCode; readonly retry: boolean };

function readReply(payload: unknown): Reply {
  if (typeof payload !== "object" || payload === null) return { ok: false, code: "failed", retry: true };
  const record = payload as { success?: unknown; text?: unknown; error?: unknown };
  if (record.success === true && typeof record.text === "string") return { ok: true, text: record.text.trim() };

  const detail = typeof record.error === "object" && record.error !== null ? (record.error as { code?: unknown; retryable?: unknown }) : null;
  const serverCode = typeof detail?.code === "string" ? detail.code : "";

  if (serverCode === "RATE_LIMITED") return { ok: false, code: "rate_limited", retry: false };
  if (serverCode === "AUTH_REQUIRED") return { ok: false, code: "auth", retry: false };
  if (serverCode === "AUDIO_TOO_SHORT") return { ok: false, code: "no_speech", retry: false };
  return { ok: false, code: "failed", retry: detail?.retryable === true };
}

type Attempt = { readonly kind: "reply"; readonly reply: Reply } | { readonly kind: "network" };

async function sendOnce(
  url: string, anonKey: string, token: string, blob: Blob, requestId: string, language: string, context: string,
  controllerRef: { current: AbortController | null },
  interim: boolean = false,
): Promise<Attempt> {
  const form = new FormData();
  form.append("audio", blob, "recording");
  form.append("request_id", requestId);
  if (language) form.append("language", language);
  if (context) form.append("context", context);
  if (interim) form.append("interim", "true");

  const controller = new AbortController();
  controllerRef.current = controller;
  // Interim requests get a short timeout so they don't block the next chunk
  const timeoutMs = interim ? 6000 : ATTEMPT_TIMEOUT_MS;
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
      body: form,
      signal: controller.signal,
    });
    const payload: unknown = await response.json().catch(() => null);
    return { kind: "reply", reply: readReply(payload) };
  } catch {
    return { kind: "network" };
  } finally {
    window.clearTimeout(timer);
  }
}

export function useVoiceInput(options: VoiceInputOptions): VoiceInput {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<VoiceErrorCode | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [canRetry, setCanRetry] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sessionRef = useRef(0);
  const busyRef = useRef(false);
  const tickRef = useRef<number | null>(null);
  const limitRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingRef = useRef<PendingRecording | null>(null);
  const interimAbortRef = useRef<AbortController | null>(null);

  const onTextRef = useRef(options.onText);
  const onInterimTextRef = useRef(options.onInterimText);
  const languageRef = useRef(options.language);
  const getContextRef = useRef(options.getContext);
  const isRecordingRef = useRef(false);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    onTextRef.current = options.onText;
    onInterimTextRef.current = options.onInterimText;
    languageRef.current = options.language;
    getContextRef.current = options.getContext;
  });

  const keepPending = useCallback((pending: PendingRecording | null): void => {
    pendingRef.current = pending;
    setCanRetry(pending !== null);
  }, []);

  const release = useCallback((): void => {
    if (tickRef.current !== null) { window.clearInterval(tickRef.current); tickRef.current = null; }
    if (limitRef.current !== null) { window.clearTimeout(limitRef.current); limitRef.current = null; }
    if (streamRef.current) { streamRef.current.getTracks().forEach((track) => track.stop()); streamRef.current = null; }
  }, []);

  const transcribe = useCallback(async (session: number, blob: Blob, requestId: string): Promise<void> => {
    const url = transcribeUrl();
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    let code: VoiceErrorCode | null = null;
    let text = "";
    let serviceSaidRetry = false;
    let context = "";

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
          const result = await sendOnce(url, anonKey, token, blob, requestId, languageRef.current, context, abortRef, false);
          if (session !== sessionRef.current) return;
          let retryable = false;
          if (result.kind === "network") { code = "network"; retryable = true; }
          else if (result.reply.ok) { code = null; text = result.reply.text; break; }
          else { code = result.reply.code; retryable = result.reply.retry; }
          serviceSaidRetry = retryable;
          if (!retryable || !mayTryAgain(attempt, Date.now() - startedAt)) break;
          await new Promise<void>((resolve) => { window.setTimeout(resolve, retryPauseMs(attempt)); });
          if (session !== sessionRef.current) return;
        }
      }
    } catch { code = "network"; serviceSaidRetry = true; }

    if (session !== sessionRef.current) return;
    abortRef.current = null; busyRef.current = false; setState("idle"); setSeconds(0);
    keepPending(code !== null && shouldKeepRecording(code, serviceSaidRetry) ? { blob, requestId } : null);

    if (code) { setError(code); return; }
    const cleaned = normalizeTranscript(text, languageRef.current);
    if (!cleaned) { setError("no_speech"); return; }
    onTextRef.current(cleaned, text);
  }, [keepPending]);

  // Send interim (preview) transcription for a rolling window
  const sendInterim = useCallback(async (blob: Blob): Promise<void> => {
    if (!isRecordingRef.current) return;
    if (isOffline()) return;

    const url = transcribeUrl();
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
    if (!url || !anonKey) return;

    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;

      // Cancel any previous interim request
      if (interimAbortRef.current) {
        try { interimAbortRef.current.abort(); } catch {}
      }

      let context = "";
      try {
        const getContext = getContextRef.current;
        context = getContext ? getContext().trim().slice(-MAX_CONTEXT_SEND_CHARS) : "";
      } catch { context = ""; }

      const result = await sendOnce(
        url, anonKey, token, blob,
        `interim-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        languageRef.current, context, interimAbortRef, true
      );

      if (!isRecordingRef.current) return;

      if (result.kind === "reply" && result.reply.ok && result.reply.text) {
        const cleaned = normalizeTranscript(result.reply.text, languageRef.current);
        if (cleaned && onInterimTextRef.current) {
          onInterimTextRef.current(cleaned);
        }
      }
    } catch {
      // Interim failures are silent - the user will still get the final transcript
    } finally {
      interimAbortRef.current = null;
    }
  }, []);

  const finish = useCallback((session: number, mimeType: string): void => {
    // Cancel any in-flight interim
    if (interimAbortRef.current) {
      try { interimAbortRef.current.abort(); } catch {}
      interimAbortRef.current = null;
    }
    release();
    if (session !== sessionRef.current) { chunksRef.current = []; return; }
    const blob = new Blob(chunksRef.current, { type: mimeType || "audio/webm" });
    chunksRef.current = []; recorderRef.current = null;

    if (blob.size < MIN_AUDIO_BYTES) {
      busyRef.current = false; setState("idle"); setSeconds(0); setError("no_speech"); return;
    }
    setState("transcribing");
    void transcribe(session, blob, newRequestId());
  }, [release, transcribe]);

  const startMediaRecorder = useCallback(async (): Promise<void> => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true },
      });
    } catch (failure) {
      busyRef.current = false; setError(micErrorCode(failure)); return;
    }

    if (!isRecordingRef.current) { stream.getTracks().forEach(t => t.stop()); return; }

    const mime = pickMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: AUDIO_BITS_PER_SECOND }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop()); busyRef.current = false; setError("unsupported"); return;
    }

    streamRef.current = stream; recorderRef.current = recorder; chunksRef.current = [];

    let interimInFlight = false;
    let lastInterimChunkCount = 0;

    recorder.ondataavailable = async (e) => {
      if (e.data.size === 0) return;
      chunksRef.current.push(e.data);
      const currentChunkCount = chunksRef.current.length;

      // Trigger an interim transcription every INTERIM_WINDOW_CHUNKS chunks
      if (
        isRecordingRef.current &&
        !interimInFlight &&
        currentChunkCount > lastInterimChunkCount &&
        currentChunkCount % 1 === 0 // every chunk once we have enough
      ) {
        // Build rolling window: last INTERIM_WINDOW_CHUNKS chunks
        const windowStart = Math.max(0, currentChunkCount - INTERIM_WINDOW_CHUNKS);
        const windowChunks = chunksRef.current.slice(windowStart);
        const interimBlob = new Blob(windowChunks, { type: recorder.mimeType || "audio/webm" });
        if (interimBlob.size >= MIN_AUDIO_BYTES) {
          lastInterimChunkCount = currentChunkCount;
          interimInFlight = true;
          void sendInterim(interimBlob).finally(() => { interimInFlight = false; });
        }
      }
    };

    recorder.onstop = () => { finish(sessionRef.current, recorder.mimeType || mime); };
    recorder.onerror = () => {
      release();
      if (isRecordingRef.current) { chunksRef.current = []; recorderRef.current = null; busyRef.current = false; setState("idle"); setSeconds(0); setError("failed"); }
    };

    try {
      // timeslice: emit a dataavailable event every INTERIM_INTERVAL_MS
      recorder.start(INTERIM_INTERVAL_MS);
    } catch {
      release(); recorderRef.current = null; busyRef.current = false; setError("failed"); return;
    }

    const startedAt = Date.now();
    setSeconds(0); setState("recording");
    tickRef.current = window.setInterval(() => setSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    limitRef.current = window.setTimeout(() => { if (recorder.state === "recording") recorder.stop(); }, MAX_RECORD_SECONDS * 1000);
  }, [finish, release, sendInterim]);

  const start = useCallback(async (): Promise<void> => {
    if (busyRef.current) return;
    if (!isVoiceSupported()) { setError("unsupported"); return; }

    busyRef.current = true; isRecordingRef.current = true;
    setError(null); keepPending(null);
    const session = sessionRef.current + 1; sessionRef.current = session;

    // Try Web Speech API first for real-time typing (may fail in some regions)
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (SpeechRecognition) {
      try {
        const recognition = new SpeechRecognition();
        // Use proper language codes (e.g. fa-IR, en-US, zh-CN, hi-IN)
        const langMap: Record<string, string> = { fa: "fa-IR", en: "en-US", zh: "zh-CN", hi: "hi-IN" };
        recognition.lang = langMap[languageRef.current] || languageRef.current || "en-US";
        recognition.interimResults = true;
        recognition.continuous = true;
        recognitionRef.current = recognition;

        let finalTranscript = "";
        let webSpeechFailed = false;

        recognition.onresult = (event: any) => {
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              finalTranscript += event.results[i][0].transcript + " ";
            } else {
              interim += event.results[i][0].transcript;
            }
          }
          if (onInterimTextRef.current) onInterimTextRef.current((finalTranscript + interim).trim());
        };

        recognition.onerror = (event: any) => {
          console.warn("Web Speech API error:", event.error);
          // Fall back to MediaRecorder if browser API is blocked/fails
          if (
            event.error === "network" ||
            event.error === "service-not-allowed" ||
            event.error === "not-allowed" ||
            event.error === "aborted"
          ) {
            webSpeechFailed = true;
            try { recognition.abort(); } catch {}
            recognitionRef.current = null;
            if (isRecordingRef.current) {
              void startMediaRecorder();
            }
          } else {
            setError(micErrorCode(event)); setState("idle"); busyRef.current = false; isRecordingRef.current = false;
          }
        };

        recognition.onend = () => {
          if (webSpeechFailed) return; // Fallback handles everything
          if (isRecordingRef.current) {
            try { recognition.start(); } catch {}
          } else {
            setState("idle"); busyRef.current = false;
            if (finalTranscript.trim() && onTextRef.current) {
              onTextRef.current(normalizeTranscript(finalTranscript.trim(), languageRef.current), finalTranscript.trim());
            }
            if (onInterimTextRef.current) onInterimTextRef.current("");
          }
        };

        recognition.start();
        setState("recording");
        setSeconds(0);
        tickRef.current = window.setInterval(() => setSeconds(prev => prev + 1), 1000);
        return;
      } catch (e) {
        console.warn("Failed to start Web Speech API, falling back...", e);
      }
    }

    // Fallback: MediaRecorder + backend streaming
    await startMediaRecorder();
  }, [keepPending, startMediaRecorder]);

  const stop = useCallback((): void => {
    isRecordingRef.current = false;
    if (interimAbortRef.current) {
      try { interimAbortRef.current.abort(); } catch {}
      interimAbortRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      return;
    }
    const recorder = recorderRef.current;
    if (recorder && recorder.state === "recording") recorder.stop();
  }, []);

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
    sessionRef.current += 1;
    if (interimAbortRef.current) { try { interimAbortRef.current.abort(); } catch {} interimAbortRef.current = null; }
    if (recognitionRef.current) { try { recognitionRef.current.abort(); } catch {} recognitionRef.current = null; }
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    const recorder = recorderRef.current; recorderRef.current = null;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    release(); chunksRef.current = []; keepPending(null); busyRef.current = false; setState("idle"); setSeconds(0);
    if (onInterimTextRef.current) onInterimTextRef.current("");
  }, [keepPending, release]);

  const clearError = useCallback(() => setError(null), []);

  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      sessionRef.current += 1;
      if (interimAbortRef.current) { try { interimAbortRef.current.abort(); } catch {} }
      if (recognitionRef.current) { try { recognitionRef.current.abort(); } catch {} }
      if (abortRef.current) abortRef.current.abort();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") recorder.stop();
      release(); pendingRef.current = null;
    };
  }, [release]);

  return { supported: isVoiceSupported(), state, error, seconds, canRetry, start, stop, cancel, retry, clearError };
}
