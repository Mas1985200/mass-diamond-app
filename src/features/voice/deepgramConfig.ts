const DEEPGRAM_BASE = "wss://api.deepgram.com";

export function getDeepgramLanguageHints(language: string): string[] {
  const normalized = language.toLowerCase();
  const languageCode = normalized.startsWith("fa")
    ? "fa"
    : normalized.startsWith("zh")
      ? "zh-CN"
      : normalized.split("-")[0] || "en";
  return languageCode === "en" ? ["en"] : [languageCode, "en"];
}

export function createDeepgramListenUrl(language: string): string {
  const params = new URLSearchParams({
    model: "flux-general-multi-v1.5",
    encoding: "linear16",
    sample_rate: "16000",
    channels: "1",
    eot_threshold: "0.7",
    eager_eot_threshold: "0.5",
    eot_timeout_ms: "1500",
  });
  for (const hint of getDeepgramLanguageHints(language)) {
    params.append("language_hint", hint);
  }
  return `${DEEPGRAM_BASE}/v2/listen?${params.toString()}`;
}
