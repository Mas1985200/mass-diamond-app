import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { createDeepgramListenUrl, getDeepgramLanguageHints } from "../features/voice/deepgramConfig";
import { parseFluxTurnMessage } from "../features/voice/fluxTurn";

type VoiceState = "idle" | "connecting" | "recording" | "transcribing";

interface DeepgramVoiceOptions {
  language: string;
  onText: (text: string) => void;
  onInterimText?: (text: string) => void;
  onSpeechStarted?: () => void;
}

interface TokenResponse {
  token?: string;
  error?: string;
}

const WORKLET_URL = "/workers/deepgram-pcm-processor.js";
const MAX_SESSION_MS = 10 * 60 * 1000;

export function useDeepgramVoiceInput({
  language,
  onText,
  onInterimText,
  onSpeechStarted,
}: DeepgramVoiceOptions) {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState("");
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const muteRef = useRef<GainNode | null>(null);
  const sessionTimerRef = useRef<number | null>(null);
  const lastCompletedTurnRef = useRef(-1);
  const stopTimerRef = useRef<number | null>(null);
  const inTurnRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const activeRef = useRef(false);
  const attemptRef = useRef(0);
  const onTextRef = useRef(onText);
  const onInterimTextRef = useRef(onInterimText);
  const onSpeechStartedRef = useRef(onSpeechStarted);

  useEffect(() => { onTextRef.current = onText; }, [onText]);
  useEffect(() => { onInterimTextRef.current = onInterimText; }, [onInterimText]);
  useEffect(() => { onSpeechStartedRef.current = onSpeechStarted; }, [onSpeechStarted]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!activeRef.current || socket?.readyState !== WebSocket.OPEN) return;
    try {
      socket.send(JSON.stringify({
        type: "Configure",
        language_hints: getDeepgramLanguageHints(language),
      }));
    } catch {
      // A language update must not tear down an otherwise healthy voice session.
    }
  }, [language]);

  const releaseAudio = useCallback((): void => {
    workletRef.current?.port.close();
    workletRef.current?.disconnect();
    sourceRef.current?.disconnect();
    muteRef.current?.disconnect();
    muteRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const context = contextRef.current;
    contextRef.current = null;
    if (context && context.state !== "closed") void context.close();
    workletRef.current = null;
    sourceRef.current = null;
    streamRef.current = null;
  }, []);

  const clearTimers = useCallback((): void => {
    if (sessionTimerRef.current !== null) window.clearTimeout(sessionTimerRef.current);
    if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
    sessionTimerRef.current = null;
    stopTimerRef.current = null;
  }, []);

  const cleanup = useCallback((sendCloseMessage: boolean): void => {
    activeRef.current = false;
    inTurnRef.current = false;
    stopRequestedRef.current = false;
    clearTimers();
    releaseAudio();
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState < WebSocket.CLOSING) {
      if (sendCloseMessage && socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify({ type: "CloseStream" })); } catch { /* socket is closing */ }
      }
      socket.close(1000, "voice session finished");
    }
    setState("idle");
    onInterimTextRef.current?.("");
  }, [clearTimers, releaseAudio]);

  const stop = useCallback((): void => {
    const socket = socketRef.current;
    if (activeRef.current && socket?.readyState === WebSocket.OPEN) {
      // Always ask Flux to flush the latest audio before closing. StartOfTurn
      // can arrive a little after the first audio frames on mobile networks.
      // If no turn is active, Flux emits a non-fatal warning and the timeout
      // below safely closes the otherwise idle stream.
      stopRequestedRef.current = true;
      setState("transcribing");
      try {
        socket.send(JSON.stringify({ type: "ForceEndTurn" }));
        if (stopTimerRef.current !== null) window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = window.setTimeout(() => cleanup(true), 3_000);
      } catch {
        attemptRef.current += 1;
        cleanup(true);
      }
      return;
    }
    attemptRef.current += 1;
    cleanup(true);
  }, [cleanup]);

  const cancel = useCallback((): void => {
    attemptRef.current += 1;
    cleanup(true);
    setError("");
  }, [cleanup]);

  const start = useCallback(async (): Promise<boolean> => {
    if (activeRef.current || state !== "idle") return false;
    const attempt = ++attemptRef.current;
    setError("");
    lastCompletedTurnRef.current = -1;
    inTurnRef.current = false;
    stopRequestedRef.current = false;
    setState("connecting");

    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined" || typeof AudioContext === "undefined" || !window.WebSocket) {
        throw new Error("این مرورگر از ورودی صوتی پیوسته پشتیبانی نمی‌کند.");
      }

      // Resume immediately inside the user gesture; mobile browsers may block later resumes.
      const audioContext = new AudioContext();
      contextRef.current = audioContext;
      void audioContext.resume().catch(() => undefined);

      const audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (attempt !== attemptRef.current) {
        audioStream.getTracks().forEach((track) => track.stop());
        return false;
      }
      streamRef.current = audioStream;

      // Mint the short-lived token only after the permission prompt has completed.
      const { data, error: tokenError } = await supabase.functions.invoke<TokenResponse>("deepgram-token", {
        method: "POST",
      });
      if (attempt !== attemptRef.current) return false;
      if (tokenError || !data?.token) {
        const errorContext = tokenError && "context" in tokenError ? tokenError.context : null;
        const failure = errorContext instanceof Response
          ? await errorContext.clone().json().catch(() => null) as TokenResponse | null
          : data;
        if (failure?.error === "REGIONAL_ENDPOINT_UNAVAILABLE") {
          throw new Error("مدل زندهٔ فارسی فعلاً فقط از نقطهٔ دسترسی سراسری پشتیبانی می‌کند.");
        }
        if (failure?.error === "VOICE_PROVIDER_NOT_CONFIGURED") {
          throw new Error("موتور تشخیص زنده هنوز روی سرور تنظیم نشده است.");
        }
        if (failure?.error === "VOICE_PROVIDER_PERMISSION_DENIED") {
          throw new Error("کلید Deepgram معتبر نیست یا مجوز ساخت توکن موقت را ندارد؛ باید دسترسی کلید در داشبورد Deepgram بررسی شود.");
        }
        if (failure?.error === "VOICE_PROVIDER_RATE_LIMITED") {
          throw new Error("درخواست‌های موتور Deepgram موقتاً محدود شده؛ کمی بعد دوباره تلاش کن.");
        }
        throw new Error("موتور تشخیص زنده هنوز روی سرور تنظیم نشده یا در دسترس نیست.");
      }

      const socket = new WebSocket(
        createDeepgramListenUrl(language),
        ["bearer", data.token],
      );
      socketRef.current = socket;

      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const timeout = window.setTimeout(
          () => finish(new Error("اتصال موتور گفتار بیش از حد طول کشید.")),
          12_000,
        );
        const finish = (error?: Error): void => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          socket.removeEventListener("open", handleOpen);
          socket.removeEventListener("error", handleError);
          socket.removeEventListener("close", handleClose);
          if (error) reject(error);
          else resolve();
        };
        const handleOpen = (): void => finish();
        const handleError = (): void => finish(new Error("اتصال زنده به موتور گفتار ناموفق بود."));
        const handleClose = (): void => finish(new Error("ارتباط موتور گفتار پیش از آماده‌شدن بسته شد."));
        socket.addEventListener("open", handleOpen, { once: true });
        socket.addEventListener("error", handleError, { once: true });
        socket.addEventListener("close", handleClose, { once: true });
        if (socket.readyState === WebSocket.OPEN) finish();
        else if (socket.readyState >= WebSocket.CLOSING) handleClose();
      });

      if (attempt !== attemptRef.current || socketRef.current !== socket) {
        throw new Error("جلسهٔ صوتی لغو شد.");
      }

      socket.addEventListener("message", (event: MessageEvent<string>) => {
        if (socketRef.current !== socket || !activeRef.current) return;
        try {
          const parsed = parseFluxTurnMessage(
            JSON.parse(event.data) as unknown,
            lastCompletedTurnRef.current,
          );
          if (parsed.kind === "error") {
            cleanup(true);
            setError("موتور تشخیص گفتار خطا داد. دوباره تلاش کن.");
            return;
          }
          if (parsed.kind === "start") {
            inTurnRef.current = true;
            setState("recording");
            onInterimTextRef.current?.("");
            onSpeechStartedRef.current?.();
            return;
          }
          if (parsed.kind === "update") {
            if (parsed.transcript) inTurnRef.current = true;
            setState(stopRequestedRef.current ? "transcribing" : "recording");
            onInterimTextRef.current?.(parsed.transcript);
            return;
          }
          if (parsed.kind === "end") {
            lastCompletedTurnRef.current = parsed.turnIndex;
            inTurnRef.current = false;
            onInterimTextRef.current?.("");
            if (parsed.transcript) onTextRef.current(parsed.transcript);
            if (stopRequestedRef.current) {
              cleanup(true);
              return;
            }
            setState("recording");
          }
        } catch {
          // Ignore malformed provider frames; the stream remains active.
        }
      });

      socket.addEventListener("error", () => {
        if (socketRef.current !== socket || !activeRef.current) return;
        cleanup(false);
        setError("ارتباط تشخیص زنده قطع شد. دوباره تلاش کن.");
      });

      socket.addEventListener("close", () => {
        if (socketRef.current === socket && activeRef.current) {
          cleanup(false);
          setError("ارتباط تشخیص زنده قطع شد. دوباره تلاش کن.");
        }
      });

      await audioContext.audioWorklet.addModule(WORKLET_URL);
      if (attempt !== attemptRef.current) {
        await audioContext.close();
        return false;
      }

      const source = audioContext.createMediaStreamSource(audioStream);
      sourceRef.current = source;
      const worklet = new AudioWorkletNode(audioContext, "deepgram-pcm-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 1,
      });
      workletRef.current = worklet;
      worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        if (socket.readyState === WebSocket.OPEN && activeRef.current && event.data.byteLength) {
          socket.send(event.data);
        }
      };
      const mute = audioContext.createGain();
      mute.gain.value = 0;
      muteRef.current = mute;
      source.connect(worklet);
      worklet.connect(mute);
      mute.connect(audioContext.destination);
      if (audioContext.state === "suspended") await audioContext.resume();
      if (attempt !== attemptRef.current) return false;
      if (socket.readyState !== WebSocket.OPEN) {
        throw new Error("ارتباط تشخیص زنده قطع شد. دوباره تلاش کن.");
      }

      activeRef.current = true;
      setState("recording");
      sessionTimerRef.current = window.setTimeout(() => {
        cleanup(true);
        setError("برای کنترل هزینه، هر جلسهٔ صوتی حداکثر ۱۰ دقیقه است. دوباره شروع کن.");
      }, MAX_SESSION_MS);
      return true;
    } catch (caught) {
      if (attempt !== attemptRef.current) return false;
      cleanup(true);
      const message = caught instanceof Error ? caught.message : "تشخیص گفتار شروع نشد.";
      setError(message);
      return false;
    }
  }, [cleanup, language, state]);

  useEffect(() => () => {
    attemptRef.current += 1;
    cleanup(true);
  }, [cleanup]);

  return {
    state,
    error,
    supported: typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof AudioWorkletNode !== "undefined",
    livePreviewSupported: true,
    start,
    stop,
    cancel,
    clearError: () => setError(""),
  };
}
