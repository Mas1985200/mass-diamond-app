// src/hooks/useSpeechSynthesis.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { cleanTextForSpeech, splitSpeechText } from "../features/voice/speechText";
export { cleanTextForSpeech } from "../features/voice/speechText";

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
}

export interface SpeechOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
}

const INITIAL_STATE: SpeechState = {
  status: "loading-voices",
  error: null,
  voices: [],
  requestedLanguage: null,
  speakingId: null,
  isSpeaking: false,
  isPaused: false,
};

function normalizeLanguage(language: string): string {
  return language.trim().replace(/_/g, "-").toLowerCase();
}

function getLanguageBase(language: string): string {
  return normalizeLanguage(language).split("-")[0];
}

function selectVoice(
  voices: SpeechSynthesisVoice[],
  requestedLanguage: string
): SpeechSynthesisVoice | null {
  const requested = normalizeLanguage(requestedLanguage);
  if (!requested) return null;

  const requestedBase = getLanguageBase(requested);
  const matchingVoices = voices.filter((voice) => {
    if (!voice.lang) return false;
    return getLanguageBase(voice.lang) === requestedBase;
  });

  if (matchingVoices.length === 0) return null;

  const exactMatch = matchingVoices.find(
    (voice) => normalizeLanguage(voice.lang) === requested
  );
  if (exactMatch) return exactMatch;

  return matchingVoices.find((v) => v.default) ?? matchingVoices[0];
}

export function useSpeechSynthesis(options: SpeechOptions = {}) {
  const [state, setState] = useState<SpeechState>(INITIAL_STATE);

  const synthesisRef = useRef<SpeechSynthesis | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const optionsRef = useRef(options);
  const requestIdRef = useRef(0);
  const unlockedRef = useRef(false);

  optionsRef.current = options;

  const refreshVoices = useCallback((): SpeechSynthesisVoice[] => {
    const synthesis = synthesisRef.current;
    if (!synthesis) return [];

    try {
      const voices = synthesis.getVoices();
      setState((prev) => ({
        ...prev,
        voices,
        status:
          voices.length > 0 && prev.status === "loading-voices"
            ? "ready"
            : prev.status,
      }));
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
      return;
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
    };
  }, [refreshVoices]);

  const speak = useCallback(
    (text: string, language: string, messageId: string): { ok: boolean; error?: SpeechError } => {
      const synthesis = synthesisRef.current;
      if (!synthesis) {
        setState((prev) => ({ ...prev, status: "unsupported", error: "api-unavailable" }));
        return { ok: false, error: "api-unavailable" };
      }

      const cleanText = cleanTextForSpeech(text);
      if (!cleanText) {
        setState((prev) => ({ ...prev, error: "empty-text" }));
        return { ok: false, error: "empty-text" };
      }

      const normalized = normalizeLanguage(language);
      if (!normalized) {
        setState((prev) => ({ ...prev, error: "language-not-supported" }));
        return { ok: false, error: "language-not-supported" };
      }

      const currentVoices = synthesis.getVoices();
      if (currentVoices.length === 0) {
        setState((prev) => ({
          ...prev,
          status: "loading-voices",
          error: "voices-not-loaded",
          requestedLanguage: normalized,
        }));
        return { ok: false, error: "voices-not-loaded" };
      }

      const voice = selectVoice(currentVoices, normalized);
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

      setState((prev) => ({
        ...prev,
        status: "speaking",
        error: null,
        voices: currentVoices,
        requestedLanguage: normalized,
        speakingId: messageId,
        isSpeaking: false,
        isPaused: false,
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
    []
  );

  const stop = useCallback(() => {
    const synthesis = synthesisRef.current;
    requestIdRef.current += 1;
    activeUtteranceRef.current = null;
    synthesis?.cancel();
    setState((prev) => ({
      ...prev,
      status: prev.voices.length > 0 ? "ready" : "loading-voices",
      error: null,
      speakingId: null,
      isSpeaking: false,
      isPaused: false,
    }));
  }, []);

  const pause = useCallback(() => {
    const synthesis = synthesisRef.current;
    if (!synthesis || !activeUtteranceRef.current) return;
    synthesis.pause();
    setState((prev) => ({ ...prev, status: "paused", isPaused: true }));
  }, []);

  const resume = useCallback(() => {
    const synthesis = synthesisRef.current;
    if (!synthesis || !activeUtteranceRef.current) return;
    synthesis.resume();
    setState((prev) => ({ ...prev, status: "speaking", isPaused: false }));
  }, []);

  return {
    ...state,
    speak,
    stop,
    pause,
    resume,
    refreshVoices,
    isSupported: state.status !== "unsupported",
  };
}
