// Prefer the language returned by the speech provider over the app locale.
// Text heuristics are only a fallback because many Persian words contain
// no letters unique to Persian.
export function normalizeDetectedLanguage(value: string, fallback: string, text: string): string {
  const raw = value.trim().toLowerCase();
  const aliases: Record<string, string> = { persian: "fa", farsi: "fa", arabic: "ar", english: "en" };
  const detected = aliases[raw] ?? raw.split(/[-_]/)[0] ?? "";
  if (["fa", "ar", "en", "zh", "hi", "tr", "fr", "de", "es", "ru", "nl", "ja", "ko"].includes(detected)) return detected;
  if (/[پچژگکی]/.test(text)) return "fa";
  return fallback.trim().toLowerCase().split(/[-_]/)[0] || "en";
}
