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

// Bulletproof Language Detector
function detectTextLanguage(text: string): string {
  let persian = 0, chinese = 0, hindi = 0, latin = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x0600 && code <= 0x06FF) persian++;
    else if (code >= 0x4E00 && code <= 0x9FFF) chinese++;
    else if (code >= 0x0900 && code <= 0x097F) hindi++;
    else if ((code >= 0x0041 && code <= 0x005A) || (code >= 0x0061 && code <= 0x007A)) latin++;
  }
  const total = persian + chinese + hindi + latin;
  if (total === 0) return "en-US";
  if (persian / total > 0.2) return "fa-IR";
  if (chinese / total > 0.2) return "zh-CN";
  if (hindi / total > 0.2) return "hi-IN";
  return "en-US";
}

export function cleanTextForSpeech(text: string): string {
  return text
    .replace(/:::md-[\w~-]+[^:]*:::/g, " ")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_#>|~]/g, "")
    .replace(/^\s*[-*+•]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function useTextToSpeech(options: TextToSpeechOptions): TextToSpeech {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<TtsState>("idle");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const langRef = useRef(options.language);

  useEffect(() => {
    langRef.current = options.language;
  }, [options.language]);

  useEffect(() => {
    if (!isTtsSupported()) return;
    setSupported(true);
    
    // UNLOCK ENGINE: Play a silent utterance on first load to unlock iOS/mobile Safari
    const unlock = () => {
      const u = new SpeechSynthesisUtterance("");
      u.volume = 0;
      window.speechSynthesis.speak(u);
      window.removeEventListener("touchstart", unlock);
      window.removeEventListener("click", unlock);
    };
    window.addEventListener("touchstart", unlock, { once: true });
    window.addEventListener("click", unlock, { once: true });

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

    const synth = window.speechSynthesis;

    // Cancel any ongoing speech
    synth.cancel();

    // If paused (iOS bug), resume
    if (synth.paused) {
      synth.resume();
    }

    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang = detectTextLanguage(text);
    utterance.lang = targetLang;
    utterance.volume = 1.0;
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    // Try to find the best voice
    const voices = synth.getVoices();
    if (voices.length > 0) {
      const baseLang = targetLang.split("-")[0].toLowerCase();
      const match = 
        voices.find(v => v.lang.toLowerCase() === targetLang.toLowerCase()) || 
        voices.find(v => v.lang.toLowerCase().startsWith(baseLang));
      if (match) utterance.voice = match;
    }

    utterance.onstart = () => {
      setState("speaking");
      setSpeakingId(id);
    };

    utterance.onend = () => {
      setState("idle");
      setSpeakingId(null);
    };

    utterance.onerror = (e) => {
      console.error("[TTS] Browser rejected speech:", e);
      setState("idle");
      setSpeakingId(null);
    };

    // INSTANT CALL - No setTimeout, no async
    synth.speak(utterance);
  }, []);

  return {
    supported,
    state,
    speakingId,
    speak,
    stop,
  };
}
