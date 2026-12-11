// src/hooks/useTextToSpeech.ts
import { useCallback, useEffect, useRef, useState } from "react";

export type TtsState = "idle" | "speaking" | "paused";

export interface TextToSpeechOptions {
  readonly language: string;
}

export interface TextToSpeech {
  readonly supported: boolean;
  readonly state: TtsState;
  readonly speakingId: string | null;
  readonly speak: (text: string, id: string) => void;
  readonly stop: () => void;
  readonly pause: () => void;
  readonly resume: () => void;
}

function isTtsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function mapLanguage(lang: string): string {
  const map: Record<string, string> = {
    fa: "fa-IR", en: "en-US", zh: "zh-CN", hi: "hi-IN",
    ar: "ar-SA", tr: "tr-TR", fr: "fr-FR", de: "de-DE", es: "es-ES", ru: "ru-RU",
  };
  return map[lang] || "en-US";
}

export function useTextToSpeech(options: TextToSpeechOptions): TextToSpeech {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<TtsState>("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const langRef = useRef(options.language);

  useEffect(() => {
    langRef.current = options.language;
  }, [options.language]);

  useEffect(() => {
    if (!isTtsSupported()) return;
    setSupported(true);

    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices();
    };

    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    return () => {
      window.speechSynthesis.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    if (!isTtsSupported()) return;
    window.speechSynthesis.cancel();
    setState("idle");
    setSpeakingId(null);
  }, []);

  const speak = useCallback((text: string, id: string) => {
    if (!isTtsSupported() || !text.trim()) return;

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utteranceRef.current = utterance;

    const targetLang = mapLanguage(langRef.current);
    utterance.lang = targetLang;

    const voices = voicesRef.current;
    const exactMatch = voices.find((v) => v.lang === targetLang);
    const partialMatch = voices.find((v) => v.lang.startsWith(targetLang.split("-")[0]));
    
    if (exactMatch) utterance.voice = exactMatch;
    else if (partialMatch) utterance.voice = partialMatch;

    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      setState("speaking");
      setSpeakingId(id);
    };

    utterance.onend = () => {
      setState("idle");
      setSpeakingId(null);
    };

    utterance.onerror = (e) => {
      console.warn("TTS error:", e);
      setState("idle");
      setSpeakingId(null);
    };

    setTimeout(() => {
      window.speechSynthesis.speak(utterance);
    }, 50);
  }, []);

  const pause = useCallback(() => {
    if (!isTtsSupported()) return;
    window.speechSynthesis.pause();
    setState("paused");
  }, []);

  const resume = useCallback(() => {
    if (!isTtsSupported()) return;
    window.speechSynthesis.resume();
    setState("speaking");
  }, []);

  return {
    supported,
    state,
    speakingId,
    speak,
    stop,
    pause,
    resume,
  };
}
