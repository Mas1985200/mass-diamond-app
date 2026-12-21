const DEEPGRAM_BASE = "wss://api.deepgram.com";

export function createDeepgramListenUrl(language: string, websocketBase = DEEPGRAM_BASE): string {
  const languageCode = language.toLowerCase().startsWith("fa")
    ? "fa"
    : language.split("-")[0] || "en";
  const params = new URLSearchParams({
    model: "flux-general-multi-v1.5",
    encoding: "linear16",
    sample_rate: "16000",
    channels: "1",
    eot_threshold: "0.8",
    eot_timeout_ms: "2500",
  });
  params.append("language_hint", languageCode);
  if (languageCode !== "en") params.append("language_hint", "en");
  return `${websocketBase.replace(/\/+$/, "")}/v2/listen?${params.toString()}`;
}
