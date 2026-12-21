import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

type VoiceState = "idle" | "connecting" | "recording" | "transcribing";

interface DeepgramVoiceOptions {
  language: string;
  onText: (text: string) => void;
  onInterimText?: (text: string) => void;
}

interface TokenResponse {
  token?: string;
  error?: string;
}

const WORKLET_URL = "/workers/deepgram-pcm-processor.js";
const MAX_TURN_MS = 180_000;
const DEEPGRAM_URL = "wss://api.deepgram.com/v1/listen";

function joinTranscript(left: string, right: string): string {
  return [left.trim(), right.trim()].filter(Boolean).join(" ").replace(/\s+/g, " ");
}

export function useDeepgramVoiceInput({
  language,
  onText,
  onInterimText,
}: DeepgramVoiceOptions) {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState("");
  const socketRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const keepAliveRef = useRef<number | null>(null);
  const finalizeTimerRef = useRef<number | null>(null);
  const maxTurnTimerRef = useRef<number | null>(null);
  const finalTranscriptRef = useRef("");
  const activeRef = useRef(false);
  const finishingRef = useRef(false);
  const attemptRef = useRef(0);
  const onTextRef = useRef(onText);
  const onInterimTextRef = useRef(onInterimText);

  useEffect(() => { onTextRef.current = onText; }, [onText]);
  useEffect(() => { onInterimTextRef.current = onInterimText; }, [onInterimText]);

  const releaseAudio = useCallback((): void => {
    workletRef.current?.port.close();
    workletRef.current?.disconnect();
    sourceRef.current?.disconnect();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    const context = contextRef.current;
    contextRef.current = null;
    if (context && context.state !== "closed") void context.close();
    workletRef.current = null;
    sourceRef.current = null;
    streamRef.current = null;
  }, []);

  const clearTimers = useCallback((): void => {
    if (keepAliveRef.current !== null) window.clearInterval(keepAliveRef.current);
    if (finalizeTimerRef.current !== null) window.clearTimeout(finalizeTimerRef.current);
    if (maxTurnTimerRef.current !== null) window.clearTimeout(maxTurnTimerRef.current);
    keepAliveRef.current = null;
    finalizeTimerRef.current = null;
    maxTurnTimerRef.current = null;
  }, []);

  const cleanup = useCallback((closeSocket: boolean): void => {
    activeRef.current = false;
    finishingRef.current = false;
    clearTimers();
    releaseAudio();
    const socket = socketRef.current;
    socketRef.current = null;
    if (socket && socket.readyState < WebSocket.CLOSING) {
      if (closeSocket && socket.readyState === WebSocket.OPEN) {
        try { socket.send(JSON.stringify({ type: "CloseStream" })); } catch { /* socket is closing */ }
      }
      socket.close(1000, "voice turn finished");
    }
    setState("idle");
  }, [clearTimers, releaseAudio]);

  const complete = useCallback((transcript: string): void => {
    if (!activeRef.current || finishingRef.current) return;
    finishingRef.current = true;
    const finalText = transcript.trim();
    cleanup(true);
    onInterimTextRef.current?.("");
    if (finalText) onTextRef.current(finalText);
    else setError("گفتاری تشخیص داده نشد. دوباره صحبت کن.");
  }, [cleanup]);

  const cancel = useCallback((): void => {
    attemptRef.current += 1;
    finalTranscriptRef.current = "";
    cleanup(true);
    onInterimTextRef.current?.("");
    setError("");
  }, [cleanup]);

  const stop = useCallback((): void => {
    const socket = socketRef.current;
    if (!activeRef.current || finishingRef.current) return;
    setState("transcribing");
    if (socket?.readyState === WebSocket.OPEN) {
      try { socket.send(JSON.stringify({ type: "Finalize" })); } catch { /* close below */ }
    }
    finalizeTimerRef.current = window.setTimeout(() => {
      complete(finalTranscriptRef.current);
    }, 900);
  }, [complete]);

  const start = useCallback(async (): Promise<boolean> => {
    if (activeRef.current || state !== "idle") return false;
    const attempt = ++attemptRef.current;
    setError("");
    finalTranscriptRef.current = "";
    setState("connecting");

    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.WebSocket) {
        throw new Error("این مرورگر از ورودی صوتی زنده پشتیبانی نمی‌کند.");
      }

      const { data, error: tokenError } = await supabase.functions.invoke<TokenResponse>("deepgram-token", {
        method: "POST",
      });
      if (attempt !== attemptRef.current) return false;
      if (tokenError || !data?.token) {
        const code = data?.error;
        if (code === "VOICE_PROVIDER_NOT_CONFIGURED") {
          throw new Error("موتور تشخیص زنده هنوز روی سرور تنظیم نشده است.");
        }
        throw new Error("اتصال موتور تشخیص گفتار برقرار نشد. کمی بعد دوباره تلاش کن.");
      }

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

      const params = new URLSearchParams({
        model: "nova-3",
        language: language.toLowerCase().startsWith("fa") ? "fa" : language.split("-")[0] || "en",
        encoding: "linear16",
        sample_rate: "16000",
        channels: "1",
        interim_results: "true",
        smart_format: "true",
        punctuate: "true",
        endpointing: "450",
        utterance_end_ms: "900",
        vad_events: "true",
      });
      const socket = new WebSocket(`${DEEPGRAM_URL}?${params.toString()}`, ["bearer", data.token]);
      socketRef.current = socket;

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error("اتصال موتور گفتار بیش از حد طول کشید.")), 12_000);
        socket.addEventListener("open", () => { window.clearTimeout(timeout); resolve(); }, { once: true });
        socket.addEventListener("error", () => { window.clearTimeout(timeout); reject(new Error("اتصال زنده به موتور گفتار ناموفق بود.")); }, { once: true });
      });

      if (attempt !== attemptRef.current || socketRef.current !== socket) throw new Error("جلسهٔ صوتی لغو شد.");

      socket.addEventListener("message", (event: MessageEvent<string>) => {
        if (socketRef.current !== socket || !activeRef.current) return;
        try {
          const message = JSON.parse(event.data) as {
            type?: string;
            is_final?: boolean;
            speech_final?: boolean;
            channel?: { alternatives?: Array<{ transcript?: string }> };
          };
          if (message.type !== "Results") return;
          const transcript = message.channel?.alternatives?.[0]?.transcript?.trim() ?? "";
          if (message.is_final && transcript) {
            finalTranscriptRef.current = joinTranscript(finalTranscriptRef.current, transcript);
          }
          const current = message.is_final
            ? finalTranscriptRef.current
            : joinTranscript(finalTranscriptRef.current, transcript);
          if (current) onInterimTextRef.current?.(current);
          if (message.speech_final) complete(message.is_final ? finalTranscriptRef.current : joinTranscript(finalTranscriptRef.current, transcript));
        } catch {
          // Ignore malformed provider frames; the connection remains active.
        }
      });

      socket.addEventListener("close", () => {
        if (socketRef.current === socket && activeRef.current && !finishingRef.current) {
          cleanup(false);
          setError("ارتباط تشخیص زنده قطع شد. دوباره تلاش کن.");
        }
      });

      const audioContext = new AudioContext();
      contextRef.current = audioContext;
      await audioContext.audioWorklet.addModule(WORKLET_URL);
      if (attempt !== attemptRef.current) {
        await audioContext.close();
        return false;
      }
      const source = audioContext.createMediaStreamSource(audioStream);
      sourceRef.current = source;
      const worklet = new AudioWorkletNode(audioContext, "deepgram-pcm-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        channelCount: 1,
      });
      workletRef.current = worklet;
      worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        if (socket.readyState === WebSocket.OPEN && activeRef.current && event.data.byteLength) {
          socket.send(event.data);
        }
      };
      source.connect(worklet);
      if (audioContext.state === "suspended") await audioContext.resume();
      if (attempt !== attemptRef.current) return false;
      if (socket.readyState !== WebSocket.OPEN) throw new Error("ارتباط تشخیص زنده قطع شد. دوباره تلاش کن.");

      activeRef.current = true;
      setState("recording");
      maxTurnTimerRef.current = window.setTimeout(stop, MAX_TURN_MS);
      keepAliveRef.current = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          try { socket.send(JSON.stringify({ type: "KeepAlive" })); } catch { /* reconnect on close */ }
        }
      }, 5_000);
      return true;
    } catch (caught) {
      if (attempt !== attemptRef.current) return false;
      cleanup(true);
      const message = caught instanceof Error ? caught.message : "تشخیص گفتار شروع نشد.";
      setError(message);
      return false;
    }
  }, [cleanup, complete, language, state, stop]);

  useEffect(() => () => cleanup(true), [cleanup]);

  return {
    state,
    error,
    supported: typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && typeof AudioWorkletNode !== "undefined",
    livePreviewSupported: true,
    start,
    stop,
    cancel,
    clearError: () => setError(""),
  };
}
