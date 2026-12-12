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
}

function isTtsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

// Detect the dominant language of the text
function detectTextLanguage(text: string): string {
  let persian = 0, chinese = 0, hindi = 0, latin = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code >= 0x0600 && code <= 0x06FF) persian++;
    else if (code >= 0x4E00 && code <= 0x9FFF) chinese++;
    else if (code >= 0x0900 && code <= 0x097F) hindi++;
    else if ((code >= 0x0041 && code <= 0x005A) || (code >= 0x0061 && code <= 0x007A)) latin++;
  }
  const total = persian + chinese + hindi + latin;
  if (total === 0) return "en-US";
  if (persian > total * 0.3) return "fa-IR";
  if (chinese > total * 0.3) return "zh-CN";
  if (hindi > total * 0.3) return "hi-IN";
  if (latin > total * 0.3) return "en-US";
  return "en-US";
}

// Clean markdown/urls/emojis for speech
export function cleanTextForSpeech(text: string): string {
  return text
    // Remove card markers
    .replace(/:::md-[\w~-]+[^:]*:::/g, " ")
    // Remove code blocks
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    // Remove markdown links but keep the text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    // Remove bare URLs
    .replace(/https?:\/\/\S+/gi, " ")
    // Remove www URLs
    .replace(/\bwww\.\S+/gi, " ")
    // Remove HTML tags
    .replace(/<[^>]+>/g, " ")
    // Remove markdown emphasis/headers
    .replace(/[*_#>~]/g, "")
    // Remove list markers at start
    .replace(/^\s*[-*+•]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    // Remove emojis and special unicode
    .replace(/[\u{1F000}-\u{1FAFF}]/gu, "")
    .replace(/[\u{2600}-\u{27BF}]/gu, "")
    .replace(/[\u{2B00}-\u{2BFF}]/gu, "")
    .replace(/[\uFE00-\uFE0F]/g, "")
    .replace(/[\u200D]/g, "")
    // Replace nbsp with space
    .replace(/\u00A0/g, " ")
    // Collapse whitespace
    .replace(/\s+/g, " ")
    .trim();
}

export function useTextToSpeech(options: TextToSpeechOptions): TextToSpeech {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<TtsState>("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const langRef = useRef(options.language);

  useEffect(() => {
    langRef.current = options.language;
  }, [options.language]);

  useEffect(() => {
    if (!isTtsSupported()) return;
    setSupported(true);

    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        voicesRef.current = voices;
      }
    };

    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }

    const timer = setTimeout(loadVoices, 100);

    return () => {
      clearTimeout(timer);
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

    if (voicesRef.current.length === 0) {
      voicesRef.current = window.speechSynthesis.getVoices();
    }

    window.speechSynthesis.cancel();

    const targetLang = detectTextLanguage(text);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLang;

    const voices = voicesRef.current;
    const exactMatch = voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase());
    const baseLang = targetLang.split("-")[0].toLowerCase();
    const partialMatch = voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));

    if (exactMatch) utterance.voice = exactMatch;
    else if (partialMatch) utterance.voice = partialMatch;

    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    utterance.onstart = () => {
      setState("speaking");
      setSpeakingId(id);
    };

    utterance.onend = () => {
      setState("idle");
      setSpeakingId(null);
    };

    utterance.onerror = () => {
      setState("idle");
      setSpeakingId(null);
    };

    setTimeout(() => {
      window.speechSynthesis.speak(utterance);
    }, 30);
  }, []);

  return {
    supported,
    state,
    speakingId,
    speak,
    stop,
  };
}
