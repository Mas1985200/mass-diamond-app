// src/hooks/useSpeechSynthesis.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { cleanTextForSpeech, splitSpeechText } from "../features/voice/speechText";
import { getSpeechVoiceAvailability, normalizeSpeechLanguage, selectSpeechVoice } from "../features/voice/speechVoices";
export { cleanTextForSpeech };

export type SpeechStatus =
  | "loading-voices"
  | "ready"
  | "speaking"
  | "paused"
  | "unsupported"
  | "unsupported-language"
  | "error";

export type SpeechError =
  | "api-unavailable"
  | "voices-not-loaded"
  | "language-not-supported"
  | "empty-text"
  | "synthesis-error"
  | "interrupted"
  | "unknown";

export interface SpeechState {
  status: SpeechStatus;
  error: SpeechError | null;
  voices: SpeechSynthesisVoice[];
  requestedLanguage: string | null;
  speakingId: string | null;
  isSpeaking: boolean;
  isPaused: boolean;
  engine: "native" | "tiny-ava" | null;
}

export interface SpeechOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
  onFinished?: () => void;
}

const INITIAL_STATE: SpeechState = {
  status: "loading-voices",
  error: null,
  voices: [],
  requestedLanguage: null,
  speakingId: null,
  isSpeaking: false,
  isPaused: false,
  engine: null,
};



export function useSpeechSynthesis(options: SpeechOptions = {}) {
  const [state, setState] = useState<SpeechState>(INITIAL_STATE);

  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const optionsRef = useRef(options);
  const requestIdRef = useRef(0);
  const unlockedRef = useRef(false);
  const tinyWorkerRef = useRef<Worker | null>(null);
  const tinyAudioContextRef = useRef<AudioContext | null>(null);
  const tinySourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const tinyNextPlayTimeRef = useRef(0);
  const tinyDoneRef = useRef(false);
  const tinyRequestIdRef = useRef<number | null>(null);
  const tinyMessageIdRef = useRef<string | null>(null);

  const clearTinyAudio = useCallback((): void => {
    tinyDoneRef.current = false;
    for (const source of tinySourcesRef.current) {
      try { source.stop(); } catch { /* already stopped */ }
    }
    tinySourcesRef.current = [];
    tinyNextPlayTimeRef.current = 0;
  }, []);

  const ensureTinyWorker = useCallback((): Worker => {
    if (tinyWorkerRef.current) return tinyWorkerRef.current;
    const worker = new Worker("/workers/tiny-ava.js");
    worker.onmessage = (event: MessageEvent<Record<string, unknown>>): void => {
      const message = event.data;
      const activeId = tinyRequestIdRef.current;
      if (message.type === "status") {
        if (activeId !== null) {
          setState((prev) => ({ ...prev, status: "loading-voices", error: null }));
        }
        return;
      }
      if (message.type === "ready") return;
      if (message.type === "chunk" && message.id === activeId) {
        const AudioContextConstructor = window.AudioContext;
        if (!AudioContextConstructor) {
          setState((prev) => ({ ...prev, status: "error", error: "api-unavailable", speakingId: null, isSpeaking: false }));
          return;
        }
        try {
          const context = tinyAudioContextRef.current ?? new AudioContextConstructor();
          tinyAudioContextRef.current = context;
          if (context.state === "suspended") void context.resume().catch(() => undefined);
          const samples = message.audio instanceof Float32Array ? message.audio : new Float32Array(message.audio as ArrayBuffer);
          const sampleRate = typeof message.sampleRate === "number" ? message.sampleRate : 24_000;
          const buffer = context.createBuffer(1, samples.length, sampleRate);
          buffer.getChannelData(0).set(samples);
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.connect(context.destination);
          const startAt = Math.max(context.currentTime + 0.02, tinyNextPlayTimeRef.current);
          source.start(startAt);
          tinyNextPlayTimeRef.current = startAt + buffer.duration + 0.1;
          tinySourcesRef.current.push(source);
          source.onended = () => {
            tinySourcesRef.current = tinySourcesRef.current.filter((item) => item !== source);
            if (
              tinyDoneRef.current &&
              tinyRequestIdRef.current === activeId &&
              tinySourcesRef.current.length === 0
            ) {
              tinyRequestIdRef.current = null;
              tinyMessageIdRef.current = null;
              tinyDoneRef.current = false;
              tinyNextPlayTimeRef.current = 0;
              setState((prev) => ({
                ...prev,
                status: "ready",
                error: null,
                speakingId: null,
                isSpeaking: false,
                isPaused: false,
              }));
              optionsRef.current.onFinished?.();
            }
          };
          setState((prev) => ({
            ...prev,
            status: "speaking",
            error: null,
            requestedLanguage: "fa-IR",
            speakingId: tinyMessageIdRef.current,
            isSpeaking: true,
            isPaused: false,
          }));
        } catch {
          setState((prev) => ({ ...prev, status: "error", error: "synthesis-error", speakingId: null, isSpeaking: false }));
        }
        return;
      }
      if (message.type === "done" && message.id === activeId) {
        tinyDoneRef.current = true;
        if (tinySourcesRef.current.length === 0) {
          tinyRequestIdRef.current = null;
          tinyMessageIdRef.current = null;
          tinyDoneRef.current = false;
          tinyNextPlayTimeRef.current = 0;
          setState((prev) => ({
            ...prev,
            status: "ready",
            error: null,
            speakingId: null,
            isSpeaking: false,
            isPaused: false,
          }));
          optionsRef.current.onFinished?.();
        }
        return;
      }
      if (message.type === "error" && message.id === activeId) {
        clearTinyAudio();
        tinyRequestIdRef.current = null;
        tinyMessageIdRef.current = null;
        setState((prev) => ({
          ...prev,
          status: "error",
          error: "synthesis-error",
          speakingId: null,
          isSpeaking: false,
          isPaused: false,
        }));
      }
    };
    worker.onerror = () => {
      tinyRequestIdRef.current = null;
      tinyMessageIdRef.current = null;
      clearTinyAudio();
      setState((prev) => ({ ...prev, status: "error", error: "synthesis-error", speakingId: null, isSpeaking: false, isPaused: false }));
    };
    tinyWorkerRef.current = worker;
    return worker;
  }, [clearTinyAudio]);

  optionsRef.current = options;

  const refreshVoices = useCallback((): SpeechSynthesisVoice[] => {
    const synthesis = synthesisRef.current;
    if (!synthesis) return [];

    try {
      const voices = synthesis.getVoices();
      setState((prev) => {
        if (prev.engine === "tiny-ava") return { ...prev, voices };
        const shouldResolveAvailability =
          prev.status === "loading-voices" ||
          prev.status === "unsupported-language";
        if (!shouldResolveAvailability) return { ...prev, voices };

        const requested = prev.requestedLanguage ?? "";
        const hasNativeVoice = Boolean(selectSpeechVoice(voices, requested));
        const hasPersianFallback = requested.toLowerCase().split("-")[0] === "fa" && !hasNativeVoice;
        const availability = getSpeechVoiceAvailability(voices, requested);
        return {
          ...prev,
          voices,
          status: hasPersianFallback ? "ready" : availability,
          error:
            hasPersianFallback
              ? null
              : availability === "unsupported-language"
                ? "language-not-supported"
                : null,
          speakingId:
            availability === "unsupported-language" ? null : prev.speakingId,
          isSpeaking:
            availability === "unsupported-language" ? false : prev.isSpeaking,
          isPaused:
            availability === "unsupported-language" ? false : prev.isPaused,
        };
      });
      return voices;
    } catch {
      return [];
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setState((prev) => ({
        ...prev,
        status: "unsupported",
        error: "api-unavailable",
      }));
      return () => {
        tinyWorkerRef.current?.terminate();
        tinyWorkerRef.current = null;
        clearTinyAudio();
        const context = tinyAudioContextRef.current;
        tinyAudioContextRef.current = null;
        if (context && context.state !== "closed") void context.close().catch(() => undefined);
      };
    }

    const synthesis = window.speechSynthesis;
    synthesisRef.current = synthesis;

    const handleVoicesChanged = () => refreshVoices();
    synthesis.addEventListener("voiceschanged", handleVoicesChanged);
    refreshVoices();

    const unlock = () => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;
      const silent = new SpeechSynthesisUtterance(" ");
      silent.volume = 0;
      try {
        synthesis.speak(silent);
      } catch {
        // ignore
      }
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("click", unlock);
    };
    window.addEventListener("touchstart", unlock, { once: true });
    window.addEventListener("click", unlock, { once: true });

    return () => {
      requestIdRef.current += 1;
      if (activeUtteranceRef.current) {
        synthesis.cancel();
        activeUtteranceRef.current = null;
      }
      synthesis.removeEventListener("voiceschanged", handleVoicesChanged);
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("click", unlock);
      synthesisRef.current = null;
      tinyWorkerRef.current?.terminate();
      tinyWorkerRef.current = null;
      clearTinyAudio();
      const tinyContext = tinyAudioContextRef.current;
      tinyAudioContextRef.current = null;
      if (tinyContext && tinyContext.state !== "closed") void tinyContext.close().catch(() => undefined);
    };
  }, [refreshVoices, clearTinyAudio]);

  const speak = useCallback(
    (text: string, language: string, messageId: string): { ok: boolean; error?: SpeechError } => {
      const synthesis = synthesisRef.current;
      const cleanText = cleanTextForSpeech(text);
      if (!cleanText) {
        setState((prev) => ({ ...prev, error: "empty-text" }));
        return { ok: false, error: "empty-text" };
      }

      const normalized = normalizeSpeechLanguage(language);
      if (!normalized) {
        setState((prev) => ({ ...prev, error: "language-not-supported" }));
        return { ok: false, error: "language-not-supported" };
      }

      const currentVoices = synthesis?.getVoices() ?? [];
      const voice = synthesis ? selectSpeechVoice(currentVoices, normalized) : null;
      if (!voice && normalized.toLowerCase().split("-")[0] === "fa") {
        if (tinyRequestIdRef.current !== null) tinyWorkerRef.current?.postMessage({ type: "cancel", id: tinyRequestIdRef.current });
        requestIdRef.current += 1;
        const currentRequestId = requestIdRef.current;
        activeUtteranceRef.current = null;
        synthesis?.cancel();
        clearTinyAudio();
        tinyRequestIdRef.current = currentRequestId;
        tinyMessageIdRef.current = messageId;
        tinyDoneRef.current = false;
        setState((prev) => ({
          ...prev,
          status: "loading-voices",
          error: null,
          voices: currentVoices,
          requestedLanguage: normalized,
          speakingId: messageId,
          isSpeaking: false,
          isPaused: false,
          engine: "tiny-ava",
        }));
        try {
          const AudioContextConstructor = window.AudioContext;
          if (AudioContextConstructor && !tinyAudioContextRef.current) {
            tinyAudioContextRef.current = new AudioContextConstructor();
            if (tinyAudioContextRef.current.state === "suspended") void tinyAudioContextRef.current.resume().catch(() => undefined);
          }
          ensureTinyWorker().postMessage({
            type: "speak",
            id: currentRequestId,
            text: cleanText,
            voice: "mana",
            speed: 1.0,
            pitchShift: 0,
            pitchRange: 1.05,
          });
          return { ok: true };
        } catch {
          tinyRequestIdRef.current = null;
          tinyMessageIdRef.current = null;
          setState((prev) => ({ ...prev, status: "error", error: "synthesis-error", speakingId: null }));
          return { ok: false, error: "synthesis-error" };
        }
      }
      if (!synthesis) {
        setState((prev) => ({ ...prev, status: "unsupported", error: "api-unavailable" }));
        return { ok: false, error: "api-unavailable" };
      }
      if (currentVoices.length === 0) {
        setState((prev) => ({ ...prev, status: "loading-voices", error: "voices-not-loaded", requestedLanguage: normalized }));
        return { ok: false, error: "voices-not-loaded" };
      }
      if (!voice) {
        setState((prev) => ({
          ...prev,
          status: "unsupported-language",
          error: "language-not-supported",
          voices: currentVoices,
          requestedLanguage: normalized,
          speakingId: null,
          isSpeaking: false,
          isPaused: false,
        }));
        return { ok: false, error: "language-not-supported" };
      }

      const chunks = splitSpeechText(cleanText);
      if (chunks.length === 0) return { ok: false, error: "empty-text" };

      requestIdRef.current += 1;
      const currentRequestId = requestIdRef.current;
      activeUtteranceRef.current = null;
      synthesis.cancel();
      if (tinyRequestIdRef.current !== null) tinyWorkerRef.current?.postMessage({ type: "cancel", id: tinyRequestIdRef.current });
      clearTinyAudio();
      tinyRequestIdRef.current = null;
      tinyMessageIdRef.current = null;

      setState((prev) => ({
        ...prev,
        status: "speaking",
        error: null,
        voices: currentVoices,
        requestedLanguage: normalized,
        speakingId: messageId,
        isSpeaking: false,
        isPaused: false,
        engine: "native",
      }));

      const speakChunk = (index: number): void => {
        if (requestIdRef.current !== currentRequestId) return;
        const chunk = chunks[index];
        if (!chunk) {
          activeUtteranceRef.current = null;
          setState((prev) => ({
            ...prev,
            status: "ready",
            error: null,
            speakingId: null,
            isSpeaking: false,
            isPaused: false,
          }));
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunk);
        utterance.voice = voice;
        utterance.lang = voice.lang;
        utterance.rate = Math.min(2, Math.max(0.5, optionsRef.current.rate ?? 1));
        utterance.pitch = Math.min(2, Math.max(0, optionsRef.current.pitch ?? 1));
        utterance.volume = Math.min(1, Math.max(0, optionsRef.current.volume ?? 1));
        activeUtteranceRef.current = utterance;

        const isCurrent = () =>
          requestIdRef.current === currentRequestId &&
          activeUtteranceRef.current === utterance;

        utterance.onstart = () => {
          if (!isCurrent()) return;
          setState((prev) => ({
            ...prev,
            status: "speaking",
            isSpeaking: true,
            isPaused: false,
          }));
        };

        utterance.onend = () => {
          if (!isCurrent()) return;
          if (index + 1 < chunks.length) {
            speakChunk(index + 1);
            return;
          }
          activeUtteranceRef.current = null;
          setState((prev) => ({
            ...prev,
            status: "ready",
            error: null,
            speakingId: null,
            isSpeaking: false,
            isPaused: false,
          }));
          optionsRef.current.onFinished?.();
        };

        utterance.onerror = (event: SpeechSynthesisErrorEvent) => {
          if (!isCurrent()) return;
          activeUtteranceRef.current = null;
          const isInterrupted = event.error === "interrupted" || event.error === "canceled";
          setState((prev) => ({
            ...prev,
            status: isInterrupted ? "ready" : "error",
            error: isInterrupted ? null : "synthesis-error",
            speakingId: null,
            isSpeaking: false,
            isPaused: false,
          }));
        };

        utterance.onpause = () => {
          if (!isCurrent()) return;
          setState((prev) => ({ ...prev, status: "paused", isPaused: true }));
        };

        utterance.onresume = () => {
          if (!isCurrent()) return;
          setState((prev) => ({ ...prev, status: "speaking", isPaused: false }));
        };

        try {
          synthesis.speak(utterance);
        } catch {
          if (isCurrent()) {
            activeUtteranceRef.current = null;
            setState((prev) => ({
              ...prev,
              status: "error",
              error: "synthesis-error",
              speakingId: null,
              isSpeaking: false,
              isPaused: false,
            }));
          }
        }
      };

      speakChunk(0);
      return { ok: true };
    },
    [clearTinyAudio, ensureTinyWorker]
  );

  const unlockAudio = useCallback((): void => {
    if (typeof window === "undefined") return;
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    try {
      const context = tinyAudioContextRef.current ?? new AudioContextConstructor();
      tinyAudioContextRef.current = context;
      if (context.state === "suspended") void context.resume().catch(() => undefined);
    } catch {
      // Audio will be attempted again when the user explicitly plays a reply.
    }
  }, []);

  const stop = useCallback(() => {
    const synthesis = synthesisRef.current;
    requestIdRef.current += 1;
    activeUtteranceRef.current = null;
    synthesis?.cancel();
    if (tinyRequestIdRef.current !== null) tinyWorkerRef.current?.postMessage({ type: "cancel", id: tinyRequestIdRef.current });
    tinyRequestIdRef.current = null;
    tinyMessageIdRef.current = null;
    clearTinyAudio();
    setState((prev) => ({
      ...prev,
      status: prev.voices.length > 0 ? "ready" : "loading-voices",
      error: null,
      speakingId: null,
      isSpeaking: false,
      isPaused: false,
      engine: null,
    }));
  }, [clearTinyAudio]);

  const pause = useCallback(() => {
    const synthesis = synthesisRef.current;
    if (synthesis && activeUtteranceRef.current) synthesis.pause();
    else if (tinyAudioContextRef.current) void tinyAudioContextRef.current.suspend().catch(() => undefined);
    else return;
    setState((prev) => ({ ...prev, status: "paused", isPaused: true }));
  }, []);

  const resume = useCallback(() => {
    const synthesis = synthesisRef.current;
    if (synthesis && activeUtteranceRef.current) synthesis.resume();
    else if (tinyAudioContextRef.current) void tinyAudioContextRef.current.resume().catch(() => undefined);
    else return;
    setState((prev) => ({ ...prev, status: "speaking", isPaused: false }));
  }, []);

  return {
    ...state,
    speak,
    stop,
    pause,
    resume,
    unlockAudio,
    refreshVoices,
    isSupported: state.status !== "unsupported" || (typeof Worker !== "undefined" && typeof window !== "undefined" && "AudioContext" in window),
  };
}
