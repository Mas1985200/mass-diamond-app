const DEEPGRAM_URL = "wss://api.deepgram.com/v1/listen";

export function createDeepgramListenUrl(language: string): string {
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
    endpointing: "450",
    utterance_end_ms: "900",
    vad_events: "true",
  });
  return `${DEEPGRAM_URL}?${params.toString()}`;
}
