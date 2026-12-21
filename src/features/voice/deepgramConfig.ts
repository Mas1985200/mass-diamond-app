export function createDeepgramListenUrl(language: string, websocketBase = "wss://api.deepgram.com"): string {
  const languageCode = language.toLowerCase().startsWith("fa")
    ? "fa"
    : language.split("-")[0] || "en";
  const params = new URLSearchParams({
    model: "nova-3",
    language: languageCode,
    encoding: "linear16",
    sample_rate: "16000",
    channels: "1",
    interim_results: "true",
    smart_format: "true",
    punctuate: "true",
    endpointing: "650",
    utterance_end_ms: "1000",
    vad_events: "true",
  });
  const base = websocketBase.replace(/\\/+$/, "");
  return `${base}/v1/listen?${params.toString()}`;
}
