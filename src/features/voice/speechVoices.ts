export interface SpeechVoiceLike {
  readonly lang: string;
  readonly default?: boolean;
}

export type SpeechVoiceAvailability =
  | "loading-voices"
  | "ready"
  | "unsupported-language";

export function normalizeSpeechLanguage(language: string): string {
  return language.trim().replace(/_/g, "-").toLowerCase();
}

function languageBase(language: string): string {
  return normalizeSpeechLanguage(language).split("-")[0] ?? "";
}

export function selectSpeechVoice<T extends SpeechVoiceLike>(
  voices: readonly T[],
  requestedLanguage: string,
): T | null {
  const requested = normalizeSpeechLanguage(requestedLanguage);
  if (!requested) return null;

  const base = languageBase(requested);
  const matching = voices.filter(
    (voice) => Boolean(voice.lang) && languageBase(voice.lang) === base,
  );
  if (matching.length === 0) return null;

  return (
    matching.find((voice) => normalizeSpeechLanguage(voice.lang) === requested) ??
    matching.find((voice) => voice.default) ??
    matching[0] ??
    null
  );
}

export function getSpeechVoiceAvailability(
  voices: readonly SpeechVoiceLike[],
  requestedLanguage: string,
): SpeechVoiceAvailability {
  if (voices.length === 0) return "loading-voices";
  if (!requestedLanguage) return "ready";
  return selectSpeechVoice(voices, requestedLanguage)
    ? "ready"
    : "unsupported-language";
}
